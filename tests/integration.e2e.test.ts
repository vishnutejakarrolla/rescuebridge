import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.js';
import { deleteIncident } from '../server/services/incidentStore.js';

const USER_A = 'rb_e2e_user_a_1234567890abcdef';
const USER_B = 'rb_e2e_user_b_abcdef1234567890';

let server: http.Server;
let baseUrl = '';

before(async () => {
  process.env.ADMIN_ID = 'admin@rescuebridge.local';
  process.env.ADMIN_ACCESS_KEY = 'rb-e2e-admin-key-777';
  process.env.DISABLE_RATE_LIMIT = '1';
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (addr && typeof addr === 'object') {
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }
});

after(async () => {
  delete process.env.DISABLE_RATE_LIMIT;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('RescueBridge Full End-to-End Report Lifecycle & Admin Workflow', () => {
  it('supports mocked AI draft -> edit -> confirmation -> submit -> idempotency -> My Reports -> Admin status audit', async () => {
    // Mocked structured extraction mimicking Step 2 Gemini response
    const mockedGeminiDraft = {
      extracted_at: new Date().toISOString(),
      model: 'gemini-2.5-flash (mocked-e2e)',
      extraction: {
        incident_summary:
          'Reported car impact with utility pole near Sector 17 Plaza.',
        suggested_category: 'Electrical emergency',
        suggested_severity: 'HIGH',
        incident_type: {
          value: 'Vehicle collision with utility pole',
          status: 'USER_REPORTED',
          evidence_quote: 'car hit a utility pole',
        },
        reported_location: {
          value: 'Sector 17 Plaza',
          status: 'UNCERTAIN',
          evidence_quote: 'near Sector 17 Plaza',
        },
        reported_time: { value: null, status: 'MISSING', evidence_quote: null },
        affected_people_count: {
          value: null,
          status: 'MISSING',
          evidence_quote: null,
        },
        hazards: {
          value: 'Hanging power wires',
          status: 'USER_REPORTED',
          evidence_quote: 'wires hanging low',
        },
        reported_injuries: {
          value: 'Driver dizzy',
          status: 'USER_REPORTED',
          evidence_quote: 'driver looks dizzy',
        },
      },
    };

    // 1. User edits and confirms details, then submits with client_submission_id
    const subKey = `sub_e2e_${Date.now()}`;
    const submitPayload = {
      user_confirmed: true,
      client_submission_id: subKey,
      draft_created_at: new Date().toISOString(),
      analyzed_at: mockedGeminiDraft.extracted_at,
      confirmed_at: new Date().toISOString(),
      category: 'Electrical emergency',
      severity: 'HIGH',
      summary:
        'User-verified: Box truck struck pole outside Sector 17 Plaza entrance.',
      ai_summary_draft: mockedGeminiDraft.extraction.incident_summary,
      user_location_input: 'Sector 17 Plaza Main Entrance, Chandigarh',
      location_lat: 30.7398,
      location_lng: 76.7827,
      additional_details: 'Eastbound lane cordoned by bystanders.',
      raw_text:
        'A car hit a utility pole near Sector 17 Plaza, wires hanging low, driver looks dizzy.',
      audio_attached: false,
      ai_model: mockedGeminiDraft.model,
      fields: {
        ...mockedGeminiDraft.extraction,
        reported_location: {
          value: 'Sector 17 Plaza Main Entrance, Chandigarh',
          status: 'USER_VERIFIED',
          evidence_quote: 'near Sector 17 Plaza',
        },
        affected_people_count: {
          value: '1 driver',
          status: 'USER_VERIFIED',
          evidence_quote: null,
        },
      },
      checklist: [
        {
          id: 'chk_1',
          priority_group: 'SCENE_SAFETY',
          text: 'Keep 10m clear of downed wires.',
          completed: true,
          source: 'BASELINE',
        },
      ],
    };

    const resCreate = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': USER_A,
      },
      body: JSON.stringify(submitPayload),
    });
    assert.equal(resCreate.status, 201);
    const createdJson = (await resCreate.json()) as {
      incident: {
        id: string;
        status: string;
        user_confirmed: boolean;
        timeline: Array<{ stage: string; completed: boolean }>;
      };
    };
    const incidentId = createdJson.incident.id;
    assert.ok(incidentId.startsWith('RB-'));
    assert.equal(createdJson.incident.status, 'Submitted');
    assert.equal(createdJson.incident.user_confirmed, true);

    try {
      // 2. Duplicate submit with same client_submission_id returns identical record (idempotent)
      const resDup = await fetch(`${baseUrl}/api/incidents/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-RescueBridge-Reporter-Token': USER_A,
        },
        body: JSON.stringify(submitPayload),
      });
      assert.equal(resDup.status, 201);
      const dupJson = (await resDup.json()) as { incident: { id: string } };
      assert.equal(dupJson.incident.id, incidentId);

      // 3. Owner views report in My Reports list and detail route
      const myReportsRes = await fetch(`${baseUrl}/api/incidents`, {
        headers: { 'X-RescueBridge-Reporter-Token': USER_A },
      });
      assert.equal(myReportsRes.status, 200);
      const myReportsJson = (await myReportsRes.json()) as {
        incidents: Array<{ id: string }>;
        stats: { total: number };
      };
      assert.ok(myReportsJson.incidents.some((i) => i.id === incidentId));
      assert.ok(myReportsJson.stats.total >= 1);

      const detailRes = await fetch(`${baseUrl}/api/incidents/${incidentId}`, {
        headers: { 'X-RescueBridge-Reporter-Token': USER_A },
      });
      assert.equal(detailRes.status, 200);

      // 4. Unauthorized user B cannot see User A's report
      const otherList = await fetch(`${baseUrl}/api/incidents`, {
        headers: { 'X-RescueBridge-Reporter-Token': USER_B },
      });
      const otherListJson = (await otherList.json()) as {
        incidents: Array<{ id: string }>;
      };
      assert.ok(!otherListJson.incidents.some((i) => i.id === incidentId));

      const otherDetail = await fetch(`${baseUrl}/api/incidents/${incidentId}`, {
        headers: { 'X-RescueBridge-Reporter-Token': USER_B },
      });
      assert.equal(otherDetail.status, 403);

      // 5. Admin signs in, filters report, updates status & records audit trail
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId: 'admin@rescuebridge.local',
          accessKey: 'rb-e2e-admin-key-777',
        }),
      });
      assert.equal(loginRes.status, 200);
      const adminCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

      const statusRes = await fetch(
        `${baseUrl}/api/admin/reports/${incidentId}/status`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: adminCookie,
          },
          body: JSON.stringify({
            next_status: 'Under Review',
            note: 'E2E admin review logged.',
          }),
        }
      );
      assert.equal(statusRes.status, 200);
      const updatedJson = (await statusRes.json()) as {
        report: {
          status: string;
          audit_history: Array<{
            previous_status: string;
            new_status: string;
            admin_id: string;
          }>;
        };
      };
      assert.equal(updatedJson.report.status, 'Under Review');
      assert.equal(updatedJson.report.audit_history.length, 1);
      assert.equal(
        updatedJson.report.audit_history[0].admin_id,
        'admin@rescuebridge.local'
      );
    } finally {
      await deleteIncident(incidentId, USER_A);
    }
  });
});
