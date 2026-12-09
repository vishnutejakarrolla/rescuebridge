import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
} from 'lucide-react';
import { ActionChecklist } from '../components/ActionChecklist';
import { EmergencyActionLink } from '../components/EmergencyActionLink';
import { IncidentTimeline } from '../components/IncidentTimeline';
import { OpenStreetMapLocationPicker } from '../components/OpenStreetMapLocationPicker';
import { VerificationSheet } from '../components/VerificationSheet';
import { getCategoryMeta } from '../data/categories';
import {
  INDIA_EMERGENCY_CONTACTS,
  isMobilePhoneDevice,
} from '../data/emergencyContacts';
import type {
  ChecklistPriorityGroup,
  FieldStatus,
  IncidentFieldKey,
  IncidentRecord,
} from '../types/incident';
import { fetchIncidentByIdApi } from '../utils/api';
import { resolveIncidentTimeline } from '../utils/timeline';

interface IncidentDetailPageProps {
  incidents: IncidentRecord[];
  activeIncident: IncidentRecord;
  onSelectIncident: (id: string) => void;
  onMergeIncident: (incident: IncidentRecord) => void;
  onUpdateField: (
    key: IncidentFieldKey,
    value: string | null,
    nextStatus?: FieldStatus
  ) => void;
  onConfirmAllDetails: () => void;
  onUpdateNotes: (notes: string) => void;
  onToggleChecklistItem: (itemId: string) => void;
  onAddChecklistItem: (
    priorityGroup: ChecklistPriorityGroup,
    text: string
  ) => void;
  onCloseReport: (id: string) => Promise<void>;
  onCopySummary: () => void;
  copySuccess: boolean;
  onOpenExport: () => void;
}

