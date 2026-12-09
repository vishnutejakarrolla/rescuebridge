import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type AdminPermission =
  | 'read_reports'
  | 'manage_status'
  | 'view_evidence';

export interface AuthenticatedAdmin {
  adminId: string;
  role: 'admin';
  permissions: AdminPermission[];
}

export interface AdminRequest extends Request {
  admin?: AuthenticatedAdmin;
}

interface ConfiguredAdminAccount {
  adminId: string;
  accessKey: string;
  permissions: AdminPermission[];
}

interface AdminTokenPayload {
  sub: string;
  role: 'admin';
  permissions: AdminPermission[];
  exp: number;
}

export const ADMIN_COOKIE_NAME = 'rescuebridge_admin_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

const VALID_PERMISSIONS = new Set<AdminPermission>([
  'read_reports',
  'manage_status',
  'view_evidence',
]);

let warnedMissingSecret = false;

function getSessionSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      '[adminAuth] ADMIN_SESSION_SECRET is not set in production; using ephemeral runtime secret.'
    );
  }
  return RUNTIME_FALLBACK_SECRET;
}

function parsePermissionsList(raw: unknown): AdminPermission[] {
  if (Array.isArray(raw)) {
    return raw.filter((p): p is AdminPermission =>
      VALID_PERMISSIONS.has(p as AdminPermission)
    );
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((p): p is AdminPermission =>
        VALID_PERMISSIONS.has(p as AdminPermission)
      );
  }
  return ['read_reports', 'manage_status', 'view_evidence'];
}

export function getConfiguredAdminAccounts(): ConfiguredAdminAccount[] {
  const accounts: ConfiguredAdminAccount[] = [];

  const primaryKey = process.env.ADMIN_ACCESS_KEY?.trim();
  const primaryId =
    process.env.ADMIN_ID?.trim() || 'admin@rescuebridge.local';
  if (primaryKey) {
    accounts.push({
      adminId: primaryId,
      accessKey: primaryKey,
      permissions: parsePermissionsList(process.env.ADMIN_PERMISSIONS),
    });
  }

  const rawJson = process.env.ADMIN_ACCOUNTS_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Array<{
        adminId?: string;
        accessKey?: string;
        permissions?: string[] | string;
      }>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            typeof item?.adminId === 'string' &&
            item.adminId.trim() &&
            typeof item?.accessKey === 'string' &&
            item.accessKey.trim()
          ) {
            accounts.push({
              adminId: item.adminId.trim(),
              accessKey: item.accessKey.trim(),
              permissions: parsePermissionsList(item.permissions),
            });
          }
        }
      }
    } catch {
      console.warn('[adminAuth] Failed to parse ADMIN_ACCOUNTS_JSON.');
    }
  }

  return accounts;
}

function timingSafeMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function authenticateAdminCredentials(
  adminId: string,
  accessKey: string
): AuthenticatedAdmin | null {
  const accounts = getConfiguredAdminAccounts();
  if (accounts.length === 0) return null;

  const cleanId = adminId.trim().toLowerCase();
  const cleanKey = accessKey.trim();
  if (!cleanId || !cleanKey) return null;

  for (const acct of accounts) {
    const idMatches = timingSafeMatch(acct.adminId.toLowerCase(), cleanId);
    const keyMatches = timingSafeMatch(acct.accessKey, cleanKey);
    if (idMatches && keyMatches) {
      return {
        adminId: acct.adminId,
        role: 'admin',
        permissions: acct.permissions,
      };
    }
  }
  return null;
}

export function signAdminSessionToken(admin: AuthenticatedAdmin): string {
  const payload: AdminTokenPayload = {
    sub: admin.adminId,
    role: 'admin',
    permissions: admin.permissions,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url'
  );
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAdminSessionToken(
  token: string
): AuthenticatedAdmin | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest('base64url');

    if (!timingSafeMatch(signature, expectedSig)) return null;

    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<AdminTokenPayload>;

    if (
      payload.role !== 'admin' ||
      typeof payload.sub !== 'string' ||
      !payload.sub.trim() ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }

    return {
      adminId: payload.sub,
      role: 'admin',
      permissions: parsePermissionsList(payload.permissions),
    };
  } catch {
    return null;
  }
}

function parseCookieValue(
  cookieHeader: string | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(';');
  for (const seg of segments) {
    const eqIdx = seg.indexOf('=');
    if (eqIdx === -1) continue;
    const key = seg.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(seg.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function requireAdminAuth(
  req: AdminRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.header('authorization')?.trim() ?? '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : null;
  const cookieToken = parseCookieValue(
    req.headers.cookie,
    ADMIN_COOKIE_NAME
  );

  const token = bearerToken || cookieToken;
  if (!token) {
    res.status(401).json({
      error: 'Administrator authentication required.',
    });
    return;
  }

  const admin = verifyAdminSessionToken(token);
  if (!admin || admin.role !== 'admin') {
    res.status(403).json({
      error: 'Invalid or expired administrator session. Ordinary users cannot access admin APIs.',
    });
    return;
  }

  req.admin = admin;
  next();
}

export function requireAdminPermission(permission: AdminPermission) {
  return (req: AdminRequest, res: Response, next: NextFunction): void => {
    if (!req.admin || req.admin.role !== 'admin') {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (!req.admin.permissions.includes(permission)) {
      res.status(403).json({
        error: `Administrator lacks required "${permission}" permission.`,
      });
      return;
    }
    next();
  };
}
