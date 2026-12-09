import type {
  AnalyzeApiResponse,
  ChecklistItem,
  DashboardStats,
  IncidentCategory,
  IncidentFieldKey,
  IncidentField,
  IncidentRecord,
  IncidentSeverity,
} from '../types/incident';
import { apiUrl } from './apiBase';
import { getReporterAuthHeaders } from './reporterAuth';

export interface ListIncidentsResponse {
  incidents: IncidentRecord[];
  stats: DashboardStats;
  database: {
    connected: boolean;
    mode: 'mongodb' | 'memory';
    error: string | null;
  };
}

export async function fetchIncidentsApi(params?: {
  search?: string;
  category?: string;
  severity?: string;
  verificationStatus?: 'ALL' | 'CONFIRMED' | 'NEEDS_REVIEW';
}): Promise<ListIncidentsResponse | null> {
  try {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.category && params.category !== 'ALL')
      query.set('category', params.category);
    if (params?.severity && params.severity !== 'ALL')
      query.set('severity', params.severity);
    if (params?.verificationStatus && params.verificationStatus !== 'ALL') {
      query.set('verificationStatus', params.verificationStatus);
    }

    const qs = query.toString();
    const res = await fetch(apiUrl(`/api/incidents${qs ? `?${qs}` : ''}`), {
      headers: getReporterAuthHeaders(),
    });
    if (!res.ok) return null;
    return (await res.json()) as ListIncidentsResponse;
  } catch {
    return null;
  }
}

export async function fetchIncidentByIdApi(
  id: string
): Promise<IncidentRecord | null> {
  try {
    const res = await fetch(apiUrl(`/api/incidents/${encodeURIComponent(id)}`), {
      headers: getReporterAuthHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { incident?: IncidentRecord };
    return data.incident ?? null;
  } catch {
    return null;
  }
}

function getAudioExtension(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

export interface TranscribeAudioResponse {
  model: string;
  detected_language: string;
  detected_language_code: string;
  original_transcript: string;
  english_translation: string | null;
  transcript: string;
}

export async function transcribeAudioApi(
  audioBlob: Blob,
  mimeType: string,
  language?: string
): Promise<TranscribeAudioResponse> {
  const ext = getAudioExtension(mimeType);
  const formData = new FormData();
  formData.append('audio', audioBlob, `voice-note.${ext}`);
  if (language) {
    formData.append('language', language);
  }

  const response = await fetch(apiUrl('/api/incidents/transcribe'), {
    method: 'POST',
    headers: getReporterAuthHeaders(),
    body: formData,
  });

  const payload = (await response.json()) as Partial<TranscribeAudioResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      payload.error || `Transcription failed with status ${response.status}`
    );
  }

  const original = payload.original_transcript ?? payload.transcript ?? '';
  return {
    model: payload.model ?? 'gemini',
    detected_language: payload.detected_language ?? 'Unknown',
    detected_language_code: payload.detected_language_code ?? 'unknown',
    original_transcript: original,
    english_translation: payload.english_translation ?? null,
    transcript: original,
  };
}

export async function translateTranscriptApi(
  text: string,
  sourceLanguage?: string
): Promise<{
  model: string;
  detected_language: string;
  detected_language_code: string;
  english_translation: string | null;
}> {
  const response = await fetch(apiUrl('/api/incidents/translate'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getReporterAuthHeaders(),
    },
    body: JSON.stringify({ text, sourceLanguage }),
  });

  const payload = (await response.json()) as {
    model?: string;
    detected_language?: string;
    detected_language_code?: string;
    english_translation?: string | null;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      payload.error || `Translation failed with status ${response.status}`
    );
  }

  return {
    model: payload.model ?? 'gemini',
    detected_language: payload.detected_language ?? 'Unknown',
    detected_language_code: payload.detected_language_code ?? 'unknown',
    english_translation: payload.english_translation ?? null,
  };
}

