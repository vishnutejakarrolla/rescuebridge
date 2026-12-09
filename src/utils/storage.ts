import { buildChecklist } from './checklist';
import type {
  IncidentCategory,
  IncidentField,
  IncidentRecord,
} from '../types/incident';

const STORAGE_KEY = 'rescuebridge.submitted_reports.v1';

export function emptyField(): IncidentField {
  return {
    value: null,
    status: 'MISSING',
    evidence_quote: null,
  };
}

export function generateDraftCode(): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `Draft-${rand}`;
}

export function createBlankIncident(
  rawText = '',
  category: IncidentCategory = 'Other',
  locationInput = '',
  additionalDetails = ''
): IncidentRecord {
  const now = new Date().toISOString();
  return {
    id: generateDraftCode(),
    created_at: now,
    updated_at: now,
    draft_created_at: now,
    analyzed_at: null,
    confirmed_at: null,
    submitted_at: null,
    closed_at: null,
    user_confirmed: false,
    status: 'Draft',
    category,
    severity: 'MODERATE',
    summary: null,
    ai_summary_draft: null,
    user_location_input: locationInput,
    location_lat: null,
    location_lng: null,
    additional_details: additionalDetails,
    raw_text: rawText,
    image_name: null,
    image_mime_type: null,
    image_data_url: null,
    audio_attached: false,
    ai_model: null,
    fields: {
      incident_type: emptyField(),
      reported_location: locationInput.trim()
        ? {
            value: locationInput.trim(),
            status: 'USER_REPORTED',
            evidence_quote: locationInput.trim(),
          }
        : emptyField(),
      reported_time: emptyField(),
      affected_people_count: emptyField(),
      hazards: emptyField(),
      reported_injuries: emptyField(),
    },
    checklist: buildChecklist(),
    operator_notes: additionalDetails,
  };
}

export function loadIncidents(): IncidentRecord[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as IncidentRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((inc) => inc && inc.user_confirmed === true);
  } catch {
    return [];
  }
}

export function saveIncidents(incidents: IncidentRecord[]): void {
  try {
    if (typeof window === 'undefined') return;
    const confirmedOnly = incidents.filter((inc) => inc.user_confirmed === true);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(confirmedOnly));
  } catch {
    try {
      const stripped = incidents
        .filter((inc) => inc.user_confirmed === true)
        .map((inc) => ({
          ...inc,
          image_data_url: null,
        }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}

export const EXAMPLE_REPORT: {
  category: IncidentCategory;
  location: string;
  text: string;
  additionalDetails: string;
} = {
  category: 'Electrical emergency',
  location: 'Sector 17, Main Market Road, Chandigarh',
  text: 'A delivery box truck hit a utility pole near Sector 17 about 10 minutes ago. Power lines are hanging low over the lane and there is a diesel smell. 1 driver is sitting on the curb holding his shoulder and looks dizzy.',
  additionalDetails: 'Traffic is backed up near the eastbound intersection.',
};
