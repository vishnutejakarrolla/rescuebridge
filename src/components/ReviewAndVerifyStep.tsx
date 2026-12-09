import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  FileText,
  HelpCircle,
  Loader2,
  MapPin,
  Phone,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { CATEGORY_META_LIST } from '../data/categories';
import {
  FIELD_METADATA,
  type ChecklistItem,
  type FieldStatus,
  type IncidentCategory,
  type IncidentField,
  type IncidentFieldKey,
  type IncidentSeverity,
} from '../types/incident';
import { EmergencyActionLink } from './EmergencyActionLink';

export interface ReviewDraftState {
  analyzed_at: string;
  ai_model: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string;
  ai_summary_draft: string;
  user_location_input: string;
  location_lat: number | null;
  location_lng: number | null;
  additional_details: string;
  raw_text: string;
  image_name: string | null;
  image_mime_type: string | null;
  image_data_url: string | null;
  audio_attached: boolean;
  voice_language?: string | null;
  detected_language?: string | null;
  original_transcript?: string | null;
  translated_transcript?: string | null;
  fields: Record<IncidentFieldKey, IncidentField>;
  checklist: ChecklistItem[];
}

interface ReviewAndVerifyStepProps {
  draft: ReviewDraftState;
  isSubmitting: boolean;
  submitError: string | null;
  onUpdateDraft: (updater: (prev: ReviewDraftState) => ReviewDraftState) => void;
  onBackToEdit: () => void;
  onConfirmAndSubmit: () => void;
}

function ProvenanceBadge({ status }: { status: FieldStatus }) {
  if (status === 'USER_VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6]">
        <CheckCircle2 className="w-3 h-3 text-[#3E6349]" aria-hidden="true" />
        Confirmed by you
      </span>
    );
  }
  if (status === 'USER_REPORTED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F4F5F2] text-[#202522] border border-[#E9EAE6]">
        <FileText className="w-3 h-3 text-[#555A55]" aria-hidden="true" />
        Explicitly provided
      </span>
    );
  }
  if (status === 'UNCERTAIN') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <AlertCircle className="w-3 h-3 text-amber-600" aria-hidden="true" />
        AI-inferred / uncertain
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F8F8F6] text-[#555A55] border border-[#E9EAE6]">
      <HelpCircle className="w-3 h-3 text-[#555A55]" aria-hidden="true" />
      Missing / not stated
    </span>
  );
}

