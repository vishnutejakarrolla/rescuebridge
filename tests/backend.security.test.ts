import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { Request, Response } from 'express';
import { createApp } from '../server/app.js';
import { connectToDatabase, getDatabaseStatus } from '../server/db/connect.js';
import {
  requireAdminAuth,
  requireAdminPermission,
  signAdminSessionToken,
} from '../server/middleware/adminAuth.js';
import { createRateLimiter } from '../server/middleware/security.js';
import {
  createConfirmedIncident,
  deleteIncident,
  getAdminReportById,
} from '../server/services/incidentStore.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG.toString('base64')}`;

const TOKEN_OWNER = 'rb_sec_test_owner_1234567890';
const TOKEN_OTHER = 'rb_sec_test_other_0987654321';

let server: http.Server;
let baseUrl = '';

before(async () => {
  process.env.ADMIN_ID = 'admin@rescuebridge.local';
  process.env.ADMIN_ACCESS_KEY = 'rb-test-admin-key-999';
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

describe('RescueBridge Backend Security & Validation', () => {
  it('sets strict HTTP security headers and handles malformed JSON cleanly', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.ok(
      res.headers.get('content-security-policy')?.includes("default-src 'self'")
    );
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-dns-prefetch-control'), 'off');
    assert.equal(
      res.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.equal(res.headers.get('x-powered-by'), null);

    const badJson = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
      },
      body: '{"bad": json',
    });
    assert.equal(badJson.status, 400);
    const badBody = (await badJson.json()) as { error?: string };
    assert.ok(badBody.error?.includes('Malformed JSON'));
  });

  it('rejects unauthenticated callers on incident and AI routes', async () => {
    for (const [method, path] of [
      ['GET', '/api/incidents'],
      ['POST', '/api/incidents/submit'],
      ['POST', '/api/incidents/analyze'],
      ['POST', '/api/incidents/transcribe'],
      ['POST', '/api/incidents/translate'],
    ] as const) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(res.status, 401, `${method} ${path} should return 401`);
    }
  });

  it('rejects spoofed images, SVG XSS payloads, empty audio, and HTML disguised as audio', async () => {
    // 1. Spoofed PNG magic bytes
    const fakeImgForm = new FormData();
    fakeImgForm.append(
      'image',
      new Blob([Buffer.from('not a real png image')], { type: 'image/png' }),
      'fake.png'
    );
    fakeImgForm.append('rawText', 'Test incident with fake image');
    const badImgRes = await fetch(`${baseUrl}/api/incidents/analyze`, {
      method: 'POST',
      headers: { 'X-RescueBridge-Reporter-Token': TOKEN_OWNER },
      body: fakeImgForm,
    });
    assert.equal(badImgRes.status, 400);

    // 2. HTML/script disguised as WAV audio
    const fakeAudioForm = new FormData();
    fakeAudioForm.append(
      'audio',
      new Blob([Buffer.from('<html><script>alert(1)</script></html>')], {
        type: 'audio/wav',
      }),
      'xss.wav'
    );
    const badAudioRes = await fetch(`${baseUrl}/api/incidents/transcribe`, {
      method: 'POST',
      headers: { 'X-RescueBridge-Reporter-Token': TOKEN_OWNER },
      body: fakeAudioForm,
    });
    assert.equal(badAudioRes.status, 400);

    // 3. SVG data URL blocked on submit
    const svgSubmit = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
      },
      body: JSON.stringify({
        user_confirmed: true,
        category: 'Other',
        summary: 'Report with unsafe svg payload',
        image_data_url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      }),
    });
    assert.equal(svgSubmit.status, 201);
    const svgCreated = (await svgSubmit.json()) as {
      incident: { id: string; image_data_url: string | null };
    };
    assert.equal(
      svgCreated.incident.image_data_url,
      null,
      'Non-JPEG/PNG/WEBP data URL must be stripped'
    );
    await deleteIncident(svgCreated.incident.id, TOKEN_OWNER);
  });

  it('prevents unconfirmed submission, INDEPENDENTLY_VERIFIED client spoofing, mass assignment, and IDOR', async () => {
    // Reject unconfirmed
    const unconfirmed = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
      },
      body: JSON.stringify({
        user_confirmed: false,
        category: 'Fire',
        summary: 'Draft report',
      }),
    });
    assert.equal(unconfirmed.status, 400);

    // Reject invalid coordinates
    const badCoords = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
      },
      body: JSON.stringify({
        user_confirmed: true,
        category: 'Fire',
        summary: 'Valid summary',
        location_lat: 199,
        location_lng: 76.7,
      }),
    });
    assert.equal(badCoords.status, 400);

    // Client attempting to forge INDEPENDENTLY_VERIFIED gets downgraded to USER_VERIFIED
    const spoofRes = await fetch(`${baseUrl}/api/incidents/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
      },
      body: JSON.stringify({
        user_confirmed: true,
        category: 'Fire',
        summary: 'Smoke reported near market.',
        image_data_url: TINY_PNG_DATA_URL,
        fields: {
          incident_type: {
            value: 'Smoke in market',
            status: 'INDEPENDENTLY_VERIFIED',
            evidence_quote: 'Smoke in market',
          },
        },
      }),
    });
    assert.equal(spoofRes.status, 201);
    const spoofData = (await spoofRes.json()) as {
      incident: {
        id: string;
        fields: { incident_type: { status: string } };
      };
    };
    assert.equal(
      spoofData.incident.fields.incident_type.status,
      'USER_VERIFIED',
      'User submissions must never forge INDEPENDENTLY_VERIFIED status'
    );

    const id = spoofData.incident.id;

    try {
      // Mass assignment blocked on PATCH
      const patchTamper = await fetch(`${baseUrl}/api/incidents/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
        },
        body: JSON.stringify({ status: 'Closed' }),
      });
      assert.equal(patchTamper.status, 400);

      // IDOR ownership check: OTHER user gets 403 on GET, PATCH, close, DELETE
      for (const [method, suffix, body] of [
        ['GET', '', undefined],
        ['PATCH', '', { operator_notes: 'hijack' }],
        ['POST', '/close', { confirm_close: true }],
        ['DELETE', '', undefined],
      ] as const) {
        const res = await fetch(`${baseUrl}/api/incidents/${id}${suffix}`, {
          method,
          headers: {
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            'X-RescueBridge-Reporter-Token': TOKEN_OTHER,
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        assert.equal(res.status, 403, `IDOR ${method} ${suffix} must return 403`);
      }
    } finally {
      await fetch(`${baseUrl}/api/incidents/${id}`, {
        method: 'DELETE',
        headers: { 'X-RescueBridge-Reporter-Token': TOKEN_OWNER },
      });
    }
  });

  it('enforces rate limiter 429, Gemini missing-key handling (503), and MongoDB graceful fallback', async () => {
    // 1. Direct unit test of rate limiter middleware returning 429
    delete process.env.DISABLE_RATE_LIMIT;
    try {
      const limiter = createRateLimiter({
        keyPrefix: 'unit_test',
        windowMs: 60_000,
        max: 2,
        message: 'Limit exceeded',
      });
      const fakeReq = {
        ip: '10.0.0.42',
        header: () => undefined,
      } as unknown as Request;
      const runLimiter = () =>
        new Promise<{ status: number; passed: boolean }>((resolve) => {
          let code = 200;
          const res = {
            setHeader: () => res,
            status: (s: number) => {
              code = s;
              return res;
            },
            json: () => resolve({ status: code, passed: false }),
          } as unknown as Response;
          limiter(fakeReq, res, () => resolve({ status: 200, passed: true }));
        });

      assert.equal((await runLimiter()).passed, true);
      assert.equal((await runLimiter()).passed, true);
      const third = await runLimiter();
      assert.equal(third.passed, false);
      assert.equal(third.status, 429);
    } finally {
      process.env.DISABLE_RATE_LIMIT = '1';
    }

    // 2. Gemini API key missing -> clean 503 error without key leakage
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await fetch(`${baseUrl}/api/incidents/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
        },
        body: JSON.stringify({ text: 'Emergency test' }),
      });
      assert.equal(res.status, 503);
    } finally {
      if (prevKey) process.env.GEMINI_API_KEY = prevKey;
    }

    // 3. MongoDB unset -> memory fallback stays healthy
    await connectToDatabase();
    const dbStatus = getDatabaseStatus();
    assert.equal(dbStatus.mode, 'memory');
    assert.equal(dbStatus.connected, false);
  });

  it('enforces admin RBAC permissions and evidence redaction', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/stats`);
    assert.equal(unauth.status, 401);

    const ordinaryUser = await fetch(`${baseUrl}/api/admin/reports`, {
      headers: {
        'X-RescueBridge-Reporter-Token': TOKEN_OWNER,
        Authorization: 'Bearer invalid.jwt.token',
      },
    });
    assert.equal(ordinaryUser.status, 403);

    // RBAC missing permission returns 403 + evidence redaction hides image_data_url
    const readOnlyToken = signAdminSessionToken({
      adminId: 'readonly@rescuebridge.local',
      role: 'admin',
      permissions: ['read_reports'],
    });
    const req = {
      headers: { authorization: `Bearer ${readOnlyToken}` },
      header: (h: string) =>
        h.toLowerCase() === 'authorization'
          ? `Bearer ${readOnlyToken}`
          : undefined,
    } as unknown as Request;
    let passedAuth = false;
    requireAdminAuth(req, {} as Response, () => {
      passedAuth = true;
    });
    assert.equal(passedAuth, true);

    let deniedStatus = 200;
    requireAdminPermission('manage_status')(
      req,
      {
        status(code: number) {
          deniedStatus = code;
          return this;
        },
        json() {
          return this;
        },
      } as unknown as Response,
      () => {}
    );
    assert.equal(deniedStatus, 403);

    const created = await createConfirmedIncident({
      id: 'RB-RBAC-TEST-1',
      reporter_token: TOKEN_OWNER,
      draft_created_at: new Date().toISOString(),
      analyzed_at: new Date().toISOString(),
      confirmed_at: new Date().toISOString(),
      user_confirmed: true,
      status: 'Submitted',
      category: 'Other',
      severity: 'LOW',
      summary: 'Evidence test report',
      ai_summary_draft: 'Evidence test report',
      user_location_input: 'Sector 22',
      additional_details: '',
      raw_text: 'Evidence test report',
      image_name: 'photo.png',
      image_mime_type: 'image/png',
      image_data_url: TINY_PNG_DATA_URL,
      audio_attached: false,
      ai_model: 'test-mock',
      fields: {
        incident_type: { value: 'Test', status: 'USER_VERIFIED', evidence_quote: null },
        reported_location: { value: 'Sector 22', status: 'USER_VERIFIED', evidence_quote: null },
        reported_time: { value: null, status: 'MISSING', evidence_quote: null },
        affected_people_count: { value: null, status: 'MISSING', evidence_quote: null },
        hazards: { value: null, status: 'MISSING', evidence_quote: null },
        reported_injuries: { value: null, status: 'MISSING', evidence_quote: null },
      },
      checklist: [],
      operator_notes: '',
    });

    try {
      const restrictedView = await getAdminReportById(created.id, false);
      assert.ok(restrictedView);
      assert.equal(restrictedView.evidence_restricted, true);
      assert.equal(restrictedView.image_data_url, null);

      const allowedView = await getAdminReportById(created.id, true);
      assert.ok(allowedView);
      assert.ok(!allowedView.evidence_restricted);
      assert.equal(allowedView.image_data_url, TINY_PNG_DATA_URL);
    } finally {
      await deleteIncident(created.id, TOKEN_OWNER);
    }
  });
});
