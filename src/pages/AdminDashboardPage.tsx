import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileCheck2,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import {
  ADMIN_STATUSES,
  AdminIncidentDetail,
  AdminStatusBadge,
} from '../components/AdminIncidentDetail';
import { AdminMap } from '../components/AdminMap';
import { getCategoryMeta } from '../data/categories';
import {
  INCIDENT_CATEGORIES,
  type AdminManagedStatus,
  type DashboardStats,
  type IncidentRecord,
} from '../types/incident';
import {
  adminLoginApi,
  adminLogoutApi,
  checkAdminSessionApi,
  fetchAdminReportDetailApi,
  fetchAdminReportsApi,
  fetchAdminStatsApi,
  updateAdminReportStatusApi,
  type AdminUserInfo,
} from '../utils/adminApi';

export function AdminDashboardPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [adminUser, setAdminUser] = useState<AdminUserInfo | null>(null);

  // Login Form
  const [adminIdInput, setAdminIdInput] = useState('');
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Overview Stats & Map Reports
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [dbMode, setDbMode] = useState<'mongodb' | 'memory'>('memory');
  const [mapReports, setMapReports] = useState<IncidentRecord[]>([]);
  const [mapCategory, setMapCategory] = useState<string>('ALL');

  // Paginated Reports Table State
  const [reports, setReports] = useState<IncidentRecord[]>([]);
  const [totalReports, setTotalReports] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<
    'created_at' | 'id' | 'category' | 'status'
  >('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Selected Incident Details & Status Update
  const [selectedReport, setSelectedReport] = useState<IncidentRecord | null>(
    null
  );
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [nextStatusInput, setNextStatusInput] =
    useState<AdminManagedStatus>('Under Review');
  const [statusNoteInput, setStatusNoteInput] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusUpdateMessage, setStatusUpdateMessage] = useState<string | null>(
    null
  );

  useEffect(() => {
    let active = true;
    checkAdminSessionApi().then((admin) => {
      if (!active) return;
      setAdminUser(admin);
      setCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadStatsAndMap = useCallback(async () => {
    if (!adminUser) return;
    try {
      const [statsRes, mapRes] = await Promise.all([
        fetchAdminStatsApi(),
        fetchAdminReportsApi({ page: 1, limit: 200 }),
      ]);
      setStats(statsRes.stats);
      setDbMode(statsRes.database.mode);
      setMapReports(mapRes.reports);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to load admin metrics.'
      );
    }
  }, [adminUser]);

  const loadReportsTable = useCallback(async () => {
    if (!adminUser) return;
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetchAdminReportsApi({
        search,
        category: categoryFilter,
        status: statusFilter,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        page,
        limit: 8,
      });
      setReports(res.reports);
      setTotalReports(res.total);
      setTotalPages(res.totalPages);
      setDbMode(res.database.mode);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to load reports.'
      );
    } finally {
      setLoadingList(false);
    }
  }, [
    adminUser,
    search,
    categoryFilter,
    statusFilter,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    page,
  ]);

  useEffect(() => {
    void loadStatsAndMap();
  }, [loadStatsAndMap]);

  useEffect(() => {
    void loadReportsTable();
  }, [loadReportsTable]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const admin = await adminLoginApi(adminIdInput, accessKeyInput);
      setAdminUser(admin);
      setAccessKeyInput('');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Administrator sign in failed.'
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await adminLogoutApi();
    setAdminUser(null);
    setSelectedReport(null);
    setReports([]);
    setStats(null);
  };

  const handleOpenReportDetail = async (id: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    setStatusUpdateMessage(null);
    try {
      const detail = await fetchAdminReportDetailApi(id);
      setSelectedReport(detail);
      setNextStatusInput(
        ADMIN_STATUSES.includes(detail.status as AdminManagedStatus)
          ? (detail.status as AdminManagedStatus)
          : 'Under Review'
      );
      setStatusNoteInput('');
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Unable to load report details.'
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUpdateAdminStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport || updatingStatus) return;
    setUpdatingStatus(true);
    setDetailError(null);
    setStatusUpdateMessage(null);
    try {
      const updated = await updateAdminReportStatusApi(
        selectedReport.id,
        nextStatusInput,
        statusNoteInput
      );
      setSelectedReport(updated);
      setStatusNoteInput('');
      setStatusUpdateMessage(
        `Status updated to "${updated.status}" and recorded in the audit trail.`
      );
      void loadStatsAndMap();
      void loadReportsTable();
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Unable to update status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const toggleSort = (col: 'created_at' | 'id' | 'category' | 'status') => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('asc');
    }
    setPage(1);
  };

  if (checkingSession) {
    return (
      <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-10 flex items-center justify-center gap-3 text-sm text-[#555A55]">
        <Loader2 className="w-5 h-5 animate-spin text-[#3E6349]" aria-hidden="true" />
        Verifying administrator session...
      </div>
    );
  }

  // Admin Login Gate
  if (!adminUser) {
    return (
      <div className="max-w-md mx-auto py-8">
        <section
          aria-label="Administrator Sign In"
          className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#202522] text-white flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#202522]">
                Admin Portal Sign In
              </h1>
              <p className="text-xs text-[#555A55] mt-0.5">
                Restricted to authorised emergency operations administrators.
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-id-input"
                className="block text-xs font-semibold text-[#202522]"
              >
                Administrator ID
              </label>
              <input
                id="admin-id-input"
                type="text"
                required
                value={adminIdInput}
                onChange={(e) => setAdminIdInput(e.target.value)}
                placeholder="admin@rescuebridge.local"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-key-input"
                className="block text-xs font-semibold text-[#202522]"
              >
                Administrator Access Key
              </label>
              <input
                id="admin-key-input"
                type="password"
                required
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="Enter server-configured access key"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
              />
            </div>

            {loginError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]" aria-hidden="true" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {loggingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Signing in...
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Sign In to Admin Dashboard
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-[#555A55] leading-relaxed border-t border-[#E9EAE6] pt-3">
            Role-based access control is enforced via signed server cookies on every `/api/admin/*` endpoint. Regular user sessions cannot access admin routes.
          </p>
        </section>
      </div>
    );
  }

  // Detail View for Selected Incident
  if (selectedReport) {
    return (
      <AdminIncidentDetail
        selectedReport={selectedReport}
        adminUser={adminUser}
        nextStatusInput={nextStatusInput}
        statusNoteInput={statusNoteInput}
        updatingStatus={updatingStatus}
        detailError={detailError}
        statusUpdateMessage={statusUpdateMessage}
        onBack={() => {
          setSelectedReport(null);
          setDetailError(null);
          setStatusUpdateMessage(null);
        }}
        onLogout={() => void handleLogout()}
        onChangeNextStatus={setNextStatusInput}
        onChangeStatusNote={setStatusNoteInput}
        onSubmitStatusUpdate={handleUpdateAdminStatus}
      />
    );
  }

  const maxCategoryCount = Math.max(
    1,
    ...INCIDENT_CATEGORIES.map((cat) => stats?.byCategory[cat] ?? 0)
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]">
            Authorised Administration ({dbMode === 'mongodb' ? 'MongoDB Atlas' : 'Server Store'})
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202522]">
            RescueBridge Admin Dashboard
          </h1>
          <p className="text-sm text-[#555A55] mt-1">
            Review submitted emergency reports, inspect AI vs. user-confirmed data, and manage administrative statuses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E9EAE6] text-xs text-[#555A55]">
            Admin: <strong className="text-[#202522]">{adminUser.adminId}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              void loadStatsAndMap();
              void loadReportsTable();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F2C7C4] bg-[#FDF1F0] hover:bg-[#FAE3E1] text-xs font-semibold text-[#D94A43] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* 1. Overview KPI Cards (Real Database Metrics) */}
      <section
        aria-label="Submitted Reports Overview Metrics"
        className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4"
      >
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Total Submitted</span>
            <Activity className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#202522]">
            {stats?.total ?? 0}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Submitted Today</span>
            <Clock className="w-4 h-4 text-[#D94A43]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#D94A43]">
            {stats?.submittedToday ?? 0}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Under Review</span>
            <AlertCircle className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-amber-700">
            {stats?.underReview ?? 0}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Action Taken</span>
            <FileCheck2 className="w-4 h-4 text-[#202522]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#202522]">
            {stats?.actionTaken ?? 0}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-4 sm:p-5 space-y-1 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Closed Reports</span>
            <CheckCircle2 className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#3E6349]">
            {stats?.closed ?? 0}
          </p>
        </div>
      </section>

      {/* Category Distribution Chart + Admin Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Reports by Emergency Category"
          className="lg:col-span-5 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
            <h2 className="text-base sm:text-lg font-semibold text-[#202522]">
              Reports by Emergency Category
            </h2>
          </div>

          <div className="space-y-3">
            {INCIDENT_CATEGORIES.map((cat) => {
              const meta = getCategoryMeta(cat);
              const Icon = meta.icon;
              const count = stats?.byCategory[cat] ?? 0;
              const pct =
                count === 0 ? 0 : Math.round((count / maxCategoryCount) * 100);
              return (
                <div key={cat} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#202522] min-w-0 truncate">
                      <span
                        className={`w-6 h-6 rounded border flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="truncate">{cat}</span>
                    </span>
                    <span className="font-semibold text-[#202522] shrink-0">
                      {count}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F2EE] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${meta.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="lg:col-span-7 min-w-0">
          <AdminMap
            reports={mapReports}
            selectedCategory={mapCategory}
            onSelectCategoryFilter={setMapCategory}
            onOpenReportDetails={(id) => void handleOpenReportDetail(id)}
          />
        </div>
      </div>

      {/* 2. Reports Management Table */}
      <section
        aria-label="Submitted Emergency Reports Table"
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-semibold text-[#202522]">
            Reports Management ({totalReports})
          </h2>
          {loadingDetail && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#555A55]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Loading report details...
            </span>
          )}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 min-w-0 relative">
            <Search
              className="w-4 h-4 text-[#555A55] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Incident ID, location, summary..."
              aria-label="Search reports by incident ID or text"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            />
          </div>

          <div className="lg:col-span-3 min-w-0">
            <select
              aria-label="Filter table by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            >
              <option value="ALL">All Categories</option>
              {INCIDENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <select
              aria-label="Filter table by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            >
              <option value="ALL">All Statuses</option>
              {ADMIN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3 min-w-0 flex gap-2">
            <input
              type="date"
              aria-label="Filter from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-1/2 px-2.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs text-[#202522]"
            />
            <input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-1/2 px-2.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs text-[#202522]"
            />
          </div>
        </div>

        {(listError || detailError) && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35]"
          >
            {listError || detailError}
          </div>
        )}

        {/* Responsive Table */}
        <div className="overflow-x-auto rounded-lg border border-[#E9EAE6]">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <caption className="sr-only">
              Submitted Emergency Reports Management Table
            </caption>
            <thead>
              <tr className="bg-[#F8F8F6] border-b border-[#E9EAE6] text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                <th scope="col" className="py-3 px-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('id')}
                    className="inline-flex items-center gap-1 hover:text-[#202522] cursor-pointer"
                  >
                    Incident ID
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('category')}
                    className="inline-flex items-center gap-1 hover:text-[#202522] cursor-pointer"
                  >
                    Category
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3.5">Summary</th>
                <th scope="col" className="py-3 px-3.5">Location</th>
                <th scope="col" className="py-3 px-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('created_at')}
                    className="inline-flex items-center gap-1 hover:text-[#202522] cursor-pointer"
                  >
                    Submitted Date
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#202522] cursor-pointer"
                  >
                    Status
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3.5 text-right">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E9EAE6] text-xs">
              {loadingList ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#555A55]">
                    Loading submitted reports...
                  </td>
                </tr>
              ) : reports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#555A55]">
                    No submitted reports match your filters.
                  </td>
                </tr>
              ) : (
                reports.map((inc) => (
                  <tr key={inc.id} className="hover:bg-[#F8F8F6]/70">
                    <td className="py-3 px-3.5 font-semibold text-[#202522] whitespace-nowrap">
                      {inc.id}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                          getCategoryMeta(inc.category).badgeClass
                        }`}
                      >
                        {inc.category}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-[#202522] max-w-[240px]">
                      <p className="line-clamp-2 [overflow-wrap:anywhere]">
                        {inc.summary ||
                          inc.fields.incident_type?.value ||
                          'Emergency report'}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-[#555A55] max-w-[190px]">
                      <p className="line-clamp-2 [overflow-wrap:anywhere]">
                        {inc.fields.reported_location?.value ||
                          inc.user_location_input ||
                          'Not specified'}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-[#555A55] whitespace-nowrap">
                      {new Date(
                        inc.submitted_at || inc.created_at
                      ).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <AdminStatusBadge status={inc.status} />
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleOpenReportDetail(inc.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#555A55]">
          <span>
            Page <strong className="text-[#202522]">{page}</strong> of{' '}
            <strong className="text-[#202522]">{totalPages}</strong> ({totalReports} total reports)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] disabled:opacity-45 text-[#202522] font-medium cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] disabled:opacity-45 text-[#202522] font-medium cursor-pointer disabled:cursor-not-allowed"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
