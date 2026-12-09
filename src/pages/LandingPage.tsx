import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Lock,
  Phone,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { EmergencyActionLink } from '../components/EmergencyActionLink';
import { CATEGORY_META_LIST, getCategoryMeta } from '../data/categories';
import type { DashboardStats, IncidentRecord } from '../types/incident';
import { fetchIncidentsApi } from '../utils/api';
import { detectUrgentHazards } from '../utils/urgentHazards';

interface LandingPageProps {
  incidents: IncidentRecord[];
  onSyncFromBackend: (incidents: IncidentRecord[]) => void;
  onSelectIncident: (id: string) => void;
}

const QUICK_HELPLINES = [
  { number: '112', label: '112 Universal', primary: true },
  { number: '108', label: '108 Ambulance', primary: false },
  { number: '100', label: '100 Police', primary: false },
  { number: '1098', label: '1098 Childline', primary: false },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Create Report',
    desc: 'Describe what you see using text, voice recording, scene photo, and OpenStreetMap location picker.',
    icon: FileText,
  },
  {
    step: '02',
    title: 'AI Analysis',
    desc: 'Gemini organises facts, affected people, injuries or damage, and highlights missing details—never inventing facts.',
    icon: Cpu,
  },
  {
    step: '03',
    title: 'Review & Verify',
    desc: 'You edit mistakes and verify every detail yourself before anything is marked confirmed.',
    icon: UserCheck,
  },
  {
    step: '04',
    title: 'Submit Report',
    desc: 'Save your confirmed report with a unique Incident ID and open it anytime in My Reports.',
    icon: Send,
  },
];

