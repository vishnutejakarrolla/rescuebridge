import {
  TIMELINE_STAGES,
  type IncidentRecord,
  type TimelineEntry,
  type TimelineStageName,
} from '../types/incident';

const STAGE_DESCRIPTIONS: Record<TimelineStageName, string> = {
  Draft: 'Report created by user, pending analysis and submission.',
  'AI Analysed': 'Gemini AI organised reported details and flagged gaps.',
  'User Confirmed': 'Reporter reviewed, corrected, and confirmed the details.',
  Submitted: 'Confirmed report saved persistently in RescueBridge.',
  Closed: 'Report has been explicitly marked closed by the reporter.',
};

export function buildClientTimeline(input: {
  status: TimelineStageName;
  draft_created_at: string | null;
  analyzed_at: string | null;
  confirmed_at: string | null;
  submitted_at: string | null;
  closed_at: string | null;
}): TimelineEntry[] {
  const currentIdx = Math.max(0, TIMELINE_STAGES.indexOf(input.status));

  const timestamps: Record<TimelineStageName, string | null> = {
    Draft: input.draft_created_at,
    'AI Analysed': input.analyzed_at,
    'User Confirmed': input.confirmed_at,
    Submitted: input.submitted_at,
    Closed: input.closed_at,
  };

  return TIMELINE_STAGES.map((stage, idx) => {
    const ts = timestamps[stage];
    const completed = idx <= currentIdx && Boolean(ts);
    const active = idx === currentIdx;
    return {
      stage,
      description: STAGE_DESCRIPTIONS[stage],
      completed,
      active,
      timestamp: ts,
    };
  });
}

export function resolveIncidentTimeline(
  incident: IncidentRecord
): TimelineEntry[] {
  if (Array.isArray(incident.timeline) && incident.timeline.length === 5) {
    return incident.timeline;
  }
  const normalizedStage: TimelineStageName =
    incident.status === 'Under Review' || incident.status === 'Action Taken'
      ? 'Submitted'
      : incident.status || 'Submitted';

  return buildClientTimeline({
    status: normalizedStage,
    draft_created_at: incident.draft_created_at ?? incident.created_at,
    analyzed_at: incident.analyzed_at,
    confirmed_at: incident.confirmed_at,
    submitted_at:
      incident.submitted_at ??
      (incident.user_confirmed ? incident.created_at : null),
    closed_at: incident.closed_at ?? null,
  });
}
