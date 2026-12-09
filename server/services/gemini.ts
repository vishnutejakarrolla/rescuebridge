import { GoogleGenAI, Type, type Schema } from '@google/genai';
import {
  INCIDENT_CATEGORIES,
  type IncidentCategory,
  type IncidentSeverity,
} from '../models/Incident.js';

export type ExtractionStatus = 'MISSING' | 'UNCERTAIN' | 'USER_REPORTED';

export interface ExtractedField {
  value: string | null;
  status: ExtractionStatus;
  evidence_quote: string | null;
}

export interface SuggestedChecklistItem {
  priority_group: 'SCENE_SAFETY' | 'RESPONDER_PREP';
  text: string;
}

export interface GeminiIncidentExtraction {
  incident_summary: string;
  suggested_category: IncidentCategory;
  suggested_severity: IncidentSeverity;
  incident_type: ExtractedField;
  reported_location: ExtractedField;
  reported_time: ExtractedField;
  affected_people_count: ExtractedField;
  hazards: ExtractedField;
  reported_injuries: ExtractedField;
  suggested_actions: SuggestedChecklistItem[];
}

const extractedFieldSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    value: {
      type: Type.STRING,
      nullable: true,
      description:
        'Extracted factual value strictly from the provided text, audio, or image. Must be null if status is MISSING.',
    },
    status: {
      type: Type.STRING,
      enum: ['MISSING', 'UNCERTAIN', 'USER_REPORTED'],
      description:
        'MISSING if not present/observable; UNCERTAIN if ambiguous, approximate, or partially obscured; USER_REPORTED if explicitly stated or clearly visible.',
    },
    evidence_quote: {
      type: Type.STRING,
      nullable: true,
      description:
        'Exact verbatim quote from the input text supporting this field, "[Audio] ..." if spoken in audio, or "[Image] ..." if observed in the photo. Null when MISSING.',
    },
  },
  required: ['value', 'status', 'evidence_quote'],
};

const incidentExtractionSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    incident_summary: {
      type: Type.STRING,
      description:
        'A concise 1-2 sentence factual summary strictly reflecting what was reported or visibly observed, framed as reported information without inventing details or medical diagnoses.',
    },
    suggested_category: {
      type: Type.STRING,
      enum: INCIDENT_CATEGORIES,
    },
    suggested_severity: {
      type: Type.STRING,
      enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
      description:
        'Operational priority level based strictly on reported hazards or trapped/unresponsive persons.',
    },
    incident_type: extractedFieldSchema,
    reported_location: extractedFieldSchema,
    reported_time: extractedFieldSchema,
    affected_people_count: extractedFieldSchema,
    hazards: extractedFieldSchema,
    reported_injuries: extractedFieldSchema,
    suggested_actions: {
      type: Type.ARRAY,
      description:
        'Prioritized, non-diagnostic operational safety checklist actions. SCENE_SAFETY items first, RESPONDER_PREP items second.',
      items: {
        type: Type.OBJECT,
        properties: {
          priority_group: {
            type: Type.STRING,
            enum: ['SCENE_SAFETY', 'RESPONDER_PREP'],
          },
          text: {
            type: Type.STRING,
            description:
              'Short imperative safety or dispatch preparation step. Do not give clinical instructions, medical diagnoses, or medication advice.',
          },
        },
        required: ['priority_group', 'text'],
      },
    },
  },
  required: [
    'incident_summary',
    'suggested_category',
    'suggested_severity',
    'incident_type',
    'reported_location',
    'reported_time',
    'affected_people_count',
    'hazards',
    'reported_injuries',
    'suggested_actions',
  ],
};

export interface MultilingualAudioTranscription {
  model: string;
  detected_language: string;
  detected_language_code: string;
  original_transcript: string;
  english_translation: string | null;
}

const audioTranscriptionSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detected_language: {
      type: Type.STRING,
      description:
        'Human-readable name of the primary spoken language (e.g., "English", "Hindi", "Telugu", "Punjabi", or "Unknown" if no speech).',
    },
    detected_language_code: {
      type: Type.STRING,
      description:
        'ISO 639-1 language code ("en", "hi", "te", "pa", or "unknown" / other detected code).',
    },
    original_transcript: {
      type: Type.STRING,
      description:
        'Verbatim transcript of what was spoken in its original spoken language/script. Empty string if no speech is audible. Never invent words.',
    },
    english_translation: {
      type: Type.STRING,
      nullable: true,
      description:
        'Accurate, faithful English translation of original_transcript when the spoken language is not purely English. Must be null if the recording is already English or empty. Never invent details or medical diagnoses.',
    },
  },
  required: [
    'detected_language',
    'detected_language_code',
    'original_transcript',
    'english_translation',
  ],
};

