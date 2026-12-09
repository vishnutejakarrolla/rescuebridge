import mongoose, { Schema, type Document } from 'mongoose';

export type IncidentCategory =
  | 'Road accident'
  | 'Medical emergency'
  | 'Fire'
  | 'Natural disaster'
  | 'Gas or chemical emergency'
  | 'Electrical emergency'
  | 'Public safety'
  | 'Other';

export const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'Road accident',
  'Medical emergency',
  'Fire',
  'Natural disaster',
  'Gas or chemical emergency',
  'Electrical emergency',
  'Public safety',
  'Other',
];

const LEGACY_CATEGORY_MAP: Record<string, IncidentCategory> = {
  'Road Accident': 'Road accident',
  'Medical Distress': 'Medical emergency',
  'Fire and Smoke': 'Fire',
  'Flood/Water Rescue': 'Natural disaster',
  'Gas/Chemical Leak': 'Gas or chemical emergency',
  'Electrical Hazard': 'Electrical emergency',
};

export function normalizeCategory(raw: unknown): IncidentCategory {
  if (typeof raw !== 'string') return 'Other';
  const trimmed = raw.trim();
  if ((INCIDENT_CATEGORIES as string[]).includes(trimmed)) {
    return trimmed as IncidentCategory;
  }
  return LEGACY_CATEGORY_MAP[trimmed] ?? 'Other';
}

export type IncidentSeverity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export type FieldVerificationStatus =
  | 'MISSING'
  | 'UNCERTAIN'
  | 'USER_REPORTED'
  | 'USER_VERIFIED'
  | 'INDEPENDENTLY_VERIFIED';

export type TimelineStageName =
  | 'Draft'
  | 'AI Analysed'
  | 'User Confirmed'
  | 'Submitted'
  | 'Closed';

export type AdminManagedStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Action Taken'
  | 'Closed';

export interface AdminAuditEntry {
  id: string;
  admin_id: string;
  timestamp: string;
  previous_status: string;
  new_status: string;
  note: string | null;
}

export interface TimelineEntry {
  stage: TimelineStageName;
  description: string;
  completed: boolean;
  active: boolean;
  timestamp: string | null;
}

export function buildIncidentTimeline(input: {
  status: TimelineStageName | AdminManagedStatus;
  draft_created_at: string | null;
  analyzed_at: string | null;
  confirmed_at: string | null;
  submitted_at: string | null;
  closed_at: string | null;
}): TimelineEntry[] {
  const stageOrder: TimelineStageName[] = [
    'Draft',
    'AI Analysed',
    'User Confirmed',
    'Submitted',
    'Closed',
  ];
  const mappedStage: TimelineStageName =
    input.status === 'Under Review' || input.status === 'Action Taken'
      ? 'Submitted'
      : input.status;
  const currentIdx = Math.max(0, stageOrder.indexOf(mappedStage));

  const descriptions: Record<TimelineStageName, string> = {
    Draft: 'Report created by user, pending analysis and submission.',
    'AI Analysed': 'Gemini AI organised reported details and flagged gaps.',
    'User Confirmed':
      'Reporter reviewed, corrected, and confirmed the details.',
    Submitted: 'Confirmed report saved persistently in RescueBridge.',
    Closed: 'Report explicitly marked as closed by the reporter.',
  };

  const timestamps: Record<TimelineStageName, string | null> = {
    Draft: input.draft_created_at,
    'AI Analysed': input.analyzed_at,
    'User Confirmed': input.confirmed_at,
    Submitted: input.submitted_at,
    Closed: input.closed_at,
  };

  return stageOrder.map((stage, idx) => {
    const ts = timestamps[stage];
    const completed = idx <= currentIdx && Boolean(ts);
    const active = idx === currentIdx;
    return {
      stage,
      description: descriptions[stage],
      completed,
      active,
      timestamp: ts,
    };
  });
}

export interface StoredIncidentField {
  value: string | null;
  status: FieldVerificationStatus;
  evidence_quote: string | null;
  verified_at?: string | null;
}

export interface StoredChecklistItem {
  id: string;
  priority_group: 'SCENE_SAFETY' | 'RESPONDER_PREP';
  text: string;
  completed: boolean;
  source: 'BASELINE' | 'AI_SUGGESTED' | 'OPERATOR';
}

export interface IncidentFieldsMap {
  incident_type: StoredIncidentField;
  reported_location: StoredIncidentField;
  reported_time: StoredIncidentField;
  affected_people_count: StoredIncidentField;
  hazards: StoredIncidentField;
  reported_injuries: StoredIncidentField;
}

