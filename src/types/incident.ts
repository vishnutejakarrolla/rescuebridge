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

export type IncidentSeverity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export type FieldStatus =
  | 'MISSING'
  | 'UNCERTAIN'
  | 'USER_REPORTED'
  | 'USER_VERIFIED'
  | 'INDEPENDENTLY_VERIFIED';

export type IncidentFieldKey =
  | 'incident_type'
  | 'reported_location'
  | 'reported_time'
  | 'affected_people_count'
  | 'hazards'
  | 'reported_injuries';

export interface IncidentField {
  value: string | null;
  status: FieldStatus;
  evidence_quote: string | null;
  verified_at?: string | null;
}

export type ChecklistPriorityGroup = 'SCENE_SAFETY' | 'RESPONDER_PREP';

export interface ChecklistItem {
  id: string;
  priority_group: ChecklistPriorityGroup;
  text: string;
  completed: boolean;
  source: 'BASELINE' | 'AI_SUGGESTED' | 'OPERATOR';
}

export type TimelineStageName =
  | 'Draft'
  | 'AI Analysed'
  | 'User Confirmed'
  | 'Submitted'
  | 'Closed';

export const TIMELINE_STAGES: TimelineStageName[] = [
  'Draft',
  'AI Analysed',
  'User Confirmed',
  'Submitted',
  'Closed',
];

export interface TimelineEntry {
  stage: TimelineStageName;
  description: string;
  completed: boolean;
  active: boolean;
  timestamp: string | null;
}

export interface AdminAuditEntry {
  id: string;
  admin_id: string;
  timestamp: string;
  previous_status: string;
  new_status: string;
  note: string | null;
}

export type AdminManagedStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Action Taken'
  | 'Closed';

export type ReportSubmissionStatus = TimelineStageName | AdminManagedStatus;

export type IncidentOverallStatus = 'NEEDS_VERIFICATION' | 'VERIFIED';

export interface IncidentRecord {
  id: string;
  created_at: string;
  updated_at: string;
  draft_created_at?: string | null;
  analyzed_at: string | null;
  confirmed_at: string | null;
  submitted_at?: string | null;
  closed_at?: string | null;
  user_confirmed: boolean;
  status: ReportSubmissionStatus;
  timeline?: TimelineEntry[];
  audit_history?: AdminAuditEntry[];
  evidence_restricted?: boolean;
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
  audio_attached?: boolean;
  voice_language?: string | null;
  detected_language?: string | null;
  original_transcript?: string | null;
  translated_transcript?: string | null;
  ai_model?: string | null;
  fields: Record<IncidentFieldKey, IncidentField>;
  checklist: ChecklistItem[];
  operator_notes: string;
}

export interface DashboardStats {
  total: number;
  submittedToday?: number;
  openSubmitted?: number;
  underReview?: number;
  actionTaken?: number;
  confirmed: number;
  needsReview: number;
  closed: number;
  byCategory: Record<IncidentCategory, number>;
  bySeverity: Record<IncidentSeverity, number>;
}

export interface GeminiAnalysisExtraction {
  incident_summary: string;
  suggested_category: IncidentCategory;
  suggested_severity: IncidentSeverity;
  incident_type: IncidentField;
  reported_location: IncidentField;
  reported_time: IncidentField;
  affected_people_count: IncidentField;
  hazards: IncidentField;
  reported_injuries: IncidentField;
  suggested_actions: Array<{
    priority_group: ChecklistPriorityGroup;
    text: string;
  }>;
}

export interface AnalyzeApiResponse {
  extracted_at: string;
  model: string;
  extraction: GeminiAnalysisExtraction;
  image_data_url?: string | null;
  image_name?: string | null;
  image_mime_type?: string | null;
  audio_attached?: boolean;
  voice_language?: string | null;
  detected_language?: string | null;
  original_transcript?: string | null;
  translated_transcript?: string | null;
}

export const FIELD_METADATA: Array<{
  key: IncidentFieldKey;
  label: string;
  placeholder: string;
  helpText: string;
}> = [
  {
    key: 'incident_type',
    label: 'Incident summary / type',
    placeholder: 'e.g., Vehicle collision near Sector 17 market',
    helpText: 'Short factual description of what happened.',
  },
  {
    key: 'reported_location',
    label: 'Reported location',
    placeholder: 'e.g., Sector 17, Main Market Road, Chandigarh',
    helpText: 'Street address, landmark, or pinned GPS coordinates.',
  },
  {
    key: 'affected_people_count',
    label: 'Number of people affected',
    placeholder: 'e.g., 2 people (leave blank if unknown)',
    helpText: 'Only state a count if directly observed.',
  },
  {
    key: 'reported_injuries',
    label: 'Reported injuries or damage',
    placeholder: 'e.g., 1 person sitting on curb feeling dizzy, pole damaged',
    helpText: 'Observed symptoms or property damage without medical diagnosis.',
  },
  {
    key: 'hazards',
    label: 'Important observations & hazards',
    placeholder: 'e.g., Low-hanging wires and diesel odor on roadway',
    helpText: 'Dangers or scene conditions responders need to know.',
  },
  {
    key: 'reported_time',
    label: 'Time observed',
    placeholder: 'e.g., Around 5:10 PM or 10 minutes ago',
    helpText: 'When the emergency occurred or was first seen.',
  },
];
