import {
  FIELD_METADATA,
  type FieldStatus,
  type IncidentFieldKey,
  type IncidentOverallStatus,
  type IncidentRecord,
} from '../types/incident';

export function isConfirmedStatus(status: FieldStatus): boolean {
  return status === 'USER_VERIFIED' || status === 'INDEPENDENTLY_VERIFIED';
}

export function getIncidentOverallStatus(
  incident: IncidentRecord
): IncidentOverallStatus {
  if (!incident.user_confirmed) return 'NEEDS_VERIFICATION';
  const allVerified = FIELD_METADATA.every(({ key }) => {
    const status = incident.fields[key]?.status ?? 'MISSING';
    return isConfirmedStatus(status) || status === 'MISSING';
  });
  return allVerified ? 'VERIFIED' : 'NEEDS_VERIFICATION';
}

export function getVerificationCounts(incident: IncidentRecord): {
  verified: number;
  userConfirmed: number;
  independentlyVerified: number;
  reported: number;
  uncertain: number;
  missing: number;
  total: number;
} {
  let userConfirmed = 0;
  let independentlyVerified = 0;
  let reported = 0;
  let uncertain = 0;
  let missing = 0;

  for (const { key } of FIELD_METADATA) {
    const status = incident.fields[key]?.status ?? 'MISSING';
    if (status === 'USER_VERIFIED') userConfirmed += 1;
    else if (status === 'INDEPENDENTLY_VERIFIED') independentlyVerified += 1;
    else if (status === 'USER_REPORTED') reported += 1;
    else if (status === 'UNCERTAIN') uncertain += 1;
    else missing += 1;
  }

  return {
    verified: userConfirmed + independentlyVerified,
    userConfirmed,
    independentlyVerified,
    reported,
    uncertain,
    missing,
    total: FIELD_METADATA.length,
  };
}

function partitionFields(incident: IncidentRecord): {
  verifiedFields: Array<{ key: IncidentFieldKey; label: string }>;
  unverifiedFields: Array<{ key: IncidentFieldKey; label: string }>;
  missingFields: Array<{ key: IncidentFieldKey; label: string }>;
} {
  const verifiedFields: Array<{ key: IncidentFieldKey; label: string }> = [];
  const unverifiedFields: Array<{ key: IncidentFieldKey; label: string }> = [];
  const missingFields: Array<{ key: IncidentFieldKey; label: string }> = [];

  for (const meta of FIELD_METADATA) {
    const status = incident.fields[meta.key]?.status ?? 'MISSING';
    if (isConfirmedStatus(status)) {
      verifiedFields.push(meta);
    } else if (status === 'MISSING') {
      missingFields.push(meta);
    } else {
      unverifiedFields.push(meta);
    }
  }

  return { verifiedFields, unverifiedFields, missingFields };
}

export function friendlyStatusLabel(status: FieldStatus): string {
  if (status === 'INDEPENDENTLY_VERIFIED') {
    return 'Independently verified';
  }
  if (status === 'USER_VERIFIED') return 'Confirmed by you';
  if (status === 'USER_REPORTED') return 'Explicitly provided';
  if (status === 'UNCERTAIN') return 'AI-inferred / uncertain';
  return 'Missing';
}

