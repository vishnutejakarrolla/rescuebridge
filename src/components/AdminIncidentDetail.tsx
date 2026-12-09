import type { FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  History,
  Loader2,
  LogOut,
  MapPin,
} from 'lucide-react';
import { getCategoryMeta } from '../data/categories';
import {
  FIELD_METADATA,
  type AdminManagedStatus,
  type IncidentRecord,
} from '../types/incident';
import type { AdminUserInfo } from '../utils/adminApi';
import { resolveIncidentTimeline } from '../utils/timeline';
import { IncidentTimeline } from './IncidentTimeline';

export const ADMIN_STATUSES: AdminManagedStatus[] = [
  'Submitted',
  'Under Review',
  'Action Taken',
  'Closed',
];

export function AdminStatusBadge({ status }: { status: string }) {
  if (status === 'Closed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6]">
        <CheckCircle2 className="w-3 h-3 text-[#3E6349]" aria-hidden="true" />
        Closed
      </span>
    );
  }
  if (status === 'Action Taken') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#F0F4F1] text-[#202522] border border-[#738477]">
        Action Taken
      </span>
    );
  }
  if (status === 'Under Review') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        Under Review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#FDF1F0] text-[#D94A43] border border-[#F2C7C4]">
      {status || 'Submitted'}
    </span>
  );
}

interface AdminIncidentDetailProps {
  selectedReport: IncidentRecord;
  adminUser: AdminUserInfo;
  nextStatusInput: AdminManagedStatus;
  statusNoteInput: string;
  updatingStatus: boolean;
  detailError: string | null;
  statusUpdateMessage: string | null;
  onBack: () => void;
  onLogout: () => void;
  onChangeNextStatus: (status: AdminManagedStatus) => void;
  onChangeStatusNote: (note: string) => void;
  onSubmitStatusUpdate: (e: FormEvent) => void;
}

