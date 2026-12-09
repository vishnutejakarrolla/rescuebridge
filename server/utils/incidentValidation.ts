import crypto from 'node:crypto';
import type {
  FieldVerificationStatus,
  IncidentFieldsMap,
  StoredChecklistItem,
  StoredIncidentField,
} from '../models/Incident.js';

const VALID_SUBMISSION_FIELD_STATUSES = new Set<FieldVerificationStatus>([
  'MISSING',
  'UNCERTAIN',
  'USER_REPORTED',
  'USER_VERIFIED',
]);

export function generateIncidentCode(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RB-${y}${m}${d}-${suffix}`;
}

export function parseIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function parseCoordinatePair(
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
      error:
        'Both latitude and longitude are required when pinning coordinates.',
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

export function sanitizeField(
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

export function sanitizeFieldsMap(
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

export function sanitizeChecklist(raw: unknown): StoredChecklistItem[] {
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