export function formatDispatchSummaryText(incident: IncidentRecord): string {
  const overall = getIncidentOverallStatus(incident);
  const { verifiedFields, unverifiedFields, missingFields } =
    partitionFields(incident);

  const lines: string[] = [
    `RESCUEBRIDGE INCIDENT REPORT (${incident.id})`,
    `Status: ${incident.status || 'Submitted'} | Confirmed by Reporter: ${incident.user_confirmed ? 'Yes' : 'No'}`,
    `Category: ${incident.category} | Priority: ${incident.severity}`,
    `Review State: ${overall === 'VERIFIED' ? 'User-confirmed' : 'Pending user review'}`,
    ...(typeof incident.location_lat === 'number' &&
    typeof incident.location_lng === 'number'
      ? [
          `Pinned GPS Coordinates: ${incident.location_lat.toFixed(5)}, ${incident.location_lng.toFixed(5)}`,
        ]
      : []),
    `------------------------------------------------------------`,
    ``,
    ...(incident.summary
      ? [`USER-REVIEWED SUMMARY:`, `  ${incident.summary}`, ``]
      : []),
    ...(incident.original_transcript
      ? [
          `ORIGINAL VOICE TRANSCRIPT (${incident.detected_language || incident.voice_language || 'spoken'}):`,
          `  ${incident.original_transcript}`,
          ...(incident.translated_transcript
            ? [`ENGLISH TRANSLATION:`, `  ${incident.translated_transcript}`]
            : []),
          ``,
        ]
      : []),
    `1. USER-CONFIRMED INFORMATION`,
  ];

  if (verifiedFields.length === 0) {
    lines.push(`  (None confirmed yet)`);
  } else {
    for (const { key, label } of verifiedFields) {
      const f = incident.fields[key];
      lines.push(
        `  - ${label} (${friendlyStatusLabel(f.status)}): ${f.value ?? 'N/A'}`
      );
    }
  }

  lines.push(``);
  lines.push(`2. REPORTED (NOT YET CONFIRMED)`);
  if (unverifiedFields.length === 0) {
    lines.push(`  (None)`);
  } else {
    for (const { key, label } of unverifiedFields) {
      const f = incident.fields[key];
      lines.push(
        `  - ${label} (${friendlyStatusLabel(f.status)}): ${f.value ?? 'N/A'}`
      );
      if (f.evidence_quote) {
        lines.push(`    You said: "${f.evidence_quote}"`);
      }
    }
  }

  lines.push(``);
  lines.push(`3. UNKNOWN DETAILS`);
  if (missingFields.length === 0) {
    lines.push(`  (None)`);
  } else {
    for (const { label } of missingFields) {
      lines.push(`  - ${label}: Unknown`);
    }
  }

  const sceneSafety = incident.checklist.filter(
    (c) => c.priority_group === 'SCENE_SAFETY'
  );
  const responderPrep = incident.checklist.filter(
    (c) => c.priority_group === 'RESPONDER_PREP'
  );

  lines.push(``);
  lines.push(`4. IMMEDIATE SAFETY STEPS`);
  lines.push(`  First — Keep everyone safe:`);
  for (const item of sceneSafety) {
    lines.push(`    [${item.completed ? 'x' : ' '}] ${item.text}`);
  }
  lines.push(`  Next — Help responders find you:`);
  for (const item of responderPrep) {
    lines.push(`    [${item.completed ? 'x' : ' '}] ${item.text}`);
  }

  if (incident.operator_notes.trim()) {
    lines.push(``);
    lines.push(`5. EXTRA DETAILS FOR RESPONDERS`);
    lines.push(`  ${incident.operator_notes.trim()}`);
  }

  return lines.join('\n');
}

