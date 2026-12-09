import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import {
  enforceGeminiOutputGuardrails,
  scrubNonDiagnosticText,
} from '../server/services/gemini.js';
import {
  applyResponseCompression,
  sanitizeNoSqlObject,
} from '../server/middleware/security.js';
import {
  parseCoordinatePair,
  parseIsoTimestamp,
  sanitizeChecklist,
  sanitizeField,
} from '../server/utils/incidentValidation.js';
import { buildChecklist } from '../src/utils/checklist.js';
import {
  formatJsonReport,
  formatMarkdownReport,
  getIncidentOverallStatus,
} from '../src/utils/reportExport.js';
import { createBlankIncident } from '../src/utils/storage.js';
import { buildClientTimeline } from '../src/utils/timeline.js';
import { detectUrgentHazards } from '../src/utils/urgentHazards.js';

describe('Gemini Safety Guardrails, Validators & Utility Modules', () => {
  it('enforces Gemini output guardrails: no diagnosis, no hallucinated MISSING values, no self-verification', () => {
    const guarded = enforceGeminiOutputGuardrails({
      incident_summary:
        'Witness reports person having an asthma attack; advised to take aspirin.',
      suggested_category: 'Medical emergency',
      suggested_severity: 'HIGH',
      incident_type: {
        value: 'Heart attack emergency',
        status: 'USER_VERIFIED' as unknown as 'USER_REPORTED',
        evidence_quote: 'person having chest pain',
      },
      reported_location: {
        value: 'Should be wiped when MISSING',
        status: 'MISSING',
        evidence_quote: 'Should also be null',
      },
      reported_time: {
        value: 'around 5pm',
        status: 'UNCERTAIN',
        evidence_quote: 'around 5pm',
      },
      affected_people_count: undefined,
      hazards: {
        value: 'Fuel odor',
        status: 'USER_REPORTED',
        evidence_quote: 'smells like diesel',
      },
      reported_injuries: {
        value: 'Reported breathing difficulty after asthma attack',
        status: 'USER_REPORTED',
        evidence_quote: 'difficulty breathing',
      },
      suggested_actions: [
        {
          priority_group: 'RESPONDER_PREP',
          text: 'Confirm landmark at gate.',
        },
        {
          priority_group: 'SCENE_SAFETY',
          text: 'Move upwind; do not take ibuprofen before responders arrive.',
        },
      ],
    });

    assert.equal(
      guarded.incident_summary.toLowerCase().includes('asthma attack'),
      false
    );
    assert.equal(
      guarded.incident_summary.toLowerCase().includes('aspirin'),
      false
    );
    assert.equal(
      guarded.incident_type.status,
      'UNCERTAIN',
      'Invalid USER_VERIFIED status from Gemini must clamp to UNCERTAIN'
    );
    assert.equal(
      guarded.incident_type.value?.toLowerCase().includes('heart attack'),
      false
    );
    assert.equal(guarded.reported_location.value, null);
    assert.equal(guarded.reported_location.status, 'MISSING');
    assert.equal(guarded.reported_location.evidence_quote, null);
    assert.equal(guarded.affected_people_count.status, 'MISSING');
    assert.equal(guarded.suggested_actions[0].priority_group, 'SCENE_SAFETY');
    assert.equal(
      scrubNonDiagnosticText('Give an inhaler immediately').includes('inhaler'),
      false
    );
  });

  it('recursively strips NoSQL operators and prototype-pollution keys', () => {
    const raw = JSON.parse(
      '{"search":"road","nested":{"$ne":"","ok":true,"dot.key":1},"__proto__":{"polluted":true},"constructor":{"bad":1}}'
    ) as unknown;

    const clean = sanitizeNoSqlObject(raw) as Record<string, unknown>;
    assert.equal(clean.search, 'road');
    assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, 'constructor'), false);
    const nested = clean.nested as Record<string, unknown>;
    assert.equal(nested.ok, true);
    assert.equal('$ne' in nested, false);
    assert.equal('dot.key' in nested, false);
  });

  it('validates coordinates, ISO timestamps, submission fields, and checklists', () => {
    assert.deepEqual(parseCoordinatePair(null, ''), { lat: null, lng: null });
    assert.ok(parseCoordinatePair(30.7, '').error);
    assert.ok(parseCoordinatePair(95, 76).error);
    assert.deepEqual(parseCoordinatePair('30.7398123', '76.7827456'), {
      lat: 30.739812,
      lng: 76.782746,
    });

    assert.equal(parseIsoTimestamp('not-a-date'), null);
    assert.ok(parseIsoTimestamp('2026-12-09T12:00:00Z')?.endsWith('.000Z'));

    const clamped = sanitizeField(
      { value: 'Bridge damage', status: 'INDEPENDENTLY_VERIFIED' },
      '2026-12-09T12:00:00.000Z'
    );
    assert.equal(clamped.status, 'USER_VERIFIED');

    const chk = sanitizeChecklist([
      { priority_group: 'RESPONDER_PREP', text: 'Wait outside' },
      { priority_group: 'SCENE_SAFETY', text: 'Avoid downed wire' },
    ]);
    assert.equal(chk.length, 2);
  });

  it('detects immediate urgent hazards, builds ordered checklists, exports facts separately, and tracks 5-stage timeline', () => {
    const draft = createBlankIncident(
      'Downed power line sparking and strong gas smell; driver is unconscious',
      'Electrical emergency',
      'Sector 17'
    );
    const hazards = detectUrgentHazards(draft);
    assert.ok(hazards.length >= 3);
    assert.ok(hazards.some((h) => h.id === 'electrical'));
    assert.ok(hazards.some((h) => h.id === 'fuel_gas'));
    assert.ok(hazards.some((h) => h.id === 'medical_urgent'));

    const checklist = buildChecklist([
      { priority_group: 'RESPONDER_PREP', text: 'Note nearest gate' },
      { priority_group: 'SCENE_SAFETY', text: 'Clear 10m radius' },
    ]);
    assert.equal(checklist[0].priority_group, 'SCENE_SAFETY');

    const status = getIncidentOverallStatus(draft);
    assert.equal(status, 'NEEDS_VERIFICATION');

    const md = formatMarkdownReport(draft);
    assert.ok(md.includes('## 1. User-Confirmed Information'));
    assert.ok(md.includes('## 2. Reported Details (Unconfirmed)'));
    assert.ok(md.includes('## 3. Unknown Details'));

    const jsonParsed = JSON.parse(formatJsonReport(draft)) as {
      verification_state: string;
      confirmed_details: Record<string, unknown>;
      reported_unconfirmed: Record<string, unknown>;
      unknown_fields: string[];
    };
    assert.equal(jsonParsed.verification_state, 'NEEDS_VERIFICATION');
    assert.ok('reported_unconfirmed' in jsonParsed);
    assert.ok(Array.isArray(jsonParsed.unknown_fields));

    const timeline = buildClientTimeline({
      status: 'Closed',
      draft_created_at: '2026-12-09T10:00:00.000Z',
      analyzed_at: '2026-12-09T10:01:00.000Z',
      confirmed_at: '2026-12-09T10:02:00.000Z',
      submitted_at: '2026-12-09T10:03:00.000Z',
      closed_at: '2026-12-09T10:04:00.000Z',
    });
    assert.equal(timeline.length, 5);
    assert.equal(timeline[4].completed, true);
  });

  it('compresses JSON responses >= 1KB with gzip when Accept-Encoding allows gzip', () => {
    const req = {
      header: (h: string) =>
        h.toLowerCase() === 'accept-encoding' ? 'gzip, deflate' : undefined,
    } as unknown as Request;

    const headers: Record<string, string> = {};
    let sentPayload: unknown = null;
    const res = {
      headersSent: false,
      getHeader: (k: string) => headers[k.toLowerCase()],
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      },
      json: (b: unknown) => {
        sentPayload = b;
        return res;
      },
      send: (b: unknown) => {
        sentPayload = b;
        return res;
      },
    } as unknown as Response;

    applyResponseCompression(req, res, () => {});
    const largeObj = { data: 'emergency-payload-'.repeat(120) };
    res.json(largeObj);

    assert.equal(headers['content-encoding'], 'gzip');
    assert.ok(Buffer.isBuffer(sentPayload));
    const unzipped = JSON.parse(
      zlib.gunzipSync(sentPayload as Buffer).toString('utf8')
    ) as { data: string };
    assert.equal(unzipped.data, largeObj.data);
  });
});