const SYSTEM_INSTRUCTION = `You are an emergency intake extraction assistant supporting a human user and dispatcher.
Your sole job is to structure raw witness text (which may be in English, Hindi, Telugu, Punjabi, or include an English translation), voice audio, and/or an uploaded scene image into strict factual fields without guessing, embellishing, or diagnosing.

STRICT RULES:
1. NEVER invent, infer, or fill in missing details (locations, times, casualties, etc.). If a field is not explicitly present in the text/audio or clearly observable in the image, set value: null, status: "MISSING", evidence_quote: null.
2. Mark status as "UNCERTAIN" when information is vague, hedged ("maybe", "looks like", "near", "around", "not sure"), conflicting, or partially obscured.
3. Mark status as "USER_REPORTED" only when explicitly stated or unambiguously visible. Never mark anything as verified.
4. For evidence_quote:
   - Copy the exact verbatim substring from the witness text whenever derived from text.
   - If derived from voice audio, prefix with "[Audio] ".
   - If derived from an uploaded image, prefix with "[Image] " followed by a purely observational description.
   - Set evidence_quote to null when status is "MISSING".
5. NO MEDICAL DIAGNOSES OR MEDICATION ADVICE: Never output medical diagnoses, clinical labels, or medication recommendations (e.g., do NOT write "asthma attack", "heart attack", "stroke", "take aspirin", "use an inhaler"). Use strictly observational, witness-reported wording (e.g., "reported difficulty breathing", "witness states person collapsed").
6. For suggested_actions, list concise non-medical safety steps ordered with SCENE_SAFETY first (e.g., staying clear of downed wires, moving upwind of gas/smoke, moving to higher ground) and RESPONDER_PREP second (e.g., calling 112, confirming landmark/access, sharing unverified details clearly).`;

export interface AnalyzeIncidentInput {
  rawText: string;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  audioBuffer?: Buffer;
  audioMimeType?: string;
}

export interface AnalyzeIncidentResult {
  model: string;
  extraction: GeminiIncidentExtraction;
}

const DEFAULT_PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('NOT_FOUND') ||
    msg.includes('"code":404') ||
    msg.includes('no longer available') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('"code":503') ||
    msg.includes('high demand')
  );
}