export function LandingPage({
  incidents,
  onSyncFromBackend,
  onSelectIncident,
}: LandingPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchIncidentsApi().then((res) => {
      if (cancelled || !res) return;
      onSyncFromBackend(res.incidents);
      setStats(res.stats);
    });
    return () => {
      cancelled = true;
    };
  }, [onSyncFromBackend]);

  const myConfirmedReports = incidents.filter((i) => i.user_confirmed);
  const total = stats?.total ?? myConfirmedReports.length;
  const urgentCount = myConfirmedReports.filter(
    (i) => detectUrgentHazards(i).length > 0
  ).length;

  return (
    <div className="space-y-8 pb-10">
      {/* Hero Section */}
      <section className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 sm:p-10">
        <div className="max-w-3xl space-y-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]">
            RescueBridge Emergency Platform
          </p>

          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#202522] leading-tight">
            When Every Second Matters.
          </h1>

          <p className="text-base text-[#555A55] leading-relaxed max-w-2xl">
            Create an emergency report by voice, text, photo, or map. Gemini helps structure your notes, and you review and verify every detail before submitting—without ever replacing direct 112 emergency calls.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/report"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-sm sm:text-base font-semibold transition-colors min-h-[48px]"
            >
              Report Emergency
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>

            <Link
              to="/my-reports"
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#202522] text-sm sm:text-base font-medium transition-colors min-h-[48px]"
            >
              My Reports
            </Link>
          </div>

          {/* Direct Emergency Notice + India Helplines */}
          <div className="pt-4 border-t border-[#E9EAE6] space-y-2.5">
            <p className="text-xs text-[#555A55]">
              <strong className="text-[#202522]">Direct Emergency Notice:</strong>{' '}
              Submitting a report saves a verified record for you—it does <strong>not</strong> automatically call police, ambulance, or fire teams. Call directly below if urgent:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#555A55] mr-1">
                <Phone className="w-3.5 h-3.5 text-[#D94A43]" aria-hidden="true" />
                India Helplines:
              </span>
              {QUICK_HELPLINES.map((h) => (
                <EmergencyActionLink
                  key={h.number}
                  number={h.number}
                  className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    h.primary
                      ? 'bg-[#FDF1F0] hover:bg-[#FAE3E1] text-[#D94A43] border-[#F2C7C4]'
                      : 'bg-[#F8F8F6] hover:bg-[#EFEFEA] text-[#202522] border-[#E9EAE6]'
                  }`}
                >
                  {h.label}
                </EmergencyActionLink>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Workflow Overview */}
      <section aria-label="How RescueBridge Works" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {WORKFLOW_STEPS.map(({ step, title, desc, icon: Icon }) => (
          <div
            key={step}
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#3E6349]">Step {step}</span>
              <span className="w-8 h-8 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] text-[#202522] flex items-center justify-center">
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
            </div>
            <h2 className="text-sm font-semibold text-[#202522]">{title}</h2>
            <p className="text-xs text-[#555A55] leading-relaxed">{desc}</p>
          </div>
        ))}
      </section>

      {/* Real Session Statistics (zero fake metrics) */}
      <section
        aria-label="Your Report Summary"
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>My Submitted Reports</span>
            <Activity className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#202522]">
            {total}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>User-Confirmed</span>
            <CheckCircle2 className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#3E6349]">
            {total}
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#555A55]">
            <span>Reports With Urgent Advisories</span>
            <ShieldAlert className="w-4 h-4 text-[#D94A43]" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#D94A43]">
            {urgentCount}
          </p>
        </div>
      </section>

      {/* My Recent Reports + Quick Category Launcher */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="My Recent Reports"
          className="lg:col-span-7 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-[#202522]">
                My Recent Submitted Reports
              </h2>
              <p className="text-xs text-[#555A55] mt-0.5">
                Only user-confirmed reports submitted from your session appear here.
              </p>
            </div>
            <Link
              to="/my-reports"
              className="text-xs font-semibold text-[#3E6349] hover:text-[#202522] shrink-0"
            >
              View My Reports &rarr;
            </Link>
          </div>

          {myConfirmedReports.length === 0 ? (
            <div className="p-6 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] text-center space-y-2">
              <p className="text-sm font-semibold text-[#202522]">
                No submitted reports yet.
              </p>
              <p className="text-xs text-[#555A55]">
                Start a report on the right or click Report Emergency above. Unconfirmed drafts are never saved here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E9EAE6]">
              {myConfirmedReports.slice(0, 5).map((inc) => {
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
                        <span className="px-2 py-0.5 rounded bg-[#F8F8F6] border border-[#E9EAE6] text-[11px] font-semibold text-[#202522]">
                          {inc.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${catMeta.badgeClass}`}
                        >
                          {inc.category}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]">
                          {inc.status || 'Submitted'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#202522] [overflow-wrap:anywhere]">
                        {inc.fields.incident_type.value || inc.category}
                      </p>
                      <p className="text-xs text-[#555A55] truncate">
                        <Clock className="w-3 h-3 inline mr-1" aria-hidden="true" />
                        {timeStr} ·{' '}
                        {inc.fields.reported_location.value ||
                          inc.user_location_input ||
                          'Location not specified'}
                      </p>
                    </div>

                    <Link
                      to={`/incidents/${encodeURIComponent(inc.id)}`}
                      onClick={() => onSelectIncident(inc.id)}
                      className="px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522] transition-colors shrink-0"
                    >
                      Open
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Start Emergency Report"
          className="lg:col-span-5 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 overflow-hidden"
        >
          <div>
            <h2 className="text-lg font-semibold text-[#202522]">
              Start an Emergency Report
            </h2>
            <p className="text-xs text-[#555A55] mt-0.5">
              Select a category to open the 4-step report &amp; verification flow.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {CATEGORY_META_LIST.map(({ category, icon: Icon, badgeClass }) => (
              <Link
                key={category}
                to={`/report?category=${encodeURIComponent(category)}`}
                className="p-3 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] flex items-center justify-between gap-3 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${badgeClass}`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-medium text-[#202522] truncate">
                    {category}
                  </span>
                </div>
                <ArrowRight
                  className="w-4 h-4 text-[#555A55] group-hover:text-[#202522] shrink-0"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Privacy & AI Safety Statement */}
      <section
        aria-label="Safety and Verification Principles"
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#F0F4F1] border border-[#D4DDD6] text-[#3E6349] flex items-center justify-center shrink-0 mt-0.5">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#202522]">
              User Verification, Safety &amp; Privacy
            </h2>
            <p className="text-xs text-[#555A55] mt-0.5 leading-relaxed max-w-3xl">
              Gemini AI only structures what you provide and cannot independently verify facts or mark reports as confirmed. Only you confirm and submit your report, and your submitted reports stay isolated to your session.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-medium text-[#555A55] hover:text-[#202522]"
          >
            Admin Portal
          </Link>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] hover:bg-[#EFEFEA] text-xs font-semibold text-[#202522]"
          >
            Create Report
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
