import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  HeartPulse,
  HelpCircle,
  MapPin,
  Pencil,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { EmergencyActionLink } from './EmergencyActionLink';
import {
  FIELD_METADATA,
  type FieldStatus,
  type IncidentFieldKey,
  type IncidentRecord,
} from '../types/incident';
import {
  getIncidentOverallStatus,
  getVerificationCounts,
  isConfirmedStatus,
} from '../utils/reportExport';
import { detectUrgentHazards } from '../utils/urgentHazards';

interface VerificationSheetProps {
  incident: IncidentRecord;
  readOnlyVerification?: boolean;
  onUpdateField: (
    key: IncidentFieldKey,
    value: string | null,
    nextStatus?: FieldStatus
  ) => void;
  onConfirmAllDetails: () => void;
  onUpdateNotes: (notes: string) => void;
}

const ROW_ICONS: Record<IncidentFieldKey, typeof MapPin> = {
  incident_type: FileText,
  reported_location: MapPin,
  reported_time: Clock,
  affected_people_count: Users,
  hazards: AlertTriangle,
  reported_injuries: HeartPulse,
};

function EvidenceStatusBadge({ status }: { status: FieldStatus }) {
  if (status === 'INDEPENDENTLY_VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#3E6349] text-white">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          Verified
        </span>
        <span className="text-[11px] font-medium text-[#3E6349]">
          Independent source
        </span>
      </span>
    );
  }
  if (status === 'USER_VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6]">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#3E6349]" aria-hidden="true" />
        Verified
      </span>
    );
  }
  if (status === 'UNCERTAIN') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <AlertCircle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
        Unverified
      </span>
    );
  }
  if (status === 'USER_REPORTED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#F4F5F2] text-[#202522] border border-[#E9EAE6]">
        <FileText className="w-3.5 h-3.5 text-[#555A55]" aria-hidden="true" />
        Reported
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#F8F8F6] text-[#555A55] border border-[#E9EAE6]">
      <HelpCircle className="w-3.5 h-3.5 text-[#555A55]" aria-hidden="true" />
      Unknown
    </span>
  );
}