export async function analyzeIncidentApi(input: {
  rawText: string;
  category: IncidentCategory;
  locationInput: string;
  locationLat?: number | null;
  locationLng?: number | null;
  additionalDetails: string;
  imageFile?: File | null;
  imageDataUrl?: string | null;
  imageName?: string | null;
  audioBlob?: Blob | null;
  audioMimeType?: string | null;
  voiceLanguage?: string | null;
  detectedLanguage?: string | null;
  originalTranscript?: string | null;
  translatedTranscript?: string | null;
}): Promise<AnalyzeApiResponse> {
  const formData = new FormData();
  formData.append('rawText', input.rawText);
  formData.append('category', input.category);
  formData.append('locationInput', input.locationInput);
  if (
    typeof input.locationLat === 'number' &&
    Number.isFinite(input.locationLat) &&
    typeof input.locationLng === 'number' &&
    Number.isFinite(input.locationLng)
  ) {
    formData.append('locationLat', String(input.locationLat));
    formData.append('locationLng', String(input.locationLng));
  }
  formData.append('additionalDetails', input.additionalDetails);

  if (input.imageFile) {
    formData.append('image', input.imageFile, input.imageFile.name);
  } else if (input.imageDataUrl) {
    const blobRes = await fetch(input.imageDataUrl);
    const blob = await blobRes.blob();
    formData.append('image', blob, input.imageName || 'scene-photo.jpg');
  }

  if (input.audioBlob && input.audioBlob.size > 0) {
    const mime = input.audioMimeType || input.audioBlob.type || 'audio/webm';
    const ext = getAudioExtension(mime);
    formData.append('audio', input.audioBlob, `voice-note.${ext}`);
  }
  if (input.voiceLanguage) {
    formData.append('voiceLanguage', input.voiceLanguage);
  }
  if (input.detectedLanguage) {
    formData.append('detectedLanguage', input.detectedLanguage);
  }
  if (input.originalTranscript) {
    formData.append('originalTranscript', input.originalTranscript);
  }
  if (input.translatedTranscript) {
    formData.append('translatedTranscript', input.translatedTranscript);
  }

  const response = await fetch(apiUrl('/api/incidents/analyze'), {
    method: 'POST',
    headers: getReporterAuthHeaders(),
    body: formData,
  });

  const payload = (await response.json()) as
    | AnalyzeApiResponse
    | { error?: string };

  if (!response.ok || !('extraction' in payload)) {
    const errMsg =
      'error' in payload && payload.error
        ? payload.error
        : `Server returned status ${response.status}`;
    throw new Error(errMsg);
  }

  return payload;
}

export interface SubmitConfirmedReportPayload {
  user_confirmed: true;
  client_submission_id: string;
  draft_created_at: string | null;
  analyzed_at: string | null;
  confirmed_at: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string;
  ai_summary_draft: string | null;
  user_location_input: string;
  location_lat?: number | null;
  location_lng?: number | null;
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
  ai_model: string | null;
  fields: Record<IncidentFieldKey, IncidentField>;
  checklist: ChecklistItem[];
  operator_notes: string;
}

export async function submitConfirmedReportApi(
  payload: SubmitConfirmedReportPayload
): Promise<IncidentRecord> {
  const response = await fetch(apiUrl('/api/incidents/submit'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getReporterAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    incident?: IncidentRecord;
    error?: string;
  };

  if (!response.ok || !data.incident) {
    throw new Error(
      data.error || `Submission failed with status ${response.status}`
    );
  }

  return data.incident;
}

export async function patchIncidentApi(
  id: string,
  patch: Partial<
    Pick<
      IncidentRecord,
      'checklist' | 'operator_notes' | 'additional_details'
    >
  >
): Promise<IncidentRecord | null> {
  try {
    const res = await fetch(apiUrl(`/api/incidents/${encodeURIComponent(id)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getReporterAuthHeaders(),
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { incident?: IncidentRecord };
    return data.incident ?? null;
  } catch {
    return null;
  }
}

export async function closeIncidentApi(id: string): Promise<IncidentRecord> {
  const res = await fetch(
    apiUrl(`/api/incidents/${encodeURIComponent(id)}/close`),
    {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getReporterAuthHeaders(),
    },
    body: JSON.stringify({ confirm_close: true }),
  });
  const data = (await res.json()) as {
    incident?: IncidentRecord;
    error?: string;
  };
  if (!res.ok || !data.incident) {
    throw new Error(
      data.error || `Could not close report (status ${res.status})`
    );
  }
  return data.incident;
}

export async function deleteIncidentApi(id: string): Promise<boolean> {
  try {
    const res = await fetch(apiUrl(`/api/incidents/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: getReporterAuthHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}