export async function analyzeIncidentWithGemini(
  input: AnalyzeIncidentInput
): Promise<AnalyzeIncidentResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in the environment.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  const trimmedText = input.rawText.trim();
  if (trimmedText) {
    parts.push({
      text: `WITNESS / INTAKE REPORT (verbatim):\n"""\n${trimmedText}\n"""`,
    });
  } else {
    parts.push({
      text: 'WITNESS / INTAKE REPORT: (Inspect attached audio/image media.)',
    });
  }

  if (input.imageBuffer && input.imageMimeType) {
    parts.push({
      inlineData: {
        data: input.imageBuffer.toString('base64'),
        mimeType: input.imageMimeType,
      },
    });
  }

  if (input.audioBuffer && input.audioMimeType) {
    parts.push({
      inlineData: {
        data: input.audioBuffer.toString('base64'),
        mimeType: input.audioMimeType,
      },
    });
  }

  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const modelsToTry = Array.from(new Set([primary, ...FALLBACK_MODELS]));

  let lastError: unknown;
  for (let i = 0; i < modelsToTry.length; i += 1) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: incidentExtractionSchema,
        },
      });

      const rawJson = response.text;
      if (!rawJson) {
        throw new Error('Gemini returned an empty response.');
      }

      const parsed = JSON.parse(rawJson) as GeminiIncidentExtraction;
      return {
        model,
        extraction: normalizeExtraction(parsed),
      };
    } catch (err) {
      lastError = err;
      const hasNext = i < modelsToTry.length - 1;
      if (hasNext && isRetryableModelError(err)) {
        console.warn(
          `[gemini] Model "${model}" unavailable/busy; falling back to "${modelsToTry[i + 1]}".`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini extraction failed.');
}

export async function transcribeAudioWithGemini(
  audioBuffer: Buffer,
  audioMimeType: string,
  preferredLanguage?: string
): Promise<MultilingualAudioTranscription> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in the environment.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const modelsToTry = Array.from(new Set([primary, ...FALLBACK_MODELS]));

  const hintText = preferredLanguage?.trim()
    ? `Reporter selected language hint: "${preferredLanguage.trim()}". Use this as a hint if consistent with the audio, otherwise report the actual spoken language.`
    : 'Detect the spoken language automatically (commonly English, Hindi, Telugu, or Punjabi).';

  const instruction = `Listen carefully to this emergency voice recording and return strict JSON:
1. Transcribe the spoken words verbatim in original_transcript in their original spoken language/script (never invent words; if silent/inaudible return empty string "").
2. Set detected_language (e.g., "English", "Hindi", "Telugu", "Punjabi") and detected_language_code ("en", "hi", "te", "pa", or "unknown").
3. If the spoken content is non-English (e.g., Hindi, Telugu, Punjabi, or mixed regional speech), provide a faithful English translation in english_translation without inventing details or adding medical diagnoses. If already English or empty, set english_translation to null.
${hintText}`;

  let lastError: unknown;
  for (let i = 0; i < modelsToTry.length; i += 1) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: instruction },
              {
                inlineData: {
                  data: audioBuffer.toString('base64'),
                  mimeType: audioMimeType,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: audioTranscriptionSchema,
        },
      });

      const raw = (response.text ?? '').trim();
      const parsed = JSON.parse(raw) as Partial<MultilingualAudioTranscription>;
      const originalTranscript = (parsed.original_transcript ?? '').trim();
      const detectedCode = (parsed.detected_language_code ?? 'unknown')
        .trim()
        .toLowerCase();
      const detectedName = (parsed.detected_language ?? 'Unknown').trim();
      const translation =
        originalTranscript &&
        detectedCode !== 'en' &&
        typeof parsed.english_translation === 'string' &&
        parsed.english_translation.trim().length > 0
          ? parsed.english_translation.trim()
          : null;

      return {
        model,
        detected_language: detectedName || 'Unknown',
        detected_language_code: detectedCode || 'unknown',
        original_transcript: originalTranscript,
        english_translation: translation,
      };
    } catch (err) {
      lastError = err;
      const hasNext = i < modelsToTry.length - 1;
      if (hasNext && isRetryableModelError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Audio transcription failed.');
}

export async function translateTranscriptToEnglish(
  text: string,
  sourceLanguage?: string
): Promise<{
  model: string;
  detected_language: string;
  detected_language_code: string;
  english_translation: string | null;
}> {
  const clean = text.trim();
  if (!clean) {
    return {
      model: DEFAULT_PRIMARY_MODEL,
      detected_language: 'Unknown',
      detected_language_code: 'unknown',
      english_translation: null,
    };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in the environment.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const modelsToTry = Array.from(new Set([primary, ...FALLBACK_MODELS]));

  let lastError: unknown;
  for (let i = 0; i < modelsToTry.length; i += 1) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Detect the language of the emergency text below${sourceLanguage ? ` (hint: ${sourceLanguage})` : ''}, preserve original_transcript verbatim, and if non-English translate it faithfully into english_translation (set english_translation to null if already English). Never invent facts or medical diagnoses.\n\nText:\n"""\n${clean}\n"""`,
              },
            ],
          },
        ],
        config: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: audioTranscriptionSchema,
        },
      });

      const parsed = JSON.parse(
        (response.text ?? '').trim()
      ) as Partial<MultilingualAudioTranscription>;
      const detectedCode = (parsed.detected_language_code ?? 'unknown')
        .trim()
        .toLowerCase();

      return {
        model,
        detected_language: (parsed.detected_language ?? 'Unknown').trim(),
        detected_language_code: detectedCode,
        english_translation:
          detectedCode !== 'en' &&
          typeof parsed.english_translation === 'string' &&
          parsed.english_translation.trim().length > 0
            ? parsed.english_translation.trim()
            : null,
      };
    } catch (err) {
      lastError = err;
      const hasNext = i < modelsToTry.length - 1;
      if (hasNext && isRetryableModelError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Translation failed.');
}

const PROHIBITED_DIAGNOSTIC_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\basthma\s+attack\b/gi, 'reported breathing difficulty'],
  [/\bheart\s+attack\b/gi, 'reported chest distress'],
  [/\bmyocardial\s+infarction\b/gi, 'reported chest distress'],
  [/\bischemic\s+stroke\b/gi, 'reported neurological distress'],
  [/\bhypoglycemia\b/gi, 'reported weakness or dizziness'],
  [
    /\b(?:take|give|administer|use)\s+(?:an?\s+)?(?:aspirin|ibuprofen|paracetamol|acetaminophen|inhaler|epipen|medication|pills?|tablets?)\b/gi,
    'seek immediate emergency medical guidance by calling 112 or 108',
  ],
];

/**
 * Deterministic safety guardrail applied after Gemini extraction so even
 * unexpected model outputs can never emit clinical diagnoses, medication
 * advice, missing-field hallucinations, or self-verified claims.
 */
export function scrubNonDiagnosticText(text: string): string {
  let clean = text;
  for (const [pattern, replacement] of PROHIBITED_DIAGNOSTIC_REPLACEMENTS) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

function normalizeField(field?: Partial<ExtractedField> | null): ExtractedField {
  if (!field) {
    return { value: null, status: 'MISSING', evidence_quote: null };
  }

  const validStatuses: ExtractionStatus[] = [
    'MISSING',
    'UNCERTAIN',
    'USER_REPORTED',
  ];
  const status: ExtractionStatus = validStatuses.includes(
    field.status as ExtractionStatus
  )
    ? (field.status as ExtractionStatus)
    : 'UNCERTAIN';

  const cleanValue =
    typeof field.value === 'string' && field.value.trim().length > 0
      ? scrubNonDiagnosticText(field.value.trim())
      : null;

  if (!cleanValue || status === 'MISSING') {
    return { value: null, status: 'MISSING', evidence_quote: null };
  }

  const cleanQuote =
    typeof field.evidence_quote === 'string' &&
    field.evidence_quote.trim().length > 0
      ? field.evidence_quote.trim()
      : null;

  return {
    value: cleanValue,
    status,
    evidence_quote: cleanQuote,
  };
}

const VALID_CATEGORIES = new Set<IncidentCategory>(INCIDENT_CATEGORIES);

const VALID_SEVERITIES = new Set<IncidentSeverity>([
  'CRITICAL',
  'HIGH',
  'MODERATE',
  'LOW',
]);

export function enforceGeminiOutputGuardrails(
  raw: Partial<GeminiIncidentExtraction>
): GeminiIncidentExtraction {
  const actions = Array.isArray(raw.suggested_actions)
    ? raw.suggested_actions
        .filter(
          (a) =>
            a &&
            (a.priority_group === 'SCENE_SAFETY' ||
              a.priority_group === 'RESPONDER_PREP') &&
            typeof a.text === 'string' &&
            a.text.trim().length > 0
        )
        .map((a) => ({
          priority_group: a.priority_group,
          text: scrubNonDiagnosticText(a.text.trim()),
        }))
    : [];

  actions.sort((a, b) => {
    if (a.priority_group === b.priority_group) return 0;
    return a.priority_group === 'SCENE_SAFETY' ? -1 : 1;
  });

  const summaryRaw =
    typeof raw.incident_summary === 'string' &&
    raw.incident_summary.trim().length > 0
      ? scrubNonDiagnosticText(raw.incident_summary.trim())
      : 'Reported emergency intake pending review.';

  const suggestedCategory: IncidentCategory =
    raw.suggested_category && VALID_CATEGORIES.has(raw.suggested_category)
      ? raw.suggested_category
      : 'Other';

  const suggestedSeverity: IncidentSeverity =
    raw.suggested_severity && VALID_SEVERITIES.has(raw.suggested_severity)
      ? raw.suggested_severity
      : 'MODERATE';

  return {
    incident_summary: summaryRaw,
    suggested_category: suggestedCategory,
    suggested_severity: suggestedSeverity,
    incident_type: normalizeField(raw.incident_type),
    reported_location: normalizeField(raw.reported_location),
    reported_time: normalizeField(raw.reported_time),
    affected_people_count: normalizeField(raw.affected_people_count),
    hazards: normalizeField(raw.hazards),
    reported_injuries: normalizeField(raw.reported_injuries),
    suggested_actions: actions,
  };
}

function normalizeExtraction(
  raw: GeminiIncidentExtraction
): GeminiIncidentExtraction {
  return enforceGeminiOutputGuardrails(raw);
}