export function formatMarkdownReport(incident: IncidentRecord): string {
  const { verifiedFields, unverifiedFields, missingFields } =
    partitionFields(incident);

  const md: string[] = [
    `# RescueBridge Incident Report`,
    ``,
    `- **Incident ID:** \`${incident.id}\``,
    `- **Status:** ${incident.status || 'Submitted'} (User Confirmed: ${incident.user_confirmed ? 'Yes' : 'No'})`,
    `- **Category:** ${incident.category}`,
    `- **Created At:** \`${incident.created_at}\``,
    `- **Last Updated:** \`${incident.updated_at}\``,
    ...(typeof incident.location_lat === 'number' &&
    typeof incident.location_lng === 'number'
      ? [
          `- **Pinned GPS Coordinates:** \`${incident.location_lat.toFixed(5)}, ${incident.location_lng.toFixed(5)}\``,
        ]
      : []),
    ``,
    `## 1. User-Confirmed Information`,
    ``,
  ];

  if (verifiedFields.length === 0) {
    md.push(`_No fields have been confirmed yet._`);
  } else {
    for (const { key, label } of verifiedFields) {
      const f = incident.fields[key];
      md.push(
        `- **${label}:** ${f.value ?? 'N/A'} (**${friendlyStatusLabel(f.status)}**)`
      );
      if (f.evidence_quote) {
        md.push(`  - Evidence Quote: "${f.evidence_quote}"`);
      }
      if (f.verified_at) {
        md.push(`  - Confirmed At: \`${f.verified_at}\``);
      }
    }
  }

  md.push(``);
  md.push(`## 2. Reported Details (Unconfirmed)`);
  md.push(``);

  if (unverifiedFields.length === 0) {
    md.push(`_No unconfirmed claims remaining._`);
  } else {
    for (const { key, label } of unverifiedFields) {
      const f = incident.fields[key];
      md.push(
        `- **${label}:** ${f.value ?? 'N/A'} (**${friendlyStatusLabel(f.status)}**)`
      );
      if (f.evidence_quote) {
        md.push(`  - Evidence Quote: "${f.evidence_quote}"`);
      }
    }
  }

  md.push(``);
  md.push(`## 3. Unknown Details`);
  md.push(``);
  if (missingFields.length === 0) {
    md.push(`_No unknown fields._`);
  } else {
    for (const { label } of missingFields) {
      md.push(`- **${label}:** Unknown`);
    }
  }

  md.push(``);
  md.push(`## 4. Immediate Safety Steps`);
  md.push(``);
  md.push(`### First — Keep everyone safe`);
  for (const item of incident.checklist.filter(
    (c) => c.priority_group === 'SCENE_SAFETY'
  )) {
    md.push(`- [${item.completed ? 'x' : ' '}] ${item.text}`);
  }

  md.push(``);
  md.push(`### Next — Help responders find you`);
  for (const item of incident.checklist.filter(
    (c) => c.priority_group === 'RESPONDER_PREP'
  )) {
    md.push(`- [${item.completed ? 'x' : ' '}] ${item.text}`);
  }

  if (incident.operator_notes.trim()) {
    md.push(``);
    md.push(`## 5. Extra Details for Responders`);
    md.push(``);
    md.push(incident.operator_notes.trim());
  }

  md.push(``);
  md.push(`## 6. Original Note`);
  md.push(``);
  md.push('```text');
  md.push(incident.raw_text.trim() || '(No text provided)');
  md.push('```');

  if (incident.image_name) {
    md.push(``);
    md.push(
      `- **Attached Photo:** \`${incident.image_name}\` (${incident.image_mime_type ?? 'unknown'})`
    );
  }

  return md.join('\n');
}

export function formatJsonReport(incident: IncidentRecord): string {
  const overall = getIncidentOverallStatus(incident);
  const { verifiedFields, unverifiedFields, missingFields } =
    partitionFields(incident);

  const payload = {
    schema_version: 'rescuebridge.incident.v1',
    incident_id: incident.id,
    verification_state: overall,
    timestamps: {
      created_at: incident.created_at,
      updated_at: incident.updated_at,
      analyzed_at: incident.analyzed_at,
    },
    confirmed_details: Object.fromEntries(
      verifiedFields.map(({ key }) => [
        key,
        {
          ...incident.fields[key],
          display_status: friendlyStatusLabel(incident.fields[key].status),
        },
      ])
    ),
    reported_unconfirmed: Object.fromEntries(
      unverifiedFields.map(({ key }) => [
        key,
        {
          ...incident.fields[key],
          display_status: friendlyStatusLabel(incident.fields[key].status),
        },
      ])
    ),
    unknown_fields: missingFields.map(({ key }) => key),
    action_checklist: incident.checklist,
    extra_notes: incident.operator_notes,
    raw_intake: {
      text: incident.raw_text,
      image_attached: Boolean(incident.image_name),
      image_name: incident.image_name,
      image_mime_type: incident.image_mime_type,
    },
  };

  return JSON.stringify(payload, null, 2);
}