export function AdminIncidentDetail({
  selectedReport,
  adminUser,
  nextStatusInput,
  statusNoteInput,
  updatingStatus,
  detailError,
  statusUpdateMessage,
  onBack,
  onLogout,
  onChangeNextStatus,
  onChangeStatusNote,
  onSubmitStatusUpdate,
}: AdminIncidentDetailProps) {
  const timelineEntries = resolveIncidentTimeline(selectedReport);
  const canManageStatus = adminUser.permissions.includes('manage_status');

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Admin Reports
        </button>

        <div className="flex items-center gap-2 text-xs text-[#555A55]">
          <span>
            Signed in as{' '}
            <strong className="text-[#202522]">{adminUser.adminId}</strong>
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-medium text-[#202522] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Report Header Summary */}
      <section className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-[#F8F8F6] border border-[#E9EAE6] text-xs font-semibold text-[#202522]">
              {selectedReport.id}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border text-xs font-medium ${
                getCategoryMeta(selectedReport.category).badgeClass
              }`}
            >
              {selectedReport.category}
            </span>
            <AdminStatusBadge status={selectedReport.status} />
          </div>

          <span className="text-xs text-[#555A55]">
            Submitted:{' '}
            <strong className="text-[#202522]">
              {new Date(
                selectedReport.submitted_at ||
                  selectedReport.confirmed_at ||
                  selectedReport.created_at
              ).toLocaleString()}
            </strong>
          </span>
        </div>

        <h1 className="text-xl font-bold text-[#202522] [overflow-wrap:anywhere]">
          {selectedReport.fields.incident_type?.value ||
            selectedReport.category}
        </h1>
        <p className="text-sm text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
          {selectedReport.summary}
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 min-w-0 space-y-6">
          <section className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#202522]">
              User-Confirmed Details vs. AI Draft
            </h2>

            {selectedReport.ai_summary_draft && (
              <div className="p-3.5 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                  Gemini-Generated Initial Draft (Model:{' '}
                  {selectedReport.ai_model || 'gemini'})
                </span>
                <p className="text-xs text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
                  {selectedReport.ai_summary_draft}
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              {FIELD_METADATA.map(({ key, label }) => {
                const field = selectedReport.fields[key];
                return (
                  <div
                    key={key}
                    className="p-3 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span className="text-xs font-semibold text-[#555A55]">
                        {label}
                      </span>
                      <p className="text-sm font-medium text-[#202522] [overflow-wrap:anywhere]">
                        {field?.value || 'Not provided / Unknown'}
                      </p>
                      {field?.evidence_quote && (
                        <p className="text-[11px] italic text-[#555A55] [overflow-wrap:anywhere]">
                          Source quote: &ldquo;{field.evidence_quote}&rdquo;
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 border ${
                        field?.status === 'USER_VERIFIED'
                          ? 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                          : field?.status === 'UNCERTAIN'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-[#F8F8F6] text-[#555A55] border-[#E9EAE6]'
                      }`}
                    >
                      {field?.status === 'USER_VERIFIED'
                        ? 'User Confirmed'
                        : field?.status === 'UNCERTAIN'
                          ? 'AI Uncertain'
                          : field?.status === 'USER_REPORTED'
                            ? 'User Reported'
                            : 'Missing'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] text-xs space-y-1">
              <p className="font-semibold text-[#202522] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#D94A43]" aria-hidden="true" />
                Location &amp; Coordinates
              </p>
              <p className="text-[#202522] [overflow-wrap:anywhere]">
                {selectedReport.user_location_input ||
                  selectedReport.fields.reported_location?.value ||
                  'Not specified'}
              </p>
              {typeof selectedReport.location_lat === 'number' &&
                typeof selectedReport.location_lng === 'number' && (
                  <p className="text-[#555A55]">
                    GPS: {selectedReport.location_lat.toFixed(5)},{' '}
                    {selectedReport.location_lng.toFixed(5)}
                  </p>
                )}
            </div>

            <div className="p-3.5 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] space-y-2 text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                Original User Input
              </span>
              <p className="text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
                {selectedReport.raw_text || '(No text description provided)'}
              </p>
              {selectedReport.original_transcript && (
                <p className="text-[#202522] pt-1 border-t border-[#E9EAE6] [overflow-wrap:anywhere]">
                  <strong>
                    Voice Transcript (
                    {selectedReport.detected_language ||
                      selectedReport.voice_language ||
                      'original'}
                    ):
                  </strong>{' '}
                  {selectedReport.original_transcript}
                </p>
              )}
              {selectedReport.translated_transcript && (
                <p className="text-[#3E6349] [overflow-wrap:anywhere]">
                  <strong>English Translation:</strong>{' '}
                  {selectedReport.translated_transcript}
                </p>
              )}
            </div>

            {(selectedReport.image_name ||
              selectedReport.image_data_url ||
              selectedReport.evidence_restricted) && (
              <div className="p-3.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] space-y-2 text-xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                  Uploaded Evidence
                </span>
                {selectedReport.evidence_restricted ? (
                  <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5">
                    Evidence media hidden: your administrator account does not hold the &ldquo;view_evidence&rdquo; permission.
                  </p>
                ) : selectedReport.image_data_url ? (
                  <div className="space-y-1.5">
                    <img
                      src={selectedReport.image_data_url}
                      alt={selectedReport.image_name || 'Incident evidence'}
                      className="max-h-64 rounded-lg border border-[#E9EAE6] object-contain bg-[#F8F8F6]"
                    />
                    <p className="text-[#555A55]">
                      File: {selectedReport.image_name || 'scene photo'}
                    </p>
                  </div>
                ) : (
                  <p className="text-[#555A55]">
                    Photo attached at intake ({selectedReport.image_name}).
                  </p>
                )}
              </div>
            )}
          </section>

          <IncidentTimeline entries={timelineEntries} />
        </div>

        <div className="lg:col-span-5 min-w-0 space-y-6">
          <section
            aria-label="Administrative Status Management"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <FileCheck2
                className="w-4 h-4 text-[#D94A43]"
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-[#202522]">
                Administrative Status Update
              </h2>
            </div>

            <p className="text-xs text-[#555A55] leading-relaxed">
              Updating administrative status records internal review progress with your Administrator ID and timestamp. It does <strong>not</strong> imply or automatically contact emergency services.
            </p>

            <form onSubmit={onSubmitStatusUpdate} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-status-select"
                  className="block text-xs font-semibold text-[#202522]"
                >
                  Target Status
                </label>
                <select
                  id="admin-status-select"
                  value={nextStatusInput}
                  disabled={!canManageStatus || updatingStatus}
                  onChange={(e) =>
                    onChangeNextStatus(e.target.value as AdminManagedStatus)
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
                >
                  {ADMIN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-status-note"
                  className="block text-xs font-semibold text-[#202522]"
                >
                  Audit Note (optional)
                </label>
                <textarea
                  id="admin-status-note"
                  rows={2}
                  disabled={!canManageStatus || updatingStatus}
                  value={statusNoteInput}
                  onChange={(e) => onChangeStatusNote(e.target.value)}
                  placeholder="Reason for status change or internal review note..."
                  className="w-full p-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
                />
              </div>

              {detailError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35]"
                >
                  {detailError}
                </div>
              )}

              {statusUpdateMessage && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-2.5 rounded-lg bg-[#F0F4F1] border border-[#D4DDD6] text-xs text-[#3E6349]"
                >
                  {statusUpdateMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={!canManageStatus || updatingStatus}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {updatingStatus ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Saving Status...
                  </>
                ) : (
                  'Update Status'
                )}
              </button>
            </form>
          </section>

          <section
            aria-label="Administrative Audit History"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#3E6349]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#202522]">
                Audit History
              </h2>
            </div>

            {!selectedReport.audit_history ||
            selectedReport.audit_history.length === 0 ? (
              <p className="text-xs text-[#555A55]">
                No administrative status changes recorded yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {[...selectedReport.audit_history].reverse().map((entry) => (
                  <li
                    key={entry.id}
                    className="p-3 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#202522]">
                        {entry.previous_status} &rarr; {entry.new_status}
                      </span>
                      <time className="text-[11px] text-[#555A55]">
                        {new Date(entry.timestamp).toLocaleString()}
                      </time>
                    </div>
                    <p className="text-[11px] text-[#555A55]">
                      Admin ID:{' '}
                      <strong className="text-[#202522]">
                        {entry.admin_id}
                      </strong>
                    </p>
                    {entry.note && (
                      <p className="text-xs text-[#202522] [overflow-wrap:anywhere]">
                        Note: {entry.note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