export function IncidentDetailPage({
  incidents,
  activeIncident,
  onSelectIncident,
  onMergeIncident,
  onUpdateField,
  onConfirmAllDetails,
  onUpdateNotes,
  onToggleChecklistItem,
  onAddChecklistItem,
  onCloseReport,
  onCopySummary,
  copySuccess,
  onOpenExport,
}: IncidentDetailPageProps) {
  const { id } = useParams<{ id?: string }>();
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [confirmCloseChecked, setConfirmCloseChecked] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [copiedNum, setCopiedNum] = useState<string | null>(null);
  const isPhone = isMobilePhoneDevice();

  const handleCloseClick = async () => {
    if (!confirmCloseChecked || isClosing) return;
    setIsClosing(true);
    setCloseError(null);
    try {
      await onCloseReport(activeIncident.id);
      setConfirmCloseChecked(false);
    } catch (err) {
      setCloseError(
        err instanceof Error ? err.message : 'Unable to mark report as closed.'
      );
    } finally {
      setIsClosing(false);
    }
  };

  const handleCopyContact = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNum(num);
      window.setTimeout(() => setCopiedNum(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  useEffect(() => {
    if (!id) {
      setNotFound(!activeIncident.user_confirmed);
      return;
    }
    const localMatch = incidents.find((inc) => inc.id === id);
    if (localMatch) {
      setNotFound(false);
      if (activeIncident.id !== id) {
        onSelectIncident(id);
      }
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    fetchIncidentByIdApi(id).then((remote) => {
      if (cancelled) return;
      setLoading(false);
      if (remote) {
        onMergeIncident(remote);
        onSelectIncident(remote.id);
      } else {
        setNotFound(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id, incidents, activeIncident.id, onSelectIncident, onMergeIncident]);

  if (loading) {
    return (
      <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-10 flex items-center justify-center gap-3 text-sm text-[#555A55]">
        <Loader2 className="w-5 h-5 animate-spin text-[#3E6349]" aria-hidden="true" />
        Loading incident report...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-8 text-center space-y-4 max-w-xl mx-auto">
        <h1 className="text-lg font-semibold text-[#202522]">
          Report not found in your private My Reports history
        </h1>
        <p className="text-xs sm:text-sm text-[#555A55]">
          Reports are private to the session that confirmed and submitted them, and unconfirmed drafts are not stored until confirmed.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/my-reports"
            className="px-4 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522]"
          >
            Back to My Reports
          </Link>
          <Link
            to="/report"
            className="px-4 py-2 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold"
          >
            Create Emergency Report
          </Link>
        </div>
      </div>
    );
  }

  const catMeta = getCategoryMeta(activeIncident.category);
  const CatIcon = catMeta.icon;
  const timelineEntries = resolveIncidentTimeline(activeIncident);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202522]">
            Incident Details &amp; Timeline
          </h1>
          <p className="text-sm text-[#555A55] mt-1">
            Incident ID: <strong className="text-[#202522]">{activeIncident.id}</strong> · Status:{' '}
            <strong
              className={
                activeIncident.status === 'Closed'
                  ? 'text-[#525753]'
                  : 'text-[#3E6349]'
              }
            >
              {activeIncident.status || 'Submitted'}
            </strong>{' '}
            · Submitted{' '}
            {new Date(
              activeIncident.submitted_at ||
                activeIncident.confirmed_at ||
                activeIncident.created_at
            ).toLocaleString()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            New Report
          </Link>
          <Link
            to="/my-reports"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522]"
          >
            My Reports
          </Link>
        </div>
      </div>

      {/* Incident Header Card: ID, Category, Status, Submission Date & Summary */}
      <section
        aria-label="Incident Summary Overview"
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-md bg-[#F8F8F6] border border-[#E9EAE6] text-xs font-semibold text-[#202522]">
            {activeIncident.id}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium ${catMeta.badgeClass}`}
          >
            <CatIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {activeIncident.category}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border ${
              activeIncident.status === 'Closed'
                ? 'bg-[#F8F8F6] text-[#525753] border-[#E9EAE6]'
                : 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {activeIncident.status || 'Submitted'}
          </span>
        </div>

        <p className="text-sm text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
          {activeIncident.summary ||
            activeIncident.fields.incident_type.value ||
            'User-confirmed emergency report'}
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 min-w-0 space-y-6">
          {/* Visual 5-Stage Tracking Timeline */}
          <IncidentTimeline entries={timelineEntries} />

          {/* Interactive Emergency Map & Nearby Services (Read-Only for Submitted Reports) */}
          {typeof activeIncident.location_lat === 'number' &&
            typeof activeIncident.location_lng === 'number' && (
              <section
                aria-label="Incident Location and Nearby Emergency Services Map"
                className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-3"
              >
                <div>
                  <h2 className="text-base sm:text-lg font-semibold text-[#202522]">
                    Incident Map &amp; Nearby Emergency Services
                  </h2>
                  <p className="text-xs text-[#555A55] mt-0.5">
                    Explore nearby hospitals, clinics, fire stations, and police stations from OpenStreetMap contributor data.
                  </p>
                </div>
                <OpenStreetMapLocationPicker
                  locationInput={
                    activeIncident.fields.reported_location.value ||
                    activeIncident.user_location_input
                  }
                  latitude={activeIncident.location_lat}
                  longitude={activeIncident.location_lng}
                  locatingGps={false}
                  readOnly
                  onSelectLocation={() => {}}
                  onClearPin={() => {}}
                />
              </section>
            )}

          <VerificationSheet
            incident={activeIncident}
            readOnlyVerification={activeIncident.user_confirmed}
            onUpdateField={onUpdateField}
            onConfirmAllDetails={onConfirmAllDetails}
            onUpdateNotes={onUpdateNotes}
          />
        </div>

        <div className="lg:col-span-5 min-w-0 space-y-6">
          {/* Explicit Report Closure Control (never auto-closed) */}
          <section
            aria-label="Report Status Lifecycle"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#202522]">
                Report Lifecycle Status
              </h2>
            </div>

            {activeIncident.status === 'Closed' ? (
              <div className="p-3.5 rounded-lg bg-[#F0F4F1] border border-[#D4DDD6] text-xs text-[#3E6349] space-y-1">
                <p className="font-semibold">This report was marked Closed.</p>
                {activeIncident.closed_at && (
                  <p>
                    Closed at{' '}
                    {new Date(activeIncident.closed_at).toLocaleString()}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#555A55] leading-relaxed">
                  Reports stay in <strong>Submitted</strong> status until you explicitly close them. Marking a report closed records a completion timestamp in your timeline.
                </p>
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] cursor-pointer text-xs text-[#202522]">
                  <input
                    type="checkbox"
                    checked={confirmCloseChecked}
                    onChange={(e) => setConfirmCloseChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#738477] cursor-pointer shrink-0"
                  />
                  <span>
                    I confirm this incident no longer requires active tracking and can be marked Closed.
                  </span>
                </label>

                {closeError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]" aria-hidden="true" />
                    <span>{closeError}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!confirmCloseChecked || isClosing}
                  onClick={() => void handleCloseClick()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  {isClosing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Closing Report...
                    </>
                  ) : (
                    'Mark Report Closed'
                  )}
                </button>
              </div>
            )}
          </section>

          <ActionChecklist
            checklist={activeIncident.checklist}
            onToggleItem={onToggleChecklistItem}
            onAddItem={onAddChecklistItem}
            onCopySummary={onCopySummary}
            copySuccess={copySuccess}
            onOpenExport={onOpenExport}
          />

          <section
            aria-label="Emergency Contact Information (India)"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-3 min-w-0 overflow-hidden"
          >
            <h2 className="text-base font-semibold text-[#202522]">
              Emergency Contacts (India)
            </h2>
            <p className="text-xs text-[#555A55]">
              {isPhone
                ? 'Tap any helpline below to open your phone dialer.'
                : 'Opens the official India portal on laptop (dials on phone).'}
            </p>
            <div className="space-y-2">
              {INDIA_EMERGENCY_CONTACTS.map((c) => {
                const Icon = c.icon;
                const isCopied = copiedNum === c.number;
                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2.5 p-3 rounded-lg border transition-colors ${
                      c.primary
                        ? 'bg-[#FDF1F0] border-[#F2C7C4]'
                        : 'bg-[#F8F8F6] border-[#E9EAE6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          c.primary ? 'text-[#D94A43]' : 'text-[#202522]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#202522] truncate">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-[#555A55] truncate">
                          {isPhone
                            ? c.description
                            : `${c.number} · ${c.officialLabel}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyContact(c.number)}
                        aria-label={`Copy ${c.number}`}
                        title={`Copy ${c.number}`}
                        className="p-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#555A55] cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-[#3E6349]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <EmergencyActionLink
                        number={c.number}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                          c.primary
                            ? 'bg-[#D94A43] hover:bg-[#C23E37] text-white'
                            : 'bg-[#202522] hover:bg-[#323835] text-white'
                        }`}
                      >
                        {isPhone ? (
                          `Call ${c.number}`
                        ) : (
                          <>
                            <span>{c.number}</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </>
                        )}
                      </EmergencyActionLink>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
