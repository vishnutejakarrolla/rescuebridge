import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  handleAudioUpload,
  handleIntakeUpload,
  type UploadedIntakeFiles,
} from '../middleware/upload.js';
import {
  analyzeIncidentWithGemini,
  transcribeAudioWithGemini,
  translateTranscriptToEnglish,
} from '../services/gemini.js';
import {
  INCIDENT_CATEGORIES,
  normalizeCategory,
  type FieldVerificationStatus,
  type IncidentCategory,
  type IncidentFieldsMap,
  type IncidentSeverity,
  type StoredChecklistItem,
  type StoredIncidentField,
} from '../models/Incident.js';
import {
  closeIncidentByOwner,
  computeDashboardStats,
  createConfirmedIncident,
  deleteIncident,
  getIncidentByIdScoped,
  listIncidents,
  matchesFilter,
  updateIncidentNotesOrChecklist,
} from '../services/incidentStore.js';
import {
  createRateLimiter,
  requireReporterSession,
  sanitizePublicErrorMessage,
  type ReporterRequest,
} from '../middleware/security.js';
import { getDatabaseStatus } from '../db/connect.js';

export const incidentsRouter = Router();

const aiRateLimiter = createRateLimiter({
  keyPrefix: 'ai',
  windowMs: 60 * 1000,
  max: 30,
  message:
    'Too many AI analysis/transcription requests. Please wait a moment and try again.',
});

const writeRateLimiter = createRateLimiter({
  keyPrefix: 'incidents_write',
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many report requests. Please wait a moment and try again.',
});

const SAFE_IMAGE_DATA_URL_REGEX =
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

const VALID_CATEGORIES = new Set<IncidentCategory>(INCIDENT_CATEGORIES);

const VALID_SEVERITIES = new Set<IncidentSeverity>([
  'CRITICAL',
  'HIGH',
  'MODERATE',
  'LOW',
]);

const VALID_SUBMISSION_FIELD_STATUSES = new Set<FieldVerificationStatus>([
  'MISSING',
  'UNCERTAIN',
  'USER_REPORTED',
  'USER_VERIFIED',
]);

