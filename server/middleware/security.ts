import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const REPORTER_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

const DANGEROUS_OBJECT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export interface ReporterRequest extends Request {
  reporterToken?: string;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
  "connect-src 'self' https://nominatim.openstreetmap.org https://overpass-api.de https://overpass.kumi.systems https://*.tile.openstreetmap.org",
  "media-src 'self' blob: data:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Attaches strict HTTP security headers (CSP, HSTS in production, anti-clickjacking,
 * MIME-sniffing protection, and minimal peripheral permissions).
 */
export function applySecurityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader(
    'Permissions-Policy',
    'microphone=(self), geolocation=(self), camera=(), payment=()'
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }
  next();
}

/**
 * Recursively strips MongoDB query operator keys (`$*`, dotted field paths)
 * and prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 */
export function sanitizeNoSqlObject(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeNoSqlObject(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (
        DANGEROUS_OBJECT_KEYS.has(key) ||
        key.startsWith('$') ||
        key.includes('.')
      ) {
        continue;
      }
      clean[key] = sanitizeNoSqlObject(val, depth + 1);
    }
    return clean;
  }
  return value;
}

export function sanitizeRequestInputs(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeNoSqlObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const sanitized = sanitizeNoSqlObject(req.query) as Record<string, unknown>;
    for (const k of Object.keys(req.query)) {
      if (!(k in sanitized)) {
        delete (req.query as Record<string, unknown>)[k];
      }
    }
  }
  next();
}

/**
 * Lightweight zero-dependency gzip response compression for JSON/text/JS/CSS
 * payloads >= 1024 bytes when accepted by the client.
 */
export function applyResponseCompression(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const acceptEncoding = req.header('accept-encoding') ?? '';
  if (!/\bgzip\b/i.test(acceptEncoding)) {
    next();
    return;
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const jsonText = JSON.stringify(body);
    if (
      Buffer.byteLength(jsonText, 'utf8') < 1024 ||
      res.headersSent ||
      res.getHeader('Content-Encoding')
    ) {
      return originalJson(body);
    }

    const compressed = zlib.gzipSync(Buffer.from(jsonText, 'utf8'));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(compressed.length));
    return res.send(compressed);
  }) as Response['json'];

  next();
}

/**
 * Restricts cross-origin API access to explicitly configured origins via CORS_ORIGIN
 * (comma-separated). Same-origin requests always proceed normally.
 */
export function applyCorsPolicy(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const origin = req.header('origin');
  const allowedRaw = process.env.CORS_ORIGIN?.trim();

  if (origin && allowedRaw) {
    const allowedOrigins = allowedRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-RescueBridge-Reporter-Token'
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PATCH, DELETE, OPTIONS'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      return;
    }
  } else if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  keyPrefix: string;
  windowMs: number;
  max: number;
  message: string;
  maxBuckets?: number;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();
  const maxBuckets = options.maxBuckets ?? 2000;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.DISABLE_RATE_LIMIT === '1') {
      next();
      return;
    }

    const now = Date.now();
    const clientIp =
      req.ip ||
      req.socket?.remoteAddress ||
      req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= maxBuckets) {
        for (const [k, b] of buckets.entries()) {
          if (b.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size >= maxBuckets) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey) buckets.delete(oldestKey);
        }
      }
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.message,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

/**
 * Validates the per-session reporter token required for private reports
 * and AI processing endpoints so unauthenticated callers cannot exhaust quota.
 */
export function requireReporterSession(
  req: ReporterRequest,
  res: Response,
  next: NextFunction
): void {
  const headerToken = req.header('x-rescuebridge-reporter-token')?.trim() ?? '';
  if (!REPORTER_TOKEN_REGEX.test(headerToken)) {
    res.status(401).json({
      error:
        'A valid reporter session token is required to access RescueBridge report operations.',
    });
    return;
  }
  req.reporterToken = headerToken;
  next();
}

/**
 * Prevents leaking stack traces, API keys, or internal upstream error details
 * in production API responses.
 */
export function sanitizePublicErrorMessage(
  error: unknown,
  fallbackMessage: string
): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (process.env.NODE_ENV === 'production') {
    if (
      raw.includes('API_KEY') ||
      raw.includes('MONGODB') ||
      raw.includes('stack') ||
      raw.length > 220
    ) {
      return fallbackMessage;
    }
  }
  return raw || fallbackMessage;
}
