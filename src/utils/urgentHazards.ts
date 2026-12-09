import type { IncidentRecord } from '../types/incident';

export interface UrgentHazardAlert {
  id: string;
  category: string;
  guidance: string;
}

const HAZARD_RULES: Array<{
  id: string;
  category: string;
  pattern: RegExp;
  guidance: string;
}> = [
  {
    id: 'electrical',
    category: 'Electrical / Downed Power Lines',
    pattern:
      /\b(wire|wires|power\s*line|downed\s*line|utility\s*pole|electric|electrical|sparking|arcing|transformer|voltage|shock)\b/i,
    guidance:
      'Stay at least 35 feet (10 meters) back. Treat all hanging or downed wires as energized and keep everyone clear.',
  },
  {
    id: 'fuel_gas',
    category: 'Fuel Leak / Gas Odor',
    pattern:
      /\b(diesel|gas\s*(leak|smell|odor)|natural\s*gas|gasoline|petrol|fuel|propane|rotten\s*egg|fumes|chemical|vapor|smells?\s*like\s*(gas|diesel|fuel))\b/i,
    guidance:
      'Move upwind immediately. Do not light matches, smoke, start vehicles, or flip electrical switches nearby.',
  },
  {
    id: 'fire_smoke',
    category: 'Fire / Heavy Smoke',
    pattern:
      /\b(fire|flames?|burning|smoke|smoking|explosion|exploded|blaze)\b/i,
    guidance:
      'Evacuate to a safe distance outdoors. Stay low if there is smoke and never re-enter the structure.',
  },
  {
    id: 'flood_water',
    category: 'Rising Water / Flood Trap',
    pattern:
      /\b(flood|flooded|rising\s*water|waist[- ]deep|submerged|water\s*rising|stalled\s*in\s*water)\b/i,
    guidance:
      'Move to higher ground immediately if safe. Do not walk or drive through moving floodwater.',
  },
  {
    id: 'medical_urgent',
    category: 'Urgent Person Distress',
    pattern:
      /\b(unconscious|not\s*breathing|difficulty\s*breathing|trouble\s*catching\s*.*breath|chest\s*pain|severe\s*bleeding|bleeding\s*heavily|collapsed|trapped|dizzy|lightheaded)\b/i,
    guidance:
      'Call 112 or Ambulance 108 right away for emergency medical dispatch. Do not move an injured person unless they are in immediate danger.',
  },
  {
    id: 'child_protection',
    category: 'Child Safety / Child Labour Alert',
    pattern:
      /\b(child\s*labo[u]?r|underage\s*worker|child\s*abuse|minor\s*working|traffick|abandoned\s*child|missing\s*child|child\s*in\s*danger)\b/i,
    guidance:
      'Call Childline 1098 (24x7 toll-free) or Police 100 / 112 immediately to report child labour or a child in distress.',
  },
];

/**
 * Evaluates raw witness text and extracted incident fields immediately
 * without waiting for AI confirmation or user field confirmation.
 */
export function detectUrgentHazards(
  incident: IncidentRecord
): UrgentHazardAlert[] {
  const combinedSource = [
    incident.raw_text,
    incident.fields.incident_type.value,
    incident.fields.hazards.value,
    incident.fields.reported_injuries.value,
  ]
    .filter(Boolean)
    .join(' ');

  if (!combinedSource.trim()) {
    return [];
  }

  return HAZARD_RULES.filter((rule) => rule.pattern.test(combinedSource)).map(
    ({ id, category, guidance }) => ({
      id,
      category,
      guidance,
    })
  );
}