function generateIncidentCode(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RB-${y}${m}${d}-${suffix}`;
}

function parseIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function parseCoordinatePair(
  rawLat: unknown,
  rawLng: unknown
): { lat: number | null; lng: number | null; error?: string } {
  const latEmpty =
    rawLat === undefined || rawLat === null || String(rawLat).trim() === '';
  const lngEmpty =
    rawLng === undefined || rawLng === null || String(rawLng).trim() === '';

  if (latEmpty && lngEmpty) {
    return { lat: null, lng: null };
  }
  if (latEmpty !== lngEmpty) {
    return {
      lat: null,
      lng: null,
      error: 'Both latitude and longitude are required when pinning coordinates.',
    };
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return {
      lat: null,
      lng: null,
      error: 'Invalid location coordinates provided.',
    };
  }

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function sanitizeField(
  raw: unknown,
  confirmedAt: string
): StoredIncidentField {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const rawVal =
    typeof obj.value === 'string' && obj.value.trim().length > 0
      ? obj.value.trim().slice(0, 1000)
      : null;

  // Never allow client submissions to forge INDEPENDENTLY_VERIFIED status.
  let status: FieldVerificationStatus =
    typeof obj.status === 'string' &&
    VALID_SUBMISSION_FIELD_STATUSES.has(obj.status as FieldVerificationStatus)
      ? (obj.status as FieldVerificationStatus)
      : obj.status === 'INDEPENDENTLY_VERIFIED' && rawVal
        ? 'USER_VERIFIED'
        : rawVal
          ? 'USER_VERIFIED'
          : 'MISSING';

  if (!rawVal) {
    status = 'MISSING';
  }

  const evidenceQuote =
    typeof obj.evidence_quote === 'string' && obj.evidence_quote.trim().length > 0
      ? obj.evidence_quote.trim().slice(0, 1000)
      : null;

  return {
    value: rawVal,
    status,
    evidence_quote: evidenceQuote,
    verified_at: status === 'USER_VERIFIED' ? confirmedAt : null,
  };
}

function sanitizeFieldsMap(
  rawFields: unknown,
  confirmedAt: string
): IncidentFieldsMap {
  const obj = (rawFields && typeof rawFields === 'object'
    ? rawFields
    : {}) as Record<string, unknown>;

  return {
    incident_type: sanitizeField(obj.incident_type, confirmedAt),
    reported_location: sanitizeField(obj.reported_location, confirmedAt),
    reported_time: sanitizeField(obj.reported_time, confirmedAt),
    affected_people_count: sanitizeField(obj.affected_people_count, confirmedAt),
    hazards: sanitizeField(obj.hazards, confirmedAt),
    reported_injuries: sanitizeField(obj.reported_injuries, confirmedAt),
  };
}

function sanitizeChecklist(raw: unknown): StoredChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).text === 'string' &&
        String((item as Record<string, unknown>).text).trim().length > 0
    )
    .slice(0, 30)
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `chk_${idx}_${crypto.randomBytes(2).toString('hex')}`,
      priority_group:
        item.priority_group === 'RESPONDER_PREP'
          ? 'RESPONDER_PREP'
          : 'SCENE_SAFETY',
      text: String(item.text).trim().slice(0, 500),
      completed: Boolean(item.completed),
      source:
        item.source === 'AI_SUGGESTED' || item.source === 'OPERATOR'
          ? item.source
          : 'BASELINE',
    }));
}

// POST /api/incidents/transcribe — transcribe recorded audio via Gemini with language detection & English translation
incidentsRouter.post(
  '/transcribe',
  requireReporterSession,
  aiRateLimiter,
  handleAudioUpload,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Audio recording is required.' });
        return;
      }

      const preferredLanguage =
        typeof req.body?.language === 'string'
          ? req.body.language.trim().slice(0, 60)
          : undefined;

      const result = await transcribeAudioWithGemini(
        req.file.buffer,
        req.file.mimetype,
        preferredLanguage
      );

      res.json({
        ...result,
        transcript: result.original_transcript,
      });
    } catch (error) {
      const rawMessage =
        error instanceof Error
          ? error.message
          : 'Unable to transcribe audio recording.';
      const isBusy =
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('"code":503') ||
        rawMessage.includes('high demand');
      console.error('[incidents/transcribe] Error:', rawMessage);
      res.status(isBusy || rawMessage.includes('GEMINI_API_KEY') ? 503 : 500).json({
        error: isBusy
          ? 'Audio transcription is temporarily busy. Your recording is preserved—please try again or type your notes.'
          : sanitizePublicErrorMessage(error, 'Unable to transcribe audio recording.'),
      });
    }
  }
);

// POST /api/incidents/translate — translate an edited regional transcript into English without losing the original
incidentsRouter.post(
  '/translate',
  requireReporterSession,
  aiRateLimiter,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const text =
        typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const sourceLanguage =
        typeof req.body?.sourceLanguage === 'string'
          ? req.body.sourceLanguage.trim().slice(0, 60)
          : undefined;

      if (!text) {
        res.status(400).json({ error: 'Provide transcript text to translate.' });
        return;
      }
      if (text.length > 12000) {
        res
          .status(400)
          .json({ error: 'Transcript exceeds the 12,000 character limit.' });
        return;
      }

      const result = await translateTranscriptToEnglish(text, sourceLanguage);
      res.json(result);
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : 'Translation failed.';
      const isBusy =
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('"code":503') ||
        rawMessage.includes('high demand');
      console.error('[incidents/translate] Error:', rawMessage);
      res.status(isBusy || rawMessage.includes('GEMINI_API_KEY') ? 503 : 500).json({
        error: isBusy
          ? 'Translation service is temporarily busy. Your original transcript is preserved.'
          : sanitizePublicErrorMessage(error, 'Unable to translate transcript.'),
      });
    }
  }
);

// POST /api/incidents/analyze — Step 2 AI-only extraction (NEVER persists unconfirmed report)
incidentsRouter.post(
  '/analyze',
  requireReporterSession,
  aiRateLimiter,
  handleIntakeUpload,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const rawText =
        typeof req.body?.rawText === 'string' ? req.body.rawText : '';
      const locationInput =
        typeof req.body?.locationInput === 'string'
          ? req.body.locationInput.trim().slice(0, 500)
          : '';
      const coords = parseCoordinatePair(
        req.body?.locationLat ?? req.body?.location_lat,
        req.body?.locationLng ?? req.body?.location_lng
      );
      if (coords.error) {
        res.status(400).json({ error: coords.error });
        return;
      }
      const additionalDetails =
        typeof req.body?.additionalDetails === 'string'
          ? req.body.additionalDetails.trim().slice(0, 5000)
          : '';
      const voiceLanguage =
        typeof req.body?.voiceLanguage === 'string'
          ? req.body.voiceLanguage.trim().slice(0, 40)
          : null;
      const detectedLanguage =
        typeof req.body?.detectedLanguage === 'string'
          ? req.body.detectedLanguage.trim().slice(0, 60)
          : null;
      const originalTranscript =
        typeof req.body?.originalTranscript === 'string'
          ? req.body.originalTranscript.trim().slice(0, 12000)
          : null;
      const translatedTranscript =
        typeof req.body?.translatedTranscript === 'string'
          ? req.body.translatedTranscript.trim().slice(0, 12000)
          : null;
      const requestedCategory = req.body?.category as string | undefined;

      const files = (req as Request & { intakeFiles?: UploadedIntakeFiles })
        .intakeFiles;
      const imageFile = files?.image;
      const audioFile = files?.audio;

      const hasText = rawText.trim().length > 0;
      const hasOriginalTranscript = Boolean(originalTranscript);
      const hasTranslatedTranscript = Boolean(translatedTranscript);
      const hasImage = Boolean(imageFile);
      const hasAudio = Boolean(audioFile);
      const hasCoordinates = coords.lat !== null && coords.lng !== null;

      if (
        !hasText &&
        !hasOriginalTranscript &&
        !hasTranslatedTranscript &&
        !hasImage &&
        !hasAudio &&
        !locationInput &&
        !hasCoordinates
      ) {
        res.status(400).json({
          error:
            'Provide a description, voice recording, location, or photo (JPEG, PNG, WEBP) to analyse.',
        });
        return;
      }

      if (rawText.length > 20000) {
        res.status(400).json({
          error: 'Intake text exceeds the 20,000 character limit.',
        });
        return;
      }

      const selectedCategoryText =
        requestedCategory && requestedCategory.trim()
          ? `User selected category: ${normalizeCategory(requestedCategory)}`
          : '';

      const locationLine = locationInput
        ? hasCoordinates
          ? `Reporter location input: ${locationInput} (GPS: ${coords.lat}, ${coords.lng})`
          : `Reporter location input: ${locationInput}`
        : hasCoordinates
          ? `Reporter GPS coordinates: ${coords.lat}, ${coords.lng}`
          : '';

      const transcriptSection = [
        originalTranscript
          ? `Voice transcript (${detectedLanguage || voiceLanguage || 'original language'}): ${originalTranscript}`
          : '',
        translatedTranscript
          ? `English translation of voice transcript: ${translatedTranscript}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const combinedPromptText = [
        selectedCategoryText,
        rawText.trim(),
        transcriptSection,
        locationLine,
        additionalDetails ? `Additional details: ${additionalDetails}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const { model, extraction } = await analyzeIncidentWithGemini({
        rawText: combinedPromptText,
        imageBuffer: imageFile?.buffer,
        imageMimeType: imageFile?.mimetype,
        audioBuffer: audioFile?.buffer,
        audioMimeType: audioFile?.mimetype,
      });

      const extractedAt = new Date().toISOString();
      const imageDataUrl =
        imageFile && imageFile.size <= 1_500_000
          ? `data:${imageFile.mimetype};base64,${imageFile.buffer.toString('base64')}`
          : null;

      res.json({
        extracted_at: extractedAt,
        model,
        extraction,
        image_name: imageFile?.originalname ?? null,
        image_mime_type: imageFile?.mimetype ?? null,
        image_data_url: imageDataUrl,
        audio_attached: hasAudio,
        voice_language: voiceLanguage,
        detected_language: detectedLanguage,
        original_transcript: originalTranscript,
        translated_transcript: translatedTranscript,
      });
    } catch (error) {
      const rawMessage =
        error instanceof Error
          ? error.message
          : 'Unexpected error analysing incident intake.';

      const isConfigError = rawMessage.includes('GEMINI_API_KEY');
      const isTransientBusy =
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('"code":503') ||
        rawMessage.includes('high demand');
      console.error('[incidents/analyze] Error:', rawMessage);

      res.status(isConfigError || isTransientBusy ? 503 : 500).json({
        error: isTransientBusy
          ? 'AI extraction service is temporarily busy. Please retry in a few seconds, or review and confirm details manually.'
          : sanitizePublicErrorMessage(error, 'Unable to analyse emergency intake.'),
      });
    }
  }
);

// POST /api/incidents/submit — Step 4 Persist ONLY after explicit user confirmation
async function handleConfirmAndSubmit(
  req: ReporterRequest,
  res: Response
): Promise<void> {
  try {
    const reporterToken = req.reporterToken!;

    if (req.body?.user_confirmed !== true) {
      res.status(400).json({
        error:
          'You must review and confirm that this report accurately represents what you observed before submitting.',
      });
      return;
    }

    const clientSubmissionId =
      typeof req.body?.client_submission_id === 'string' &&
      /^[A-Za-z0-9_-]{8,80}$/.test(req.body.client_submission_id.trim())
        ? req.body.client_submission_id.trim()
        : null;

    const coords = parseCoordinatePair(
      req.body?.location_lat ?? req.body?.locationLat,
      req.body?.location_lng ?? req.body?.locationLng
    );
    if (coords.error) {
      res.status(400).json({ error: coords.error });
      return;
    }

    const summary =
      typeof req.body?.summary === 'string'
        ? req.body.summary.trim().slice(0, 4000)
        : '';
    const rawText =
      typeof req.body?.raw_text === 'string'
        ? req.body.raw_text.slice(0, 20000)
        : '';
    const locationInput =
      typeof req.body?.user_location_input === 'string'
        ? req.body.user_location_input.trim().slice(0, 500)
        : '';
    const additionalDetails =
      typeof req.body?.additional_details === 'string'
        ? req.body.additional_details.trim().slice(0, 5000)
        : '';

    const confirmedAt = parseIsoTimestamp(req.body?.confirmed_at) ?? new Date().toISOString();
    const analyzedAt = parseIsoTimestamp(req.body?.analyzed_at);
    const draftCreatedAt =
      parseIsoTimestamp(req.body?.draft_created_at) ?? analyzedAt ?? confirmedAt;
    const fields = sanitizeFieldsMap(req.body?.fields, confirmedAt);

    const hasMeaningfulContent =
      Boolean(summary) ||
      Boolean(rawText.trim()) ||
      Boolean(locationInput) ||
      coords.lat !== null ||
      Object.values(fields).some((f) => Boolean(f.value));

    if (!hasMeaningfulContent) {
      res.status(400).json({
        error:
          'Cannot submit an empty report. Provide an emergency summary, description, or location.',
      });
      return;
    }

    const category = normalizeCategory(req.body?.category);
    const requestedSeverity = req.body?.severity as IncidentSeverity | undefined;
    const severity: IncidentSeverity =
      requestedSeverity && VALID_SEVERITIES.has(requestedSeverity)
        ? requestedSeverity
        : 'MODERATE';

    const imageDataUrl =
      typeof req.body?.image_data_url === 'string' &&
      SAFE_IMAGE_DATA_URL_REGEX.test(req.body.image_data_url) &&
      req.body.image_data_url.length <= 2_200_000
        ? req.body.image_data_url
        : null;

    const incident = await createConfirmedIncident({
      id: generateIncidentCode(),
      reporter_token: reporterToken,
      client_submission_id: clientSubmissionId,
      draft_created_at: draftCreatedAt,
      analyzed_at: analyzedAt,
      confirmed_at: confirmedAt,
      user_confirmed: true,
      status: 'Submitted',
      category: VALID_CATEGORIES.has(category) ? category : 'Other',
      severity,
      summary:
        summary || fields.incident_type.value || 'User-confirmed emergency report',
      ai_summary_draft:
        typeof req.body?.ai_summary_draft === 'string'
          ? req.body.ai_summary_draft.trim().slice(0, 4000)
          : null,
      user_location_input: locationInput,
      location_lat: coords.lat,
      location_lng: coords.lng,
      additional_details: additionalDetails,
      raw_text: rawText,
      image_name:
        typeof req.body?.image_name === 'string'
          ? req.body.image_name.slice(0, 200)
          : null,
      image_mime_type:
        typeof req.body?.image_mime_type === 'string'
          ? req.body.image_mime_type.slice(0, 60)
          : null,
      image_data_url: imageDataUrl,
      audio_attached: Boolean(req.body?.audio_attached),
      voice_language:
        typeof req.body?.voice_language === 'string'
          ? req.body.voice_language.slice(0, 40)
          : null,
      detected_language:
        typeof req.body?.detected_language === 'string'
          ? req.body.detected_language.slice(0, 60)
          : null,
      original_transcript:
        typeof req.body?.original_transcript === 'string'
          ? req.body.original_transcript.slice(0, 12000)
          : null,
      translated_transcript:
        typeof req.body?.translated_transcript === 'string'
          ? req.body.translated_transcript.slice(0, 12000)
          : null,
      ai_model:
        typeof req.body?.ai_model === 'string'
          ? req.body.ai_model.slice(0, 80)
          : null,
      fields,
      checklist: sanitizeChecklist(req.body?.checklist),
      operator_notes:
        typeof req.body?.operator_notes === 'string'
          ? req.body.operator_notes.slice(0, 5000)
          : additionalDetails,
    });

    res.status(201).json({ incident });
  } catch (error) {
    console.error('[POST /api/incidents/submit] Error:', error);
    res.status(500).json({ error: 'Unable to save confirmed incident report.' });
  }
}

incidentsRouter.post(
  '/submit',
  requireReporterSession,
  writeRateLimiter,
  handleConfirmAndSubmit
);
incidentsRouter.post(
  '/',
  requireReporterSession,
  writeRateLimiter,
  handleConfirmAndSubmit
);

// GET /api/incidents — list ONLY the caller's own submitted/closed reports ("My Reports")
incidentsRouter.get(
  '/',
  requireReporterSession,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const reporterToken = req.reporterToken!;

      const search =
        typeof req.query.search === 'string' ? req.query.search : undefined;
      const category =
        typeof req.query.category === 'string' ? req.query.category : undefined;
      const severity =
        typeof req.query.severity === 'string' ? req.query.severity : undefined;
      const reportStatus =
        req.query.status === 'Submitted' || req.query.status === 'Closed'
          ? req.query.status
          : 'ALL';
      const verificationStatus =
        req.query.verificationStatus === 'CONFIRMED' ||
        req.query.verificationStatus === 'NEEDS_REVIEW'
          ? req.query.verificationStatus
          : 'ALL';

      const allMine = await listIncidents({ reporterToken });
      const filtered = allMine.filter((inc) =>
        matchesFilter(inc, {
          reporterToken,
          search,
          category,
          severity,
          reportStatus,
          verificationStatus,
        })
      );

      res.json({
        incidents: filtered,
        stats: computeDashboardStats(allMine),
        database: getDatabaseStatus(),
      });
    } catch (error) {
      console.error('[GET /api/incidents] Error:', error);
      res.status(500).json({ error: 'Unable to fetch your reports.' });
    }
  }
);

// GET /api/incidents/:id — fetch single report + timeline (strictly scoped to owner)
incidentsRouter.get(
  '/:id',
  requireReporterSession,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const reporterToken = req.reporterToken!;

      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      const result = await getIncidentByIdScoped(id, reporterToken);
      if (result.outcome === 'not_found') {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      if (result.outcome === 'forbidden') {
        res
          .status(403)
          .json({ error: 'Access denied: you do not own this report.' });
        return;
      }

      res.json({ incident: result.data });
    } catch (error) {
      console.error('[GET /api/incidents/:id] Error:', error);
      res.status(500).json({ error: 'Unable to fetch incident.' });
    }
  }
);

// POST /api/incidents/:id/close — Explicit workflow to mark an own Submitted report as Closed
incidentsRouter.post(
  '/:id/close',
  requireReporterSession,
  writeRateLimiter,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const reporterToken = req.reporterToken!;

      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      if (req.body?.confirm_close !== true) {
        res.status(400).json({
          error:
            'Explicit confirmation (confirm_close: true) is required before marking a report closed.',
        });
        return;
      }

      const result = await closeIncidentByOwner(id, reporterToken);
      if (result.outcome === 'not_found') {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      if (result.outcome === 'forbidden') {
        res
          .status(403)
          .json({ error: 'Access denied: you do not own this report.' });
        return;
      }

      res.json({ incident: result.data });
    } catch (error) {
      console.error('[POST /api/incidents/:id/close] Error:', error);
      res.status(500).json({ error: 'Unable to close incident report.' });
    }
  }
);

// PATCH /api/incidents/:id — Allow ONLY checklist & access note updates; block arbitrary verification/status changes
incidentsRouter.patch(
  '/:id',
  requireReporterSession,
  writeRateLimiter,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const reporterToken = req.reporterToken!;

      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      const forbiddenKeys = [
        'status',
        'user_confirmed',
        'confirmed_at',
        'submitted_at',
        'closed_at',
        'timeline',
        'audit_history',
        'reporter_token',
        'client_submission_id',
        'fields',
        'category',
        'severity',
        'summary',
        'ai_summary_draft',
        'ai_model',
        'raw_text',
        'image_data_url',
        'user_location_input',
        'location_lat',
        'location_lng',
        'draft_created_at',
        'analyzed_at',
      ];
      for (const k of forbiddenKeys) {
        if (req.body && req.body[k] !== undefined) {
          res.status(400).json({
            error: `Cannot change "${k}" or verification status on a submitted report without an explicit workflow.`,
          });
          return;
        }
      }

      const patch: Parameters<typeof updateIncidentNotesOrChecklist>[2] = {};
      if (Array.isArray(req.body?.checklist)) {
        patch.checklist = sanitizeChecklist(req.body.checklist);
      }
      if (typeof req.body?.operator_notes === 'string') {
        patch.operator_notes = req.body.operator_notes.slice(0, 5000);
      }
      if (typeof req.body?.additional_details === 'string') {
        patch.additional_details = req.body.additional_details.slice(0, 5000);
      }

      const result = await updateIncidentNotesOrChecklist(
        id,
        reporterToken,
        patch
      );
      if (result.outcome === 'not_found') {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      if (result.outcome === 'forbidden') {
        res
          .status(403)
          .json({ error: 'Access denied: you do not own this report.' });
        return;
      }

      res.json({ incident: result.data });
    } catch (error) {
      console.error('[PATCH /api/incidents/:id] Error:', error);
      res.status(500).json({ error: 'Unable to update incident.' });
    }
  }
);

// DELETE /api/incidents/:id — remove own incident report
incidentsRouter.delete(
  '/:id',
  requireReporterSession,
  writeRateLimiter,
  async (req: ReporterRequest, res: Response): Promise<void> => {
    try {
      const reporterToken = req.reporterToken!;

      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ error: 'Invalid incident ID.' });
        return;
      }

      const result = await deleteIncident(id, reporterToken);
      if (result.outcome === 'not_found') {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      if (result.outcome === 'forbidden') {
        res
          .status(403)
          .json({ error: 'Access denied: you do not own this report.' });
        return;
      }

      res.json({ deleted: true, id });
    } catch (error) {
      console.error('[DELETE /api/incidents/:id] Error:', error);
      res.status(500).json({ error: 'Unable to delete incident.' });
    }
  }
);