export function ReviewAndVerifyStep({
  draft,
  isSubmitting,
  submitError,
  onUpdateDraft,
  onBackToEdit,
  onConfirmAndSubmit,
}: ReviewAndVerifyStepProps) {
  const [attestationChecked, setAttestationChecked] = useState(false);

  const missingOrUncertain = FIELD_METADATA.filter(({ key }) => {
    const st = draft.fields[key].status;
    return st === 'MISSING' || st === 'UNCERTAIN';
  });

  const handleFieldValueChange = (key: IncidentFieldKey, nextVal: string) => {
    const now = new Date().toISOString();
    onUpdateDraft((prev) => {
      const trimmed = nextVal.trim();
      const prevField = prev.fields[key];
      const nextStatus: FieldStatus = trimmed ? 'USER_VERIFIED' : 'MISSING';
      return {
        ...prev,
        ...(key === 'reported_location' ? { user_location_input: nextVal } : {}),
        fields: {
          ...prev.fields,
          [key]: {
            ...prevField,
            value: nextVal,
            status: nextStatus,
            verified_at: nextStatus === 'USER_VERIFIED' ? now : null,
          },
        },
      };
    });
  };

  const handleConfirmSingleField = (key: IncidentFieldKey) => {
    const now = new Date().toISOString();
    onUpdateDraft((prev) => {
      const f = prev.fields[key];
      if (!f.value || !f.value.trim()) return prev;
      return {
        ...prev,
        fields: {
          ...prev.fields,
          [key]: {
            ...f,
            status: 'USER_VERIFIED',
            verified_at: now,
          },
        },
      };
    });
  };

  const handleToggleChecklist = (itemId: string) => {
    onUpdateDraft((prev) => ({
      ...prev,
      checklist: prev.checklist.map((c) =>
        c.id === itemId ? { ...c, completed: !c.completed } : c
      ),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Required User Responsibility Banner */}
      <div
        role="alert"
        className="bg-[#FDF1F0] border border-[#F2C7C4] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3 min-w-0">
          <ShieldAlert
            className="w-5 h-5 text-[#D94A43] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-semibold text-[#202522] leading-snug [overflow-wrap:anywhere]">
              Please review the AI-generated information carefully. You are responsible for confirming that the report accurately represents what you observed.
            </p>
            <p className="text-xs text-[#555A55]">
              Gemini AI has NOT verified these details and submitting does NOT notify police, ambulance, or fire teams automatically. Call 112 directly for urgent dispatch.
            </p>
          </div>
        </div>

        <EmergencyActionLink
          number="112"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold shrink-0"
        >
          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
          Call 112
        </EmergencyActionLink>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Editable Verification Form (7 cols) */}
        <section
          aria-label="Review and Edit AI Extracted Details"
          className="lg:col-span-7 min-w-0 bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-6 overflow-hidden"
        >
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]">
              Step 3 — User Verification
            </span>
            <h2 className="text-xl font-semibold text-[#202522]">
              Review &amp; Confirm Extracted Report
            </h2>
            <p className="text-xs text-[#555A55]">
              Correct any mistakes, fill in missing details if known, or leave unknown details blank before confirming.
            </p>
          </div>

          {/* Emergency Category Correction */}
          <div className="space-y-1.5">
            <label
              htmlFor="verify-category"
              className="block text-sm font-medium text-[#202522]"
            >
              Emergency Category
            </label>
            <select
              id="verify-category"
              value={draft.category}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  category: e.target.value as IncidentCategory,
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            >
              {CATEGORY_META_LIST.map(({ category }) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          {/* Incident Summary Editing */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="verify-summary"
                className="text-sm font-medium text-[#202522]"
              >
                Incident Summary (editable)
              </label>
              <span className="text-[11px] font-medium text-[#555A55]">
                {draft.summary.trim() === draft.ai_summary_draft.trim()
                  ? 'AI-organised draft'
                  : 'Edited by you'}
              </span>
            </div>
            <textarea
              id="verify-summary"
              rows={3}
              value={draft.summary}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  summary: e.target.value,
                }))
              }
              placeholder="Write or refine a concise factual summary of what happened..."
              className="w-full p-3.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] leading-relaxed"
            />
          </div>

          {/* All Editable Extracted Fields */}
          <div className="space-y-4">
            {FIELD_METADATA.map(({ key, label, placeholder, helpText }) => {
              const field = draft.fields[key];
              const isMissing = field.status === 'MISSING';
              const isUncertain = field.status === 'UNCERTAIN';
              const hasValue = Boolean(field.value && field.value.trim());

              return (
                <div
                  key={key}
                  className={`p-3.5 rounded-lg border space-y-2 min-w-0 ${
                    isUncertain
                      ? 'border-amber-200 bg-amber-50/40'
                      : field.status === 'USER_VERIFIED'
                        ? 'border-[#D4DDD6] bg-[#F0F4F1]/45'
                        : 'border-[#E9EAE6] bg-[#F8F8F6]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`verify-field-${key}`}
                      className="text-xs font-semibold text-[#202522]"
                    >
                      {label}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <ProvenanceBadge status={field.status} />
                      {hasValue && field.status !== 'USER_VERIFIED' && (
                        <button
                          type="button"
                          onClick={() => handleConfirmSingleField(key)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D4DDD6] bg-[#FFFFFF] hover:bg-[#738477] text-[#3E6349] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Looks accurate
                        </button>
                      )}
                    </div>
                  </div>

                  <input
                    id={`verify-field-${key}`}
                    type="text"
                    value={field.value ?? ''}
                    onChange={(e) => handleFieldValueChange(key, e.target.value)}
                    placeholder={
                      isMissing ? `Not mentioned — ${placeholder}` : placeholder
                    }
                    className="w-full min-w-0 px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#555A55]">
                    <span>{helpText}</span>
                    {key === 'reported_location' &&
                      draft.location_lat !== null &&
                      draft.location_lng !== null && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#202522]">
                          <MapPin
                            className="w-3 h-3 text-[#D94A43]"
                            aria-hidden="true"
                          />
                          GPS: {draft.location_lat.toFixed(5)},{' '}
                          {draft.location_lng.toFixed(5)}
                        </span>
                      )}
                  </div>

                  {field.evidence_quote && (
                    <p className="text-[11px] italic text-[#555A55] [overflow-wrap:anywhere]">
                      Source from your intake: &ldquo;{field.evidence_quote}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Original User Notes & Multilingual Transcripts Reference */}
          {(draft.raw_text.trim() ||
            draft.original_transcript ||
            draft.translated_transcript ||
            draft.image_data_url ||
            draft.audio_attached) && (
            <div className="p-3.5 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] space-y-2.5">
              <p className="text-xs font-semibold text-[#555A55] uppercase tracking-wider">
                Original User Input &amp; Transcripts (preserved separately)
              </p>
              {draft.original_transcript && (
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#202522]">
                    Original Transcript (
                    {draft.detected_language || draft.voice_language || 'spoken'}
                    ):
                  </span>
                  <p className="text-xs text-[#202522] bg-[#FFFFFF] border border-[#E9EAE6] rounded-md p-2.5 leading-relaxed [overflow-wrap:anywhere]">
                    {draft.original_transcript}
                  </p>
                </div>
              )}
              {draft.translated_transcript && (
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#3E6349]">
                    English Translation:
                  </span>
                  <p className="text-xs text-[#202522] bg-[#F0F4F1]/50 border border-[#D4DDD6] rounded-md p-2.5 leading-relaxed [overflow-wrap:anywhere]">
                    {draft.translated_transcript}
                  </p>
                </div>
              )}
              {draft.raw_text.trim() &&
                draft.raw_text.trim() !== draft.original_transcript &&
                draft.raw_text.trim() !== draft.translated_transcript && (
                  <p className="text-xs text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
                    {draft.raw_text}
                  </p>
                )}
              <div className="flex flex-wrap gap-2 text-[11px] text-[#555A55]">
                {draft.audio_attached && (
                  <span className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#E9EAE6]">
                    Voice recording attached
                  </span>
                )}
                {draft.image_data_url && (
                  <span className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#E9EAE6]">
                    Photo attached ({draft.image_name || 'scene photo'})
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Mandatory Explicit Confirmation Checkbox */}
          <div className="pt-4 border-t border-[#E9EAE6] space-y-4">
            <label className="flex items-start gap-3 p-3.5 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] cursor-pointer">
              <input
                type="checkbox"
                checked={attestationChecked}
                onChange={(e) => setAttestationChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#738477] cursor-pointer shrink-0"
              />
              <span className="text-xs sm:text-sm text-[#202522] leading-relaxed">
                I have reviewed and verified all extracted details above, and I confirm that this report accurately represents what I observed.
              </span>
            </label>

            {submitError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]"
                  aria-hidden="true"
                />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={onBackToEdit}
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-sm font-semibold text-[#202522] cursor-pointer disabled:opacity-50 min-h-[46px]"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Edit Report
              </button>

              <button
                type="button"
                disabled={!attestationChecked || isSubmitting}
                onClick={onConfirmAndSubmit}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed min-h-[46px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Submitting Confirmed Report...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Confirm &amp; Submit
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right Column (5 cols): Missing Information + Suggested Next Steps */}
        <aside className="lg:col-span-5 min-w-0 space-y-5">
          <section
            aria-label="Missing or Uncertain Information"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="w-4 h-4 text-amber-600 shrink-0"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-[#202522]">
                Missing or Uncertain Details
              </h3>
            </div>

            {missingOrUncertain.length === 0 ? (
              <p className="text-xs text-[#3E6349] bg-[#F0F4F1] border border-[#D4DDD6] rounded-lg p-3">
                All fields have been explicitly reported or confirmed by you.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {missingOrUncertain.map(({ key, label }) => (
                  <li
                    key={key}
                    className="text-xs text-[#202522] bg-[#F8F8F6] border border-[#E9EAE6] rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium">{label}</span>
                    <span className="text-[11px] text-amber-800 font-semibold">
                      {draft.fields[key].status === 'MISSING'
                        ? 'Not stated'
                        : 'Double-check'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label="Suggested Non-Diagnostic Next Steps"
            className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5 space-y-3"
          >
            <div>
              <h3 className="text-sm font-semibold text-[#202522]">
                Suggested Safety Next Steps
              </h3>
              <p className="text-[11px] text-[#555A55] mt-0.5">
                General scene-safety reminders only (not medical diagnoses or clinical advice).
              </p>
            </div>

            <ul className="space-y-2">
              {draft.checklist.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={item.completed}
                    onClick={() => handleToggleChecklist(item.id)}
                    className={`w-full flex items-start gap-2.5 p-3 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                      item.completed
                        ? 'bg-[#F0F4F1] border-[#D4DDD6] text-[#3E6349]'
                        : 'bg-[#F8F8F6] border-[#E9EAE6] hover:bg-[#FFFFFF] text-[#202522]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                        item.completed
                          ? 'bg-[#738477] border-[#738477] text-white'
                          : 'bg-[#FFFFFF] border-[#C4C7C2] text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere] leading-snug">
                      {item.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
