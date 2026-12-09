import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../src/App.js';
import { AdminMap } from '../src/components/AdminMap.js';
import { EmergencyBar } from '../src/components/EmergencyBar.js';
import { ExportModal } from '../src/components/ExportModal.js';
import { IncidentTimeline } from '../src/components/IncidentTimeline.js';
import { OpenStreetMapLocationPicker } from '../src/components/OpenStreetMapLocationPicker.js';
import { ReviewAndVerifyStep } from '../src/components/ReviewAndVerifyStep.js';
import { VerificationSheet } from '../src/components/VerificationSheet.js';
import { VoiceRecorderCard } from '../src/components/VoiceRecorderCard.js';
import { AdminDashboardPage } from '../src/pages/AdminDashboardPage.js';
import { DashboardPage } from '../src/pages/DashboardPage.js';
import { LandingPage } from '../src/pages/LandingPage.js';
import { MyReportsPage } from '../src/pages/MyReportsPage.js';
import { ReportPage } from '../src/pages/ReportPage.js';
import { buildClientTimeline } from '../src/utils/timeline.js';
import { createBlankIncident } from '../src/utils/storage.js';

(globalThis as unknown as { React: typeof React }).React = React;

describe('RescueBridge Frontend Workflow, Accessibility & Map Tests', () => {
  it('renders App shell with skip-to-content link, emergency 112 bar, and accessible landmarks', () => {
    const appHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );
    assert.ok(appHtml.includes('Skip to main content'));
    assert.ok(appHtml.includes('id="main-content"'));
    assert.ok(appHtml.includes('aria-controls="india-helplines-menu"'));
    assert.ok(appHtml.includes('When Every Second Matters.'));
    assert.ok(appHtml.includes('112'));
  });

  it('renders LandingPage with 4 workflow steps, India 112 notice, and Admin Portal footer link', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage
          incidents={[]}
          onSyncFromBackend={() => {}}
          onSelectIncident={() => {}}
        />
      </MemoryRouter>
    );
    assert.ok(html.includes('When Every Second Matters.'));
    assert.ok(html.includes('Report Emergency'));
    assert.ok(html.includes('Admin Portal'));
    assert.ok(html.includes('112'));
    assert.ok(html.includes('No submitted reports yet.'));
  });

  it('renders ReportPage with 8 categories, instant urgent guidance, voice reporting, and map picker', () => {
    const draft = createBlankIncident(
      'Downed power line sparking near curb',
      'Electrical emergency',
      'Sector 17'
    );
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/report']}>
        <ReportPage
          activeDraft={draft}
          onChangeText={() => {}}
          onChangeCategory={() => {}}
          onChangeLocation={() => {}}
          onChangeAdditionalDetails={() => {}}
          onAttachImage={() => {}}
          onResetDraft={() => {}}
          onReportSubmitted={() => {}}
          onOpenSubmittedExport={() => {}}
        />
      </MemoryRouter>
    );
    for (const category of [
      'Road accident',
      'Medical emergency',
      'Fire',
      'Natural disaster',
      'Gas or chemical emergency',
      'Electrical emergency',
      'Public safety',
      'Other',
    ]) {
      assert.ok(html.includes(category), `Missing category: ${category}`);
    }
    assert.ok(html.includes('aria-current="step"'));
    assert.ok(html.includes('Instant Safety Guidance'));
    assert.ok(html.includes('Analyse Report'));
    assert.ok(html.includes('Multilingual Voice Reporting'));
    assert.ok(html.includes('Use Current Location'));
    assert.ok(html.includes('English'));
    assert.ok(html.includes('हिन्दी (Hindi)'));
    assert.ok(html.includes('తెలుగు (Telugu)'));
    assert.ok(html.includes('ਪੰਜਾਬੀ (Punjabi)'));
  });

  it('renders ReviewAndVerifyStep enforcing explicit attestation, editable fields, and clear AI vs user separation', () => {
    const html = renderToStaticMarkup(
      <ReviewAndVerifyStep
        draft={{
          analyzed_at: '2026-12-09T12:00:00.000Z',
          ai_model: 'gemini-2.5-flash',
          category: 'Road accident',
          severity: 'HIGH',
          summary: 'Car collision reported near Sector 17 market.',
          ai_summary_draft: 'Car collision reported near Sector 17 market.',
          user_location_input: 'Sector 17, Chandigarh',
          location_lat: 30.7398,
          location_lng: 76.7827,
          additional_details: '',
          raw_text: 'A car hit a barrier near Sector 17 market.',
          image_name: null,
          image_mime_type: null,
          image_data_url: null,
          audio_attached: false,
          fields: {
            incident_type: {
              value: 'Car collision with barrier',
              status: 'USER_REPORTED',
              evidence_quote: 'A car hit a barrier',
            },
            reported_location: {
              value: 'Sector 17 market',
              status: 'USER_REPORTED',
              evidence_quote: 'near Sector 17 market',
            },
            reported_time: { value: null, status: 'MISSING', evidence_quote: null },
            affected_people_count: {
              value: null,
              status: 'MISSING',
              evidence_quote: null,
            },
            hazards: {
              value: 'Traffic obstruction',
              status: 'UNCERTAIN',
              evidence_quote: null,
            },
            reported_injuries: {
              value: null,
              status: 'MISSING',
              evidence_quote: null,
            },
          },
          checklist: [
            {
              id: 'c1',
              priority_group: 'SCENE_SAFETY',
              text: 'Move away from traffic.',
              completed: false,
              source: 'BASELINE',
            },
          ],
        }}
        isSubmitting={false}
        submitError="Simulated error state check"
        onUpdateDraft={() => {}}
        onBackToEdit={() => {}}
        onConfirmAndSubmit={() => {}}
      />
    );
    assert.ok(
      html.includes(
        'Please review the AI-generated information carefully. You are responsible for confirming that the report accurately represents what you observed.'
      )
    );
    assert.ok(html.includes('Explicitly provided'));
    assert.ok(html.includes('AI-inferred / uncertain'));
    assert.ok(html.includes('Missing / not stated'));
    assert.ok(html.includes('Edit Report'));
    assert.ok(html.includes('Confirm &amp; Submit'));
    assert.ok(html.includes('Simulated error state check'));
  });

  it('renders VoiceRecorderCard, OpenStreetMapLocationPicker, ExportModal, MyReportsPage, DashboardPage, AdminMap & AdminDashboardPage', () => {
    const blank = createBlankIncident();
    const voiceHtml = renderToStaticMarkup(
      <VoiceRecorderCard
        audioState={{
          blob: new Blob(['x'], { type: 'audio/wav' }),
          mimeType: 'audio/wav',
          objectUrl: 'blob:http://localhost/test',
          dataUrl: null,
          durationSeconds: 4,
        }}
        transcript="Bus hit pole"
        voiceLanguage="hi"
        detectedLanguage="Hindi"
        originalTranscript="बस खंभे से टकराई"
        translatedTranscript="Bus hit pole"
        onAudioChange={() => {}}
        onTranscriptChange={() => {}}
        onMultilingualChange={() => {}}
      />
    );
    assert.ok(voiceHtml.includes('Play recording'));
    assert.ok(voiceHtml.includes('Original Transcript'));
    assert.ok(voiceHtml.includes('English Translation'));

    const mapHtml = renderToStaticMarkup(
      <OpenStreetMapLocationPicker
        locationInput="Sector 17, Chandigarh"
        latitude={30.7398}
        longitude={76.7827}
        onSelectLocation={() => {}}
        onClearPin={() => {}}
      />
    );
    assert.ok(mapHtml.includes('Selected address'));
    assert.ok(mapHtml.includes('Nearby Emergency Services'));

    const exportHtml = renderToStaticMarkup(
      <ExportModal incident={blank} isOpen onClose={() => {}} />
    );
    assert.ok(exportHtml.includes('role="dialog"'));
    assert.ok(exportHtml.includes('aria-modal="true"'));
    assert.ok(exportHtml.includes('Share or Download Report'));

    const myReportsHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/my-reports']}>
        <MyReportsPage
          incidents={[]}
          onSyncFromBackend={() => {}}
          onSelectIncident={() => {}}
          onDeleteIncident={() => {}}
        />
      </MemoryRouter>
    );
    assert.ok(myReportsHtml.includes('My Reports'));
    assert.ok(myReportsHtml.includes('never exposed to other users'));

    const dashHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage
          incidents={[]}
          onSyncFromBackend={() => {}}
          onSelectIncident={() => {}}
        />
      </MemoryRouter>
    );
    assert.ok(dashHtml.includes('Total incidents'));

    const timelineHtml = renderToStaticMarkup(
      <IncidentTimeline
        entries={buildClientTimeline({
          status: 'Submitted',
          draft_created_at: '2026-12-09T10:00:00.000Z',
          analyzed_at: '2026-12-09T10:01:00.000Z',
          confirmed_at: '2026-12-09T10:02:00.000Z',
          submitted_at: '2026-12-09T10:03:00.000Z',
          closed_at: null,
        })}
      />
    );
    assert.ok(timelineHtml.includes('User Confirmed'));
    assert.ok(timelineHtml.includes('Closed'));

    const sheetHtml = renderToStaticMarkup(
      <VerificationSheet
        incident={blank}
        readOnlyVerification
        onUpdateField={() => {}}
        onConfirmAllDetails={() => {}}
        onUpdateNotes={() => {}}
      />
    );
    assert.ok(
      sheetHtml.includes('Verification status is locked on submitted reports')
    );

    const adminMapHtml = renderToStaticMarkup(
      <AdminMap
        reports={[
          {
            ...blank,
            id: 'RB-TEST-1',
            category: 'Fire',
            status: 'Submitted',
            location_lat: 30.7398,
            location_lng: 76.7827,
          },
        ]}
        selectedCategory="ALL"
        onSelectCategoryFilter={() => {}}
        onOpenReportDetails={() => {}}
      />
    );
    assert.ok(adminMapHtml.includes('Submitted Incident Map'));
    assert.ok(adminMapHtml.includes('1 plotted'));

    const adminHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    assert.ok(adminHtml.includes('Verifying administrator session'));

    const barHtml = renderToStaticMarkup(
      <MemoryRouter>
        <EmergencyBar />
      </MemoryRouter>
    );
    assert.ok(barHtml.includes('Emergency 112'));
  });
});
