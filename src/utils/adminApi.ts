import type {
  AdminManagedStatus,
  DashboardStats,
  IncidentRecord,
} from '../types/incident';
import { apiCredentialsMode, apiUrl } from './apiBase';

export interface AdminUserInfo {
  adminId: string;
  role: 'admin';
  permissions: Array<'read_reports' | 'manage_status' | 'view_evidence'>;
}

export interface AdminReportsListResponse {
  reports: IncidentRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  database: {
    connected: boolean;
    mode: 'mongodb' | 'memory';
    error: string | null;
  };
}

export async function checkAdminSessionApi(): Promise<AdminUserInfo | null> {
  try {
    const res = await fetch(apiUrl('/api/admin/session'), {
      credentials: apiCredentialsMode(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      authenticated?: boolean;
      admin?: AdminUserInfo;
    };
    return data.authenticated && data.admin ? data.admin : null;
  } catch {
    return null;
  }
}

export async function adminLoginApi(
  adminId: string,
  accessKey: string
): Promise<AdminUserInfo> {
  const res = await fetch(apiUrl('/api/admin/login'), {
    method: 'POST',
    credentials: apiCredentialsMode(),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId, accessKey }),
  });

  const data = (await res.json()) as {
    admin?: AdminUserInfo;
    error?: string;
  };
  if (!res.ok || !data.admin) {
    throw new Error(data.error || `Sign in failed (HTTP ${res.status})`);
  }
  return data.admin;
}

export async function adminLogoutApi(): Promise<void> {
  await fetch(apiUrl('/api/admin/logout'), {
    method: 'POST',
    credentials: apiCredentialsMode(),
  });
}

export async function fetchAdminStatsApi(): Promise<{
  stats: DashboardStats;
  database: { connected: boolean; mode: 'mongodb' | 'memory'; error: string | null };
}> {
  const res = await fetch(apiUrl('/api/admin/stats'), {
    credentials: apiCredentialsMode(),
  });
  const data = (await res.json()) as {
    stats?: DashboardStats;
    database?: { connected: boolean; mode: 'mongodb' | 'memory'; error: string | null };
    error?: string;
  };
  if (!res.ok || !data.stats) {
    throw new Error(data.error || `Failed to load stats (${res.status})`);
  }
  return {
    stats: data.stats,
    database: data.database ?? { connected: false, mode: 'memory', error: null },
  };
}

export async function fetchAdminReportsApi(params: {
  search?: string;
  category?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'created_at' | 'id' | 'category' | 'status';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}): Promise<AdminReportsListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.category && params.category !== 'ALL')
    query.set('category', params.category);
  if (params.status && params.status !== 'ALL')
    query.set('status', params.status);
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.sortBy) query.set('sortBy', params.sortBy);
  if (params.sortOrder) query.set('sortOrder', params.sortOrder);
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));

  const res = await fetch(apiUrl(`/api/admin/reports?${query.toString()}`), {
    credentials: apiCredentialsMode(),
  });
  const data = (await res.json()) as Partial<AdminReportsListResponse> & {
    error?: string;
  };
  if (!res.ok || !Array.isArray(data.reports)) {
    throw new Error(data.error || `Failed to load reports (${res.status})`);
  }
  return {
    reports: data.reports,
    total: data.total ?? data.reports.length,
    page: data.page ?? 1,
    limit: data.limit ?? 10,
    totalPages: data.totalPages ?? 1,
    database: data.database ?? { connected: false, mode: 'memory', error: null },
  };
}

export async function fetchAdminReportDetailApi(
  id: string
): Promise<IncidentRecord> {
  const res = await fetch(apiUrl(`/api/admin/reports/${encodeURIComponent(id)}`), {
    credentials: apiCredentialsMode(),
  });
  const data = (await res.json()) as {
    report?: IncidentRecord;
    error?: string;
  };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Unable to load report (${res.status})`);
  }
  return data.report;
}

export async function updateAdminReportStatusApi(
  id: string,
  nextStatus: AdminManagedStatus,
  note: string
): Promise<IncidentRecord> {
  const res = await fetch(
    apiUrl(`/api/admin/reports/${encodeURIComponent(id)}/status`),
    {
      method: 'POST',
      credentials: apiCredentialsMode(),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ next_status: nextStatus, note }),
    }
  );
  const data = (await res.json()) as {
    report?: IncidentRecord;
    error?: string;
  };
  if (!res.ok || !data.report) {
    throw new Error(data.error || `Failed to update status (${res.status})`);
  }
  return data.report;
}
