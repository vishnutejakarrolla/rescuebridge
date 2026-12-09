import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import { IncidentTimeline } from '../components/IncidentTimeline';
import { getCategoryMeta } from '../data/categories';
import { INCIDENT_CATEGORIES, type IncidentRecord } from '../types/incident';
import { fetchIncidentsApi } from '../utils/api';
import { resolveIncidentTimeline } from '../utils/timeline';

interface MyReportsPageProps {
  incidents: IncidentRecord[];
  onSyncFromBackend: (incidents: IncidentRecord[]) => void;
  onSelectIncident: (id: string) => void;
  onDeleteIncident: (id: string) => void;
}

export function MyReportsPage({
  incidents,
  onSyncFromBackend,
  onSelectIncident,
  onDeleteIncident,
}: MyReportsPageProps) {
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Submitted' | 'Closed'>('ALL');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchIncidentsApi().then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res) {
        onSyncFromBackend(res.incidents);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onSyncFromBackend]);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (!inc.user_confirmed) return false;
      if (categoryFilter !== 'ALL' && inc.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && inc.status !== statusFilter) {
        return false;
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          inc.id,
          inc.category,
          inc.status,
          inc.summary,
          inc.raw_text,
          inc.user_location_input,
          inc.fields.incident_type.value,
          inc.fields.reported_location.value,
          inc.fields.hazards.value,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, search, categoryFilter, statusFilter]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202522]">
            My Reports
          </h1>
          <p className="text-sm text-[#555A55] mt-1">
            Review your user-confirmed emergency reports, Incident IDs, submission timestamps, and verified summaries.
          </p>
        </div>

        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-sm font-semibold transition-colors"
        >
          Report Emergency
        </Link>
      </div>

      {/* Private Ownership Notice */}
      <div className="rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] px-4 py-3 flex items-start sm:items-center gap-2.5 text-xs text-[#555A55]">
        <Lock className="w-4 h-4 text-[#3E6349] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
        <span>
          Only reports confirmed and submitted from your session are listed here. Private reports are isolated per reporter session and never exposed to other users.
        </span>
      </div>

      {/* Search & Category Filter */}
      <section
        aria-label="Search and Filter My Reports"
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 min-w-0 relative">
            <Search
              className="w-4 h-4 text-[#555A55] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Incident ID, location, hazard, or summary..."
              aria-label="Search my reports"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            />
          </div>

          <div className="md:col-span-3 min-w-0">
            <select
              aria-label="Filter by emergency category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            >
              <option value="ALL">All Categories</option>
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 min-w-0">
            <select
              aria-label="Filter by report status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'Submitted' | 'Closed')
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            >
              <option value="ALL">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
        </div>
      </section>

      {loading && (
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 flex items-center gap-3 text-sm text-[#555A55]">
          <Loader2 className="w-4 h-4 animate-spin text-[#3E6349]" aria-hidden="true" />
          Loading your submitted reports...
        </div>
      )}

      {!loading && filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-[#202522]">
            {incidents.length === 0
              ? 'You have not submitted any confirmed reports yet.'
              : 'No submitted reports match your search or category filter.'}
          </p>
          <p className="text-xs text-[#555A55] max-w-md mx-auto">
            Create an emergency report, review Gemini&apos;s extracted details, and click Confirm &amp; Submit to save your verified record here.
          </p>
          <Link
            to="/report"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D94A43] text-white text-xs font-semibold"
          >
            Create Emergency Report
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inc) => {
            const catMeta = getCategoryMeta(inc.category);
            const CatIcon = catMeta.icon;
            const submittedAt = new Date(
              inc.confirmed_at || inc.created_at
            ).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            });

            return (
              <article
                key={inc.id}
                className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5 space-y-3 overflow-hidden"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#F8F8F6] border border-[#E9EAE6] text-xs font-semibold text-[#202522]">
                        {inc.id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-medium ${catMeta.badgeClass}`}
                      >
                        <CatIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        {inc.category}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                          inc.status === 'Closed'
                            ? 'bg-[#F8F8F6] text-[#525753] border-[#E9EAE6]'
                            : 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            inc.status === 'Closed'
                              ? 'text-[#555A55]'
                              : 'text-[#3E6349]'
                          }`}
                          aria-hidden="true"
                        />
                        {inc.status || 'Submitted'}
                      </span>
                    </div>

                    <h2 className="text-base sm:text-lg font-semibold text-[#202522] [overflow-wrap:anywhere]">
                      {inc.fields.incident_type.value ||
                        inc.category}
                    </h2>

                    {inc.summary && (
                      <p className="text-xs text-[#555A55] leading-relaxed [overflow-wrap:anywhere]">
                        {inc.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      to={`/incidents/${encodeURIComponent(inc.id)}`}
                      onClick={() => onSelectIncident(inc.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-xs font-semibold transition-colors"
                    >
                      Open Report
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => onDeleteIncident(inc.id)}
                      aria-label={`Delete report ${inc.id}`}
                      className="p-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#FDF1F0] text-[#555A55] hover:text-[#D94A43] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <IncidentTimeline
                  variant="compact"
                  entries={resolveIncidentTimeline(inc)}
                  title={`Progress for ${inc.id}`}
                />

                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#E9EAE6] text-xs text-[#555A55]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Submitted {submittedAt}
                  </span>
                  <span className="inline-flex items-center gap-1 min-w-0 [overflow-wrap:anywhere]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {inc.fields.reported_location.value ||
                      inc.user_location_input ||
                      'Location not specified'}
                  </span>
                  {inc.fields.affected_people_count?.value && (
                    <span>
                      People affected: {inc.fields.affected_people_count.value}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