export function VerificationSheet({
  incident,
  readOnlyVerification = false,
  onUpdateField,
  onConfirmAllDetails,
  onUpdateNotes,
}: VerificationSheetProps) {
  const [editingKey, setEditingKey] = useState<IncidentFieldKey | null>(null);
  const [editStatus, setEditStatus] = useState<FieldStatus>('USER_VERIFIED');
  const [drafts, setDrafts] = useState<Record<IncidentFieldKey, string>>({
    incident_type: incident.fields.incident_type?.value ?? '',
    reported_location: incident.fields.reported_location?.value ?? '',
    reported_time: incident.fields.reported_time?.value ?? '',
    affected_people_count: incident.fields.affected_people_count?.value ?? '',
    hazards: incident.fields.hazards?.value ?? '',
    reported_injuries: incident.fields.reported_injuries?.value ?? '',
  });

  useEffect(() => {
    setEditingKey(null);
    setDrafts({
      incident_type: incident.fields.incident_type?.value ?? '',
      reported_location: incident.fields.reported_location?.value ?? '',
      reported_time: incident.fields.reported_time?.value ?? '',
      affected_people_count: incident.fields.affected_people_count?.value ?? '',
      hazards: incident.fields.hazards?.value ?? '',
      reported_injuries: incident.fields.reported_injuries?.value ?? '',
    });
  }, [incident.id, incident.analyzed_at, incident.fields]);

  const counts = getVerificationCounts(incident);
  const overall = getIncidentOverallStatus(incident);
  const progressPercent = Math.round((counts.verified / counts.total) * 100);
  const urgentHazards = detectUrgentHazards(incident);

  const missingFields = FIELD_METADATA.filter(
    ({ key }) => (incident.fields[key]?.status ?? 'MISSING') === 'MISSING'
  );

  const reviewableUnconfirmedCount = FIELD_METADATA.filter(
    ({ key }) =>
      Boolean(incident.fields[key]?.value?.trim()) &&
      !isConfirmedStatus(incident.fields[key]?.status ?? 'MISSING')
  ).length;

  const startEditing = (key: IncidentFieldKey) => {
    const current = incident.fields[key] ?? {
      value: null,
      status: 'MISSING' as FieldStatus,
      evidence_quote: null,
    };
    setDrafts((p) => ({ ...p, [key]: current.value ?? '' }));
    setEditStatus(
      current.status === 'INDEPENDENTLY_VERIFIED'
        ? 'INDEPENDENTLY_VERIFIED'
        : 'USER_VERIFIED'
    );
    setEditingKey(key);
  };

  const saveEdit = (key: IncidentFieldKey) => {
    const val = drafts[key].trim() || null;
    const nextStatus: FieldStatus = val ? editStatus : 'MISSING';
    onUpdateField(key, val, nextStatus);
    setEditingKey(null);
  };

  const handleEditKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    key: IncidentFieldKey
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveEdit(key);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Immediate Urgent Safety Warning — never waits for verification */}
      {urgentHazards.length > 0 && (
        <section
          role="alert"
          aria-label="Immediate Safety Warning"
          className="rounded-xl border border-[#F2C7C4] bg-[#FDF1F0] p-5 space-y-3 border-l-4 border-l-[#D94A43]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#D94A43] text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#9E2E28]">
                  Immediate Safety Warning
                </h2>
                <p className="text-xs text-[#7F2924] mt-0.5">
                  Urgent danger detected. Act on these precautions immediately—do not wait to confirm details.
                </p>
              </div>
            </div>

            <EmergencyActionLink
              number="112"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold shrink-0"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              Call 112
            </EmergencyActionLink>
          </div>

          <ul className="space-y-2">
            {urgentHazards.map((alert) => (
              <li
                key={alert.id}
                className="p-3 rounded-lg bg-[#FFFFFF] border border-[#F2C7C4] text-xs text-[#202522] leading-relaxed"
              >
                <strong className="text-[#B83B35]">{alert.category}:</strong>{' '}
                {alert.guidance}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* AI Analysis & Verification Card */}
      <section
        aria-label="AI Analysis and Verification"
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-5 min-w-0 overflow-hidden"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-md bg-[#F8F8F6] border border-[#E9EAE6] text-xs font-semibold text-[#202522]">
                {incident.id}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6]">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[#3E6349]"
                  aria-hidden="true"
                />
                Status: {incident.status || 'Submitted'}
              </span>
              {overall === 'VERIFIED' ? (
                <span className="text-xs font-medium text-[#3E6349]">
                  Confirmed ({counts.verified}/{counts.total})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <AlertCircle
                    className="w-3.5 h-3.5 text-amber-600"
                    aria-hidden="true"
                  />
                  Review items ({counts.verified}/{counts.total})
                </span>
              )}

              <div
                className="w-24 h-2 rounded-full bg-[#E9EAE6] overflow-hidden"
                role="progressbar"
                aria-valuenow={counts.verified}
                aria-valuemin={0}
                aria-valuemax={counts.total}
                aria-label="Verified fields progress"
              >
                <div
                  className="h-full rounded-full bg-[#738477] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold text-[#202522] [overflow-wrap:anywhere]">
              {incident.fields.incident_type.value ||
                incident.category ||
                'Emergency Report'}
            </h2>
          </div>

          {!readOnlyVerification && reviewableUnconfirmedCount > 0 && (
            <button
              type="button"
              onClick={onConfirmAllDetails}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-sm font-semibold transition-colors cursor-pointer min-h-[42px]"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              Confirm Details
            </button>
          )}
        </div>

        {readOnlyVerification && (
          <div className="p-3 rounded-lg bg-[#F0F4F1] border border-[#D4DDD6] text-xs text-[#3E6349]">
            These details were confirmed by you before submission. Verification status is locked on submitted reports and cannot be modified without an explicit re-verification workflow.
          </div>
        )}

        {/* AI-Generated Summary (never presented as verified fact) */}
        {incident.summary && (
          <div className="p-4 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] text-sm text-[#202522] space-y-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#555A55]">
              AI Incident Summary (Reported — verify below)
            </p>
            <p className="leading-relaxed [overflow-wrap:anywhere]">{incident.summary}</p>
          </div>
        )}

        {/* Multilingual Voice Transcripts (when captured) */}
        {(incident.original_transcript || incident.translated_transcript) && (
          <div className="p-4 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] space-y-2.5 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#555A55]">
              Voice Transcript &amp; Translation (preserved separately)
            </p>
            {incident.original_transcript && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-[#202522]">
                  Original ({incident.detected_language || incident.voice_language || 'Spoken'}):
                </span>
                <p className="text-xs text-[#202522] bg-[#FFFFFF] border border-[#E9EAE6] rounded-md p-2.5 leading-relaxed [overflow-wrap:anywhere]">
                  {incident.original_transcript}
                </p>
              </div>
            )}
            {incident.translated_transcript && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-[#3E6349]">
                  English Translation:
                </span>
                <p className="text-xs text-[#202522] bg-[#F0F4F1]/45 border border-[#D4DDD6] rounded-md p-2.5 leading-relaxed [overflow-wrap:anywhere]">
                  {incident.translated_transcript}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Missing Information Section */}
        <div className="p-4 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] space-y-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#555A55]">
            Missing Information
          </h3>
          {missingFields.length === 0 ? (
            <p className="text-xs text-[#3E6349] font-medium">
              All 5 sections contain reported or verified details.
            </p>
          ) : (
            <p className="text-xs text-[#202522]">
              Unknown:{' '}
              <strong>{missingFields.map((f) => f.label).join(', ')}</strong>.
              Click <strong>Add</strong> on any row below to provide missing details.
            </p>
          )}
        </div>

        {/* Organized 5 Extracted Information Sections */}
        <div className="space-y-3">
          {FIELD_METADATA.map(({ key, label, placeholder }) => {
            const field = incident.fields[key] ?? {
              value: null,
              status: 'MISSING' as FieldStatus,
              evidence_quote: null,
            };
            const Icon = ROW_ICONS[key];
            const isEditing = editingKey === key;
            const isConfirmed = isConfirmedStatus(field.status);
            const isUnverified = field.status === 'UNCERTAIN';

            return (
              <div
                key={key}
                className={`p-4 rounded-lg border transition-colors ${
                  isUnverified
                    ? 'border-amber-200 bg-amber-50/40'
                    : isConfirmed
                      ? 'border-[#D4DDD6] bg-[#F0F4F1]/45'
                      : 'border-[#E9EAE6] bg-[#FFFFFF]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-lg bg-[#F8F8F6] border border-[#E9EAE6] text-[#202522] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#555A55]">
                          {label}
                        </span>
                        <EvidenceStatusBadge status={field.status} />
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={drafts[key]}
                            onChange={(e) =>
                              setDrafts((p) => ({
                                ...p,
                                [key]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => handleEditKeyDown(e, key)}
                            placeholder={placeholder}
                            className="w-full px-3.5 py-2 rounded-lg border border-[#D5D7D2] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
                            autoFocus
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Verification status for ${label}`}
                              value={editStatus}
                              onChange={(e) =>
                                setEditStatus(e.target.value as FieldStatus)
                              }
                              className="px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] text-xs font-medium text-[#202522]"
                            >
                              <option value="USER_VERIFIED">Verified</option>
                              <option value="INDEPENDENTLY_VERIFIED">
                                Verified (Independent source)
                              </option>
                              <option value="USER_REPORTED">Reported</option>
                              <option value="UNCERTAIN">Unverified</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => saveEdit(key)}
                              className="px-3.5 py-2 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-xs font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingKey(null)}
                              className="px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-[#555A55] text-xs font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p
                            className={`text-sm [overflow-wrap:anywhere] ${
                              field.value
                                ? 'font-medium text-[#202522]'
                                : 'text-[#555A55] italic'
                            }`}
                          >
                            {field.value || 'Unknown'}
                          </p>
                          {key === 'reported_location' &&
                            typeof incident.location_lat === 'number' &&
                            typeof incident.location_lng === 'number' && (
                              <p className="text-xs text-[#555A55] break-words">
                                Pinned GPS coordinates:{' '}
                                {incident.location_lat.toFixed(5)},{' '}
                                {incident.location_lng.toFixed(5)}
                              </p>
                            )}
                          {field.evidence_quote && (
                            <p className="text-xs italic text-[#555A55] [overflow-wrap:anywhere]">
                              Source quote: &ldquo;{field.evidence_quote}&rdquo;
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {!readOnlyVerification && !isEditing && (
                    <div className="flex items-center gap-2 shrink-0">
                      {!isConfirmed && field.value && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateField(key, field.value, 'USER_VERIFIED')
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F0F4F1] hover:bg-[#738477] text-[#3E6349] hover:text-white border border-[#D4DDD6] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Verify
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditing(key)}
                        aria-label={`Edit ${label}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#202522] text-xs font-medium cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        {field.value ? 'Edit' : 'Add'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Additional Notes */}
        <div className="pt-3 border-t border-[#E9EAE6]">
          <label
            htmlFor="operator-notes"
            className="block text-xs font-semibold text-[#555A55] mb-1.5"
          >
            Additional Details / Access Notes
          </label>
          <input
            id="operator-notes"
            type="text"
            value={incident.operator_notes}
            onChange={(e) => onUpdateNotes(e.target.value)}
            placeholder="Gate code, floor number, or callback instructions..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
          />
        </div>
      </section>
    </div>
  );
}
