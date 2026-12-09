import type { NextFunction, Request, Response } from 'express';

const REPORTER_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

export interface ReporterRequest extends Request {
  reporterToken?: string;
}

/**
 * Attaches strict HTTP security headers without breaking Leaflet/OpenStreetMap
 * tiles, microphone dictation/recording, or browser geolocation.
 */
export function applySecurityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Permissions-Policy',
    'microphone=(self), geolocation=(self), camera=(), payment=()'
  );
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