export interface IncidentDTO {
  id: string;
  created_at: string;
  updated_at: string;
  draft_created_at: string | null;
  analyzed_at: string | null;
  confirmed_at: string | null;
  submitted_at: string | null;
  closed_at: string | null;
  user_confirmed: boolean;
  status: AdminManagedStatus;
  timeline: TimelineEntry[];
  audit_history: AdminAuditEntry[];
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string | null;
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
  fields: IncidentFieldsMap;
  checklist: StoredChecklistItem[];
  operator_notes: string;
}

export interface StoredIncidentRecord extends IncidentDTO {
  reporter_token: string;
  client_submission_id?: string | null;
}

interface IncidentDocument extends Document {
  incidentCode: string;
  reporter_token: string;
  client_submission_id?: string | null;
  draft_created_at: string | null;
  analyzed_at: string | null;
  confirmed_at: string | null;
  submitted_at: string | null;
  closed_at: string | null;
  user_confirmed: boolean;
  status: AdminManagedStatus;
  timeline: TimelineEntry[];
  audit_history: AdminAuditEntry[];
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string | null;
  ai_summary_draft: string | null;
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
  ai_model: string | null;
  fields: IncidentFieldsMap;
  checklist: StoredChecklistItem[];
  operator_notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const AuditEntrySchema = new Schema<AdminAuditEntry>(
  {
    id: { type: String, required: true },
    admin_id: { type: String, required: true },
    timestamp: { type: String, required: true },
    previous_status: { type: String, required: true },
    new_status: { type: String, required: true },
    note: { type: String, default: null },
  },
  { _id: false }
);

const TimelineEntrySchema = new Schema<TimelineEntry>(
  {
    stage: {
      type: String,
      enum: ['Draft', 'AI Analysed', 'User Confirmed', 'Submitted', 'Closed'],
      required: true,
    },
    description: { type: String, required: true },
    completed: { type: Boolean, default: false },
    active: { type: Boolean, default: false },
    timestamp: { type: String, default: null },
  },
  { _id: false }
);

const FieldSchema = new Schema<StoredIncidentField>(
  {
    value: { type: String, default: null },
    status: {
      type: String,
      enum: [
        'MISSING',
        'UNCERTAIN',
        'USER_REPORTED',
        'USER_VERIFIED',
        'INDEPENDENTLY_VERIFIED',
      ],
      default: 'MISSING',
    },
    evidence_quote: { type: String, default: null },
    verified_at: { type: String, default: null },
  },
  { _id: false }
);

const ChecklistItemSchema = new Schema<StoredChecklistItem>(
  {
    id: { type: String, required: true },
    priority_group: {
      type: String,
      enum: ['SCENE_SAFETY', 'RESPONDER_PREP'],
      required: true,
    },
    text: { type: String, required: true },
    completed: { type: Boolean, default: false },
    source: {
      type: String,
      enum: ['BASELINE', 'AI_SUGGESTED', 'OPERATOR'],
      default: 'BASELINE',
    },
  },
  { _id: false }
);

const IncidentSchema = new Schema<IncidentDocument>(
  {
    incidentCode: { type: String, required: true, unique: true, index: true },
    reporter_token: { type: String, required: true, index: true },
    client_submission_id: {
      type: String,
      default: null,
      index: true,
    },
    draft_created_at: { type: String, default: null },
    analyzed_at: { type: String, default: null },
    confirmed_at: { type: String, default: null },
    submitted_at: { type: String, default: null },
    closed_at: { type: String, default: null },
    user_confirmed: { type: Boolean, required: true, default: false },
    status: {
      type: String,
      enum: ['Submitted', 'Under Review', 'Action Taken', 'Closed'],
      default: 'Submitted',
      index: true,
    },
    timeline: { type: [TimelineEntrySchema], default: [] },
    audit_history: { type: [AuditEntrySchema], default: [] },
    category: {
      type: String,
      enum: [
        ...INCIDENT_CATEGORIES,
        ...Object.keys(LEGACY_CATEGORY_MAP),
      ],
      default: 'Other',
      index: true,
    },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
      default: 'MODERATE',
      index: true,
    },
    summary: { type: String, default: null },
    ai_summary_draft: { type: String, default: null },
    user_location_input: { type: String, default: '' },
    location_lat: { type: Number, default: null },
    location_lng: { type: Number, default: null },
    additional_details: { type: String, default: '' },
    raw_text: { type: String, default: '' },
    image_name: { type: String, default: null },
    image_mime_type: { type: String, default: null },
    image_data_url: { type: String, default: null },
    audio_attached: { type: Boolean, default: false },
    voice_language: { type: String, default: null },
    detected_language: { type: String, default: null },
    original_transcript: { type: String, default: null },
    translated_transcript: { type: String, default: null },
    ai_model: { type: String, default: null },
    fields: {
      incident_type: { type: FieldSchema, required: true },
      reported_location: { type: FieldSchema, required: true },
      reported_time: { type: FieldSchema, required: true },
      affected_people_count: {
        type: FieldSchema,
        default: () => ({ value: null, status: 'MISSING', evidence_quote: null }),
      },
      hazards: { type: FieldSchema, required: true },
      reported_injuries: { type: FieldSchema, required: true },
    },
    checklist: { type: [ChecklistItemSchema], default: [] },
    operator_notes: { type: String, default: '' },
  },
  { timestamps: true }
);

