import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  FileCheck2,
  Loader2,
  Phone,
  PlusCircle,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import { EmergencyActionLink } from '../components/EmergencyActionLink';
import { IncidentIntake } from '../components/IncidentIntake';
import { IncidentTimeline } from '../components/IncidentTimeline';
import {
  ReviewAndVerifyStep,
  type ReviewDraftState,
} from '../components/ReviewAndVerifyStep';
import {
  StepProgressBar,
  type WorkflowStep,
} from '../components/StepProgressBar';
import type {
  MultilingualVoiceState,
  RecordedAudioState,
} from '../components/VoiceRecorderCard';
import { getCategoryMeta } from '../data/categories';
import {
  INCIDENT_CATEGORIES,
  type IncidentCategory,
  type IncidentRecord,
} from '../types/incident';
import {
  analyzeIncidentApi,
  submitConfirmedReportApi,
} from '../utils/api';
import { buildChecklist } from '../utils/checklist';
import { generateClientSubmissionId } from '../utils/reporterAuth';
import { buildClientTimeline, resolveIncidentTimeline } from '../utils/timeline';
import { detectUrgentHazards } from '../utils/urgentHazards';

interface ReportPageProps {
  activeDraft: IncidentRecord;
  onChangeText: (text: string) => void;
  onChangeCategory: (category: IncidentCategory) => void;
  onChangeLocation: (
    location: string,
    coords?: { lat: number | null; lng: number | null }
  ) => void;
  onChangeAdditionalDetails: (details: string) => void;
  onAttachImage: (
    file: File | null,
    dataUrl: string | null,
    resolvedMime?: string | null
  ) => void;
  onResetDraft: () => void;
  onReportSubmitted: (incident: IncidentRecord) => void;
  onOpenSubmittedExport: (incident: IncidentRecord) => void;
}

