import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
} from 'lucide-react';
import { CATEGORY_META_LIST, getCategoryMeta } from '../data/categories';
import type { DashboardStats, IncidentRecord } from '../types/incident';
import { fetchIncidentsApi } from '../utils/api';
import {
  getIncidentOverallStatus,
  getVerificationCounts,
} from '../utils/reportExport';

interface DashboardPageProps {
  incidents: IncidentRecord[];
  onSyncFromBackend: (incidents: IncidentRecord[]) => void;
  onSelectIncident: (id: string) => void;
}

export function DashboardPage({
  incidents,
  onSyncFromBackend,
  onSelectIncident,
}: DashboardPageProps) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [dbMode, setDbMode] = useState<'mongodb' | 'memory' | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchIncidentsApi().then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res) {
        onSyncFromBackend(res.incidents);
        setStats(res.stats);
        setDbMode(res.database.mode);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onSyncFromBackend]);

  const total = stats?.total ?? incidents.length;
  const confirmed =
    stats?.confirmed ??
    incidents.filter((i) => getIncidentOverallStatus(i) === 'VERIFIED').length;
  const pendingVerification = stats?.needsReview ?? total - confirmed;

  const categoryCounts = CATEGORY_META_LIST.map((meta) => ({
    ...meta,
    count:
      stats?.byCategory[meta.category] ??
      incidents.filter((i) => i.category === meta.category).length,
  }));
  const maxCategoryCount = Math.max(1, ...categoryCounts.map((c) => c.count));

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202522]">
            Dashboard
          </h1>
          <p className="text-sm text-[#555A55] mt-1">
            Live overview of your submitted reports{' '}
            {dbMode === 'mongodb' ? '(MongoDB Atlas)' : '(Private Session Store)'}.
          </p>
        </div>

        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-sm font-semibold transition-colors"
        >
          Report Emergency
        </Link>
      </div>

      {loading && (
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 flex items-center gap-3 text-sm text-[#555A55]">
          <Loader2 className="w-4 h-4 animate-spin text-[#3E6349]" aria-hidden="true" />
          Loading backend incident metrics...
        </div>
      )}

      {/* 3 Core Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#555A55]">
            <span>Total incidents</span>
            <Activity className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
          </div>
          <p className="text-3xl font-bold text-[#202522]">{total}</p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#555A55]">
            <span>Pending verification</span>
            <AlertCircle className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-3xl font-bold text-amber-700">
            {pendingVerification}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#555A55]">
            <span>Confirmed reports</span>
            <CheckCircle2
              className="w-4 h-4 text-[#3E6349]"
              aria-hidden="true"
            />
          </div>
          <p className="text-3xl font-bold text-[#3E6349]">{confirmed}</p>
        </div>
      </div>

      {/* Incident Categories + Recent Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          aria-label="Incident categories"
          className="lg:col-span-5 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
        >
          <h2 className="text-base font-semibold text-[#202522]">
            Incident categories
          </h2>
          <div className="space-y-3">
            {categoryCounts.map(
              ({ category, barClass, icon: Icon, badgeClass, count }) => (
                <div key={category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#202522]">
                      <span
                        className={`w-6 h-6 rounded-md border flex items-center justify-center ${badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      {category}
                    </span>
                    <span className="font-semibold text-[#202522]">{count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F2EE] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barClass}`}
                      style={{
                        width: `${count === 0 ? 0 : Math.round((count / maxCategoryCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )
            )}
          </div>
        </section>

        <section
          aria-label="Recent reports"
          className="lg:col-span-7 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#202522]">
              Recent reports
            </h2>
            <Link
              to="/my-reports"
              className="text-xs font-semibold text-[#3E6349] hover:text-[#202522]"
            >
              View all reports &rarr;
            </Link>
          </div>

          {incidents.length === 0 ? (
            <div className="p-6 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] text-center space-y-2">
              <p className="text-sm font-semibold text-[#202522]">
                No emergency reports recorded yet.
              </p>
              <p className="text-xs text-[#555A55]">
                Submit an emergency report to see live metrics and action plans.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E9EAE6]">
              {incidents.slice(0, 6).map((inc) => {
                const overall = getIncidentOverallStatus(inc);
                const counts = getVerificationCounts(inc);
                const catMeta = getCategoryMeta(inc.category);
                const timeStr = new Date(
                  inc.confirmed_at || inc.created_at
                ).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={inc.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[#202522] [overflow-wrap:anywhere]">
                          {inc.fields.incident_type.value || inc.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${catMeta.badgeClass}`}
                        >
                          {inc.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            overall === 'VERIFIED'
                              ? 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {inc.status || 'Submitted'} ({counts.verified}/{counts.total})
                        </span>
                      </div>
                      <p className="text-xs text-[#555A55] truncate">
                        <Clock
                          className="w-3 h-3 inline mr-1"
                          aria-hidden="true"
                        />
                        {timeStr} ·{' '}
                        {inc.fields.reported_location.value ||
                          inc.user_location_input ||
                          'Unknown location'}
                      </p>
                    </div>

                    <Link
                      to={`/incidents/${encodeURIComponent(inc.id)}`}
                      onClick={() => onSelectIncident(inc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#202522] text-xs font-semibold transition-colors"
                    >
                      Open
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
