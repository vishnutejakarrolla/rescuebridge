import { Router, type Response } from 'express';
import {
  ADMIN_COOKIE_NAME,
  authenticateAdminCredentials,
  getConfiguredAdminAccounts,
  requireAdminAuth,
  requireAdminPermission,
  signAdminSessionToken,
  type AdminRequest,
} from '../middleware/adminAuth.js';
import { createRateLimiter } from '../middleware/security.js';
import type { AdminManagedStatus } from '../models/Incident.js';
import {
  computeDashboardStats,
  getAdminReportById,
  getAllConfirmedReportsForAdmin,
  listAdminReports,
  updateAdminReportStatus,
} from '../services/incidentStore.js';
import { getDatabaseStatus } from '../db/connect.js';

export const adminRouter = Router();

const adminLoginRateLimiter = createRateLimiter({
  keyPrefix: 'admin_login',
  windowMs: 15 * 60 * 1000,
  max: 25,
  message:
    'Too many administrator sign-in attempts. Please wait 15 minutes before trying again.',
});

const VALID_ADMIN_STATUSES = new Set<AdminManagedStatus>([
  'Submitted',
  'Under Review',
  'Action Taken',
  'Closed',
]);

// POST /api/admin/login — authenticates administrator credentials and sets signed HttpOnly cookie
adminRouter.post(
  '/login',
  adminLoginRateLimiter,
  (req: AdminRequest, res: Response): void => {
  const configured = getConfiguredAdminAccounts();
  if (configured.length === 0) {
    res.status(503).json({
      error:
        'Administrator authentication is not configured on the server. Set ADMIN_ACCESS_KEY in .env.',
    });
    return;
  }

  const adminId =
    typeof req.body?.adminId === 'string' ? req.body.adminId : '';
  const accessKey =
    typeof req.body?.accessKey === 'string' ? req.body.accessKey : '';

  const admin = authenticateAdminCredentials(adminId, accessKey);
  if (!admin) {
    res.status(401).json({ error: 'Invalid administrator ID or access key.' });
    return;
  }

  const token = signAdminSessionToken(admin);
  const crossOriginProd =
    process.env.NODE_ENV === 'production' && Boolean(process.env.CORS_ORIGIN?.trim());
  res.cookie(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: crossOriginProd ? 'none' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });

  res.json({
    authenticated: true,
    admin,
    token,
  });
});

// POST /api/admin/logout — clears admin session cookie
adminRouter.post('/logout', (_req: AdminRequest, res: Response): void => {
  res.clearCookie(ADMIN_COOKIE_NAME, { path: '/' });
  res.json({ loggedOut: true });
});

// GET /api/admin/session — check current administrator session
adminRouter.get(
  '/session',
  requireAdminAuth,
  (req: AdminRequest, res: Response): void => {
    res.json({
      authenticated: true,
      admin: req.admin,
    });
  }
);

// GET /api/admin/stats — real MongoDB / store dashboard metrics
adminRouter.get(
  '/stats',
  requireAdminAuth,
  requireAdminPermission('read_reports'),
  async (_req: AdminRequest, res: Response): Promise<void> => {
    try {
      const all = await getAllConfirmedReportsForAdmin();
      res.json({
        stats: computeDashboardStats(all),
        database: getDatabaseStatus(),
      });
    } catch (error) {
      console.error('[GET /api/admin/stats] Error:', error);
      res.status(500).json({ error: 'Unable to load admin dashboard stats.' });
    }
  }
);

// GET /api/admin/reports — filterable, sortable, paginated submitted reports list
adminRouter.get(
  '/reports',
  requireAdminAuth,
  requireAdminPermission('read_reports'),
  async (req: AdminRequest, res: Response): Promise<void> => {
    try {
      const search =
        typeof req.query.search === 'string' ? req.query.search : undefined;
      const category =
        typeof req.query.category === 'string' ? req.query.category : undefined;
      const status =
        typeof req.query.status === 'string' ? req.query.status : undefined;
      const dateFrom =
        typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined;
      const dateTo =
        typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined;
      const sortBy =
        req.query.sortBy === 'id' ||
        req.query.sortBy === 'category' ||
        req.query.sortBy === 'status'
          ? req.query.sortBy
          : 'created_at';
      const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 10;

      const canViewEvidence = Boolean(
        req.admin?.permissions.includes('view_evidence')
      );

      const data = await listAdminReports({
        search,
        category,
        status,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        page,
        limit,
      });

      const reports = canViewEvidence
        ? data.reports
        : data.reports.map((r) =>
            r.image_data_url
              ? { ...r, image_data_url: null, evidence_restricted: true }
              : r
          );

      res.json({
        ...data,
        reports,
        database: getDatabaseStatus(),
      });
    } catch (error) {
      console.error('[GET /api/admin/reports] Error:', error);
      res.status(500).json({ error: 'Unable to fetch submitted reports.' });
    }
  }
);

// GET /api/admin/reports/:id — detailed view subject to admin permissions
adminRouter.get(
  '/reports/:id',
  requireAdminAuth,
  requireAdminPermission('read_reports'),
  async (req: AdminRequest, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      const canViewEvidence = Boolean(
        req.admin?.permissions.includes('view_evidence')
      );
      const report = await getAdminReportById(id, canViewEvidence);
      if (!report) {
        res.status(404).json({ error: 'Submitted report not found.' });
        return;
      }

      res.json({ report });
    } catch (error) {
      console.error('[GET /api/admin/reports/:id] Error:', error);
      res.status(500).json({ error: 'Unable to fetch report details.' });
    }
  }
);

// POST /api/admin/reports/:id/status — update administrative status & record audit trail
adminRouter.post(
  '/reports/:id/status',
  requireAdminAuth,
  requireAdminPermission('manage_status'),
  async (req: AdminRequest, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      const nextStatus = req.body?.next_status as AdminManagedStatus | undefined;
      if (!nextStatus || !VALID_ADMIN_STATUSES.has(nextStatus)) {
        res.status(400).json({
          error:
            'next_status must be one of: Submitted, Under Review, Action Taken, Closed.',
        });
        return;
      }

      const note =
        typeof req.body?.note === 'string' ? req.body.note.slice(0, 500) : null;

      const updated = await updateAdminReportStatus({
        id,
        adminId: req.admin!.adminId,
        nextStatus,
        note,
      });

      if (!updated) {
        res.status(404).json({ error: 'Submitted report not found.' });
        return;
      }

      res.json({ report: updated });
    } catch (error) {
      console.error('[POST /api/admin/reports/:id/status] Error:', error);
      res.status(500).json({ error: 'Unable to update report status.' });
    }
  }
);