export function ReportPage({
  activeDraft,
  onChangeText,
  onChangeCategory,
  onChangeLocation,
  onChangeAdditionalDetails,
  onAttachImage,
  onResetDraft,
  onReportSubmitted,
  onOpenSubmittedExport,
}: ReportPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const appliedParamRef = useRef<string | null>(null);

  const [step, setStep] = useState<WorkflowStep>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [audioState, setAudioState] = useState<RecordedAudioState | null>(null);
  const [multilingualVoice, setMultilingualVoice] =
    useState<MultilingualVoiceState>({
      voiceLanguage: 'en',
      detectedLanguage: null,
      originalTranscript: '',
      translatedTranscript: '',
    });
  const audioUrlRef = useRef<string | null>(null);
  audioUrlRef.current = audioState?.objectUrl ?? null;

  const handleMultilingualChange = (patch: Partial<MultilingualVoiceState>) => {
    setMultilingualVoice((prev) => ({ ...prev, ...patch }));
  };

  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<ReviewDraftState | null>(null);
  const [clientSubmissionId, setClientSubmissionId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedIncident, setSubmittedIncident] =
    useState<IncidentRecord | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const paramCat = searchParams.get('category') as IncidentCategory | null;
    if (
      paramCat &&
      paramCat !== appliedParamRef.current &&
      INCIDENT_CATEGORIES.includes(paramCat) &&
      step === 1
    ) {
      appliedParamRef.current = paramCat;
      onChangeCategory(paramCat);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, step, onChangeCategory]);

  const urgentHazards = detectUrgentHazards(activeDraft);
  const categoryMeta = getCategoryMeta(activeDraft.category);
  const CategoryIcon = categoryMeta.icon;

  const hasDescriptionOrVoice =
    activeDraft.raw_text.trim().length > 0 ||
    Boolean(multilingualVoice.originalTranscript.trim()) ||
    Boolean(audioState);
  const hasLocation =
    activeDraft.user_location_input.trim().length > 0 ||
    (activeDraft.location_lat != null && activeDraft.location_lng != null);
  const hasPhoto = Boolean(activeDraft.image_data_url);

  const completenessItems = [
    { label: 'Emergency Category', done: true, detail: activeDraft.category },
    {
      label: 'Description / Voice',
      done: hasDescriptionOrVoice,
      detail: hasDescriptionOrVoice ? 'Added' : 'Type or record voice note',
    },
    {
      label: 'Location / GPS',
      done: hasLocation,
      detail: hasLocation ? 'Added' : 'Pin map or enter address',
    },
    {
      label: 'Scene Photo (Optional)',
      done: hasPhoto,
      detail: hasPhoto ? 'Attached' : 'Optional visual context',
    },
  ];

  const completedCoreCount = [true, hasDescriptionOrVoice, hasLocation].filter(
    Boolean
  ).length;
  const readinessPct = Math.round((completedCoreCount / 3) * 100);

  const handleAnalyseReport = async () => {
    setAnalyzeError(null);
    setSubmitError(null);
    setStep(2);

    try {
      const response = await analyzeIncidentApi({
        rawText: activeDraft.raw_text,
        category: activeDraft.category,
        locationInput: activeDraft.user_location_input,
        locationLat: activeDraft.location_lat ?? null,
        locationLng: activeDraft.location_lng ?? null,
        additionalDetails: activeDraft.additional_details,
        imageFile: selectedFile,
        imageDataUrl: activeDraft.image_data_url,
        imageName: activeDraft.image_name,
        audioBlob: audioState?.blob ?? null,
        audioMimeType: audioState?.mimeType ?? null,
        voiceLanguage: multilingualVoice.voiceLanguage,
        detectedLanguage: multilingualVoice.detectedLanguage,
        originalTranscript: multilingualVoice.originalTranscript.trim() || null,
        translatedTranscript:
          multilingualVoice.translatedTranscript.trim() || null,
      });

      const { extraction, extracted_at, model } = response;
      const chosenCategory =
        activeDraft.category !== 'Other'
          ? activeDraft.category
          : extraction.suggested_category;

      // Ensure user-entered location/coordinates remain preserved if AI didn't extract one
      const mergedLocationField =
        extraction.reported_location.status === 'MISSING' &&
        activeDraft.user_location_input.trim()
          ? {
              value: activeDraft.user_location_input.trim(),
              status: 'USER_REPORTED' as const,
              evidence_quote: activeDraft.user_location_input.trim(),
            }
          : extraction.reported_location;

      setReviewDraft({
        analyzed_at: extracted_at,
        ai_model: model,
        category: chosenCategory,
        severity: extraction.suggested_severity,
        summary: extraction.incident_summary,
        ai_summary_draft: extraction.incident_summary,
        user_location_input:
          mergedLocationField.value || activeDraft.user_location_input,
        location_lat: activeDraft.location_lat ?? null,
        location_lng: activeDraft.location_lng ?? null,
        additional_details: activeDraft.additional_details,
        raw_text: activeDraft.raw_text,
        image_name: response.image_name ?? activeDraft.image_name,
        image_mime_type:
          response.image_mime_type ?? activeDraft.image_mime_type,
        image_data_url:
          response.image_data_url ?? activeDraft.image_data_url,
        audio_attached: Boolean(response.audio_attached ?? audioState),
        voice_language:
          response.voice_language ?? multilingualVoice.voiceLanguage,
        detected_language:
          response.detected_language ?? multilingualVoice.detectedLanguage,
        original_transcript:
          response.original_transcript ??
          (multilingualVoice.originalTranscript.trim() || null),
        translated_transcript:
          response.translated_transcript ??
          (multilingualVoice.translatedTranscript.trim() || null),
        fields: {
          incident_type: extraction.incident_type,
          reported_location: mergedLocationField,
          reported_time: extraction.reported_time,
          affected_people_count: extraction.affected_people_count,
          hazards: extraction.hazards,
          reported_injuries: extraction.reported_injuries,
        },
        checklist: buildChecklist(extraction.suggested_actions),
      });
      setClientSubmissionId(generateClientSubmissionId());
      setStep(3);
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Unable to analyse emergency report.'
      );
      setStep(1);
    }
  };

  const handleConfirmAndSubmit = async () => {
    if (!reviewDraft || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const submissionId = clientSubmissionId || generateClientSubmissionId();
      if (!clientSubmissionId) {
        setClientSubmissionId(submissionId);
      }

      const nowIso = new Date().toISOString();
      const confirmedFields = { ...reviewDraft.fields };
      (
        Object.keys(confirmedFields) as Array<keyof typeof confirmedFields>
      ).forEach((key) => {
        const f = confirmedFields[key];
        if (f.value && f.value.trim()) {
          confirmedFields[key] = {
            ...f,
            value: f.value.trim(),
            status: 'USER_VERIFIED',
            verified_at: f.verified_at || nowIso,
          };
        } else {
          confirmedFields[key] = {
            value: null,
            status: 'MISSING',
            evidence_quote: null,
            verified_at: null,
          };
        }
      });

      const saved = await submitConfirmedReportApi({
        user_confirmed: true,
        client_submission_id: submissionId,
        draft_created_at: activeDraft.draft_created_at ?? activeDraft.created_at,
        analyzed_at: reviewDraft.analyzed_at,
        confirmed_at: nowIso,
        category: reviewDraft.category,
        severity: reviewDraft.severity,
        summary: reviewDraft.summary,
        ai_summary_draft: reviewDraft.ai_summary_draft,
        user_location_input:
          confirmedFields.reported_location.value ||
          reviewDraft.user_location_input,
        location_lat: reviewDraft.location_lat,
        location_lng: reviewDraft.location_lng,
        additional_details: reviewDraft.additional_details,
        raw_text: reviewDraft.raw_text,
        image_name: reviewDraft.image_name,
        image_mime_type: reviewDraft.image_mime_type,
        image_data_url: reviewDraft.image_data_url,
        audio_attached: reviewDraft.audio_attached,
        voice_language: reviewDraft.voice_language,
        detected_language: reviewDraft.detected_language,
        original_transcript: reviewDraft.original_transcript,
        translated_transcript: reviewDraft.translated_transcript,
        ai_model: reviewDraft.ai_model,
        fields: confirmedFields,
        checklist: reviewDraft.checklist,
        operator_notes: reviewDraft.additional_details,
      });

      onReportSubmitted(saved);
      setSubmittedIncident(saved);
      setStep(4);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your confirmed report.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartAnotherReport = () => {
    if (audioState) {
      URL.revokeObjectURL(audioState.objectUrl);
    }
    setAudioState(null);
    setSelectedFile(null);
    setMultilingualVoice({
      voiceLanguage: 'en',
      detectedLanguage: null,
      originalTranscript: '',
      translatedTranscript: '',
    });
    setReviewDraft(null);
    setSubmittedIncident(null);
    setClientSubmissionId('');
    setAnalyzeError(null);
    setSubmitError(null);
    onResetDraft();
    setStep(1);
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#202522]">
            Report Emergency
          </h1>
          <p className="text-sm text-[#555A55] mt-1">
            Describe what happened, let Gemini organise it, verify every detail yourself, and submit to save your report.
          </p>
        </div>

        <EmergencyActionLink
          number="112"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold shrink-0"
        >
          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
          Need immediate help? Call 112
        </EmergencyActionLink>
      </div>

      {/* Clear 4-Step Progress Indicator */}
      <StepProgressBar currentStep={step} />

      {/* Direct Dispatch Clarification Notice */}
      {step !== 4 && (
        <div
          role="note"
          className="rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] px-4 py-3 text-xs text-[#555A55] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong className="text-[#202522]">Important:</strong> RescueBridge organises and records your emergency report—it does <strong>not</strong> automatically dispatch police, ambulance, or fire teams.
          </span>
        </div>
      )}

      {/* STEP 1: Create Emergency Report */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 min-w-0">
            <IncidentIntake
              incidentId={activeDraft.id}
              rawText={activeDraft.raw_text}
              category={activeDraft.category}
              locationInput={activeDraft.user_location_input}
              locationLat={activeDraft.location_lat}
              locationLng={activeDraft.location_lng}
              additionalDetails={activeDraft.additional_details}
              imageName={activeDraft.image_name}
              imageMimeType={activeDraft.image_mime_type}
              imageDataUrl={activeDraft.image_data_url}
              selectedFile={selectedFile}
              audioState={audioState}
              multilingualVoice={multilingualVoice}
              isAnalyzing={false}
              analyzeError={analyzeError}
              onChangeText={onChangeText}
              onChangeCategory={onChangeCategory}
              onChangeLocation={onChangeLocation}
              onChangeAdditionalDetails={onChangeAdditionalDetails}
              onAttachImage={onAttachImage}
              onSelectFileChange={setSelectedFile}
              onAudioChange={setAudioState}
              onMultilingualChange={handleMultilingualChange}
              onAnalyze={() => void handleAnalyseReport()}
            />
          </div>

          <aside
            aria-label="Instant Safety and Readiness"
            className="lg:col-span-5 min-w-0 lg:sticky lg:top-20 space-y-5"
          >
            {/* Immediate Precaution Banner */}
            <section
              role="status"
              aria-label="Immediate Precaution Banner"
              className={`bg-[#FFFFFF] border rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5 space-y-4 ${
                urgentHazards.length > 0 || activeDraft.category !== 'Other'
                  ? 'border-[#F2C7C4] border-l-4 border-l-[#D94A43]'
                  : 'border-[#E9EAE6]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${categoryMeta.badgeClass}`}
                  >
                    <CategoryIcon className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D94A43]">
                      Instant Safety Guidance
                    </span>
                    <h2 className="text-base font-semibold text-[#202522] [overflow-wrap:anywhere]">
                      {categoryMeta.immediatePrecautionTitle}
                    </h2>
                  </div>
                </div>

                <EmergencyActionLink
                  number="112"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold shrink-0"
                >
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  112
                </EmergencyActionLink>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs sm:text-sm text-[#202522] leading-relaxed">
                {categoryMeta.immediatePrecautionText}
              </div>

              {urgentHazards.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-[#B83B35] flex items-center gap-1.5">
                    <ShieldAlert
                      className="w-4 h-4 text-[#D94A43]"
                      aria-hidden="true"
                    />
                    Detected in your notes right now:
                  </p>
                  <ul className="space-y-2">
                    {urgentHazards.map((alert) => (
                      <li
                        key={alert.id}
                        className="p-3 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-[#202522] leading-relaxed"
                      >
                        <strong className="text-amber-900">
                          {alert.category}:
                        </strong>{' '}
                        {alert.guidance}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Input Completeness Meter */}
            <section
              aria-label="Input Completeness Meter"
              className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#202522]">
                    Input Completeness
                  </h2>
                  <p className="text-xs text-[#555A55]">
                    Share whichever inputs are easiest right now.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6] text-xs font-semibold shrink-0">
                  {readinessPct}% Ready
                </span>
              </div>

              <div
                className="w-full h-2 rounded-full bg-[#E9EAE6] overflow-hidden"
                role="progressbar"
                aria-valuenow={readinessPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Report completeness"
              >
                <div
                  className="h-full rounded-full bg-[#738477] transition-all duration-300"
                  style={{ width: `${readinessPct}%` }}
                />
              </div>

              <ul className="space-y-2.5">
                {completenessItems.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-[#202522]">
                      {item.done ? (
                        <CheckCircle2
                          className="w-4 h-4 text-[#3E6349] shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="w-4 h-4 text-[#C4C7C2] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      {item.label}
                    </span>
                    <span className="text-[#555A55] text-right truncate">
                      {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}

      {/* STEP 2: Gemini AI Analysis Loading Screen */}
      {step === 2 && (
        <section
          aria-live="polite"
          className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-8 sm:p-12 text-center space-y-5 max-w-2xl mx-auto"
        >
          <div className="w-12 h-12 rounded-xl bg-[#FDF1F0] border border-[#F2C7C4] text-[#D94A43] flex items-center justify-center mx-auto">
            <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-[#202522]">
              Gemini AI is organising your emergency report...
            </h2>
            <p className="text-sm text-[#555A55] leading-relaxed max-w-lg mx-auto">
              Extracting category, summary, location, affected people, injuries or damage, and missing details. Nothing has been saved or submitted yet—you will review and verify everything next.
            </p>
          </div>
          <div className="pt-2">
            <EmergencyActionLink
              number="112"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs sm:text-sm font-semibold"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              Do not wait if urgent — Call 112
            </EmergencyActionLink>
          </div>
        </section>
      )}

      {/* STEP 3: Dedicated User Verification Screen */}
      {step === 3 && reviewDraft && (
        <div className="space-y-6">
          <IncidentTimeline
            title="Live Report Progress"
            variant="compact"
            entries={buildClientTimeline({
              status: 'User Confirmed',
              draft_created_at:
                activeDraft.draft_created_at ?? activeDraft.created_at,
              analyzed_at: reviewDraft.analyzed_at,
              confirmed_at: null,
              submitted_at: null,
              closed_at: null,
            })}
          />
          <ReviewAndVerifyStep
            draft={reviewDraft}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onUpdateDraft={(updater) =>
              setReviewDraft((prev) => (prev ? updater(prev) : prev))
            }
            onBackToEdit={() => {
              setSubmitError(null);
              setStep(1);
            }}
            onConfirmAndSubmit={() => void handleConfirmAndSubmit()}
          />
        </div>
      )}

      {/* STEP 4: Final Confirmed Submission Screen */}
      {step === 4 && submittedIncident && (
        <div className="space-y-6 max-w-3xl mx-auto">
          <section
            aria-label="Report Submission Confirmation"
            className="bg-[#FFFFFF] border border-[#D4DDD6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-6 sm:p-8 space-y-6"
          >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#F0F4F1] border border-[#D4DDD6] text-[#3E6349] flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6] text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Status: {submittedIncident.status}
                </span>
                <h2 className="text-xl sm:text-2xl font-bold text-[#202522] mt-2">
                  Emergency Report Saved &amp; Confirmed
                </h2>
                <p className="text-xs sm:text-sm text-[#555A55] mt-1">
                  Your confirmed report is stored securely in your private My Reports history. Remember to call 112 directly if responders have not been contacted yet.
                </p>
              </div>
            </div>

            <EmergencyActionLink
              number="112"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs font-semibold shrink-0"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              Call 112
            </EmergencyActionLink>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] p-4 text-xs sm:text-sm">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                Incident ID
              </dt>
              <dd className="font-semibold text-[#202522] mt-0.5">
                {submittedIncident.id}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                Report Status
              </dt>
              <dd className="font-semibold text-[#3E6349] mt-0.5">
                {submittedIncident.status}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                Emergency Category
              </dt>
              <dd className="font-medium text-[#202522] mt-0.5">
                {submittedIncident.category}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#555A55]">
                Submitted Date &amp; Time
              </dt>
              <dd className="font-medium text-[#202522] mt-0.5">
                {new Date(
                  submittedIncident.confirmed_at || submittedIncident.created_at
                ).toLocaleString()}
              </dd>
            </div>
          </dl>

          <div className="p-4 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#555A55]">
              Confirmed Report Summary
            </h3>
            <p className="text-sm text-[#202522] leading-relaxed [overflow-wrap:anywhere]">
              {submittedIncident.summary ||
                submittedIncident.fields.incident_type.value ||
                'Confirmed report'}
            </p>
            {(submittedIncident.fields.reported_location.value ||
              submittedIncident.user_location_input) && (
              <p className="text-xs text-[#555A55] pt-1">
                <strong className="text-[#202522]">Location:</strong>{' '}
                {submittedIncident.fields.reported_location.value ||
                  submittedIncident.user_location_input}
                {typeof submittedIncident.location_lat === 'number' &&
                  typeof submittedIncident.location_lng === 'number' &&
                  ` (${submittedIncident.location_lat.toFixed(5)}, ${submittedIncident.location_lng.toFixed(5)})`}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/incidents/${encodeURIComponent(submittedIncident.id)}`
                )
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-sm font-semibold cursor-pointer"
            >
              Open Full Report &amp; Timeline
            </button>
            <Link
              to="/my-reports"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-sm font-semibold text-[#202522]"
            >
              View My Reports
            </Link>
            <button
              type="button"
              onClick={() => onOpenSubmittedExport(submittedIncident)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-sm font-semibold text-[#202522] cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#555A55]" aria-hidden="true" />
              Share / Download
            </button>
            <button
              type="button"
              onClick={handleStartAnotherReport}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-[#3E6349] hover:text-[#202522] cursor-pointer ml-auto"
            >
              <PlusCircle className="w-4 h-4" aria-hidden="true" />
              Create Another Report
            </button>
          </div>
        </section>

          <IncidentTimeline
            entries={resolveIncidentTimeline(submittedIncident)}
            title="Report Tracking Timeline"
          />
        </div>
      )}
    </div>
  );
}