IncidentSchema.index(
  { reporter_token: 1, client_submission_id: 1 },
  {
    unique: true,
    partialFilterExpression: { client_submission_id: { $type: 'string' } },
  }
);

IncidentSchema.index({ reporter_token: 1, user_confirmed: 1, createdAt: -1 });
IncidentSchema.index({ user_confirmed: 1, createdAt: -1 });
IncidentSchema.index({ user_confirmed: 1, category: 1, status: 1 });

IncidentSchema.index({
  raw_text: 'text',
  summary: 'text',
  user_location_input: 'text',
  'fields.incident_type.value': 'text',
  'fields.reported_location.value': 'text',
});

export const IncidentModel =
  (mongoose.models.Incident as mongoose.Model<IncidentDocument>) ||
  mongoose.model<IncidentDocument>('Incident', IncidentSchema);

export function toIncidentDTO(doc: IncidentDocument): IncidentDTO {
  const validAdminStatuses = new Set<AdminManagedStatus>([
    'Submitted',
    'Under Review',
    'Action Taken',
    'Closed',
  ]);
  const status: AdminManagedStatus = validAdminStatuses.has(doc.status)
    ? doc.status
    : 'Submitted';
  const createdIso = doc.createdAt.toISOString();
  const submittedAt = doc.submitted_at ?? createdIso;
  const draftCreatedAt = doc.draft_created_at ?? createdIso;
  const closedAt = status === 'Closed' ? (doc.closed_at ?? doc.updatedAt.toISOString()) : null;

  const timeline =
    Array.isArray(doc.timeline) && doc.timeline.length === 5
      ? doc.timeline
      : buildIncidentTimeline({
          status,
          draft_created_at: draftCreatedAt,
          analyzed_at: doc.analyzed_at,
          confirmed_at: doc.confirmed_at ?? submittedAt,
          submitted_at: submittedAt,
          closed_at: closedAt,
        });

  return {
    id: doc.incidentCode,
    created_at: createdIso,
    updated_at: doc.updatedAt.toISOString(),
    draft_created_at: draftCreatedAt,
    analyzed_at: doc.analyzed_at,
    confirmed_at: doc.confirmed_at ?? null,
    submitted_at: submittedAt,
    closed_at: closedAt,
    user_confirmed: Boolean(doc.user_confirmed),
    status,
    timeline,
    audit_history: Array.isArray(doc.audit_history) ? doc.audit_history : [],
    category: normalizeCategory(doc.category),
    severity: doc.severity,
    summary: doc.summary,
    ai_summary_draft: doc.ai_summary_draft ?? null,
    user_location_input: doc.user_location_input,
    location_lat:
      typeof doc.location_lat === 'number' ? doc.location_lat : null,
    location_lng:
      typeof doc.location_lng === 'number' ? doc.location_lng : null,
    additional_details: doc.additional_details ?? '',
    raw_text: doc.raw_text,
    image_name: doc.image_name,
    image_mime_type: doc.image_mime_type,
    image_data_url: doc.image_data_url,
    audio_attached: Boolean(doc.audio_attached),
    voice_language: doc.voice_language ?? null,
    detected_language: doc.detected_language ?? null,
    original_transcript: doc.original_transcript ?? null,
    translated_transcript: doc.translated_transcript ?? null,
    ai_model: doc.ai_model,
    fields: {
      incident_type: doc.fields.incident_type,
      reported_location: doc.fields.reported_location,
      reported_time: doc.fields.reported_time,
      affected_people_count: doc.fields.affected_people_count ?? {
        value: null,
        status: 'MISSING',
        evidence_quote: null,
      },
      hazards: doc.fields.hazards,
      reported_injuries: doc.fields.reported_injuries,
    },
    checklist: doc.checklist,
    operator_notes: doc.operator_notes,
  };
}
