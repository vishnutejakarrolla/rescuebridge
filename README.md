# RescueBridge — AI Emergency Response & Verification Platform

> **Challenge Alignment:** *"From Chaos to Action: The Gemini Life Bridge"*  
> Transform messy witness text, multilingual voice recordings, scene photos, and GPS/map pins into structured, user-verified emergency reports and safety action checklists using React, Vite, Tailwind CSS, Node.js, Express, Google Gemini AI (`@google/genai`), OpenStreetMap/Leaflet, and MongoDB Atlas (`mongoose`).

## Core Safety Guarantees

- **Zero Hallucinated Facts:** Missing fields stay strictly `null` / `MISSING`; hedged observations are marked `UNCERTAIN`.
- **Human-Confirmed Before Saving:** Gemini organises intake data into an editable Step 3 verification screen. Reports are never persisted until the user reviews, edits, checks explicit confirmation, and clicks **Confirm & Submit**.
- **Never Self-Verified:** Gemini cannot verify its own output, and ordinary clients cannot submit `INDEPENDENTLY_VERIFIED` field claims (`server/utils/incidentValidation.ts` clamps client claims).
- **Non-Diagnostic Output:** Prompt rules plus deterministic post-extraction guardrails (`enforceGeminiOutputGuardrails` in [server/services/gemini.ts](server/services/gemini.ts)) block medical diagnoses and medication directives.
- **Immediate Help First:** Urgent hazard advisories (downed wires, fuel/gas leaks, unresponsive injuries) and India's **`112`** emergency helpline remain immediately accessible on every page without waiting for AI. Submitting a report saves a structured record—it never falsely claims police, fire, or ambulance services were notified.

## User Workflow Architecture

```mermaid
flowchart LR
  S1["1. Create Report (Text / Voice / Photo / OSM Map)"] --> S2["2. Gemini AI Structuring (Draft Only)"]
  S2 --> S3["3. Review, Edit & Confirm (Human Verification)"]
  S3 --> S4["4. Submit Report (Incident ID + 5-Stage Timeline)"]
  S4 --> MR["My Reports (Private Session Ownership)"]
  S4 --> AD["Admin Portal (/admin · RBAC & Audit Log)"]
```

## Page Routes

| Route | View | Purpose |
| --- | --- | --- |
| `/` | Home (`LandingPage`) | Mission statement, instant India helplines (`112`, `108`, `100`, `1098`), 4-step walkthrough, private session metrics |
| `/report` | 4-Step Intake (`ReportPage`) | Category tiles, multilingual voice recorder & playback (`en`, `hi`, `te`, `pa`), client-optimized photo upload (JPEG/PNG/WEBP, 10 MB max), interactive OpenStreetMap + Overpass emergency services map, live safety advisories |
| `/my-reports` | Private History (`MyReportsPage`) | Search/filter reports belonging strictly to the reporter session (`X-RescueBridge-Reporter-Token`) |
| `/incidents/:id` | Tracking & Actions (`IncidentDetailPage`) | 5-stage persistent timeline (`Draft` → `AI Analysed` → `User Confirmed` → `Submitted` → `Closed`), editable checklist, export (`.md` / `.json`), explicit report closure |
| `/dashboard` | Session Overview (`DashboardPage`) | Live category/status breakdown for the active reporter session |
| `/admin` | Admin Portal (`AdminDashboardPage`) | Role-protected overview KPIs, interactive category map (`AdminMap`), filterable/sortable/paginated table, incident audit history, status workflow |

## Security, Performance & Accessibility

- **Security:** `GEMINI_API_KEY`, `MONGODB_URI`, and `ADMIN_ACCESS_KEY` stay strictly on Express; CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, production HSTS, CORS allowlist, per-route rate limiting (`429`), recursive NoSQL/prototype-pollution sanitization (`sanitizeNoSqlObject`), magic-byte image & audio payload checks, IDOR `403` isolation, and signed `HttpOnly` admin RBAC cookies (`read_reports`, `manage_status`, `view_evidence`).
- **Performance:** Route-level `React.lazy` code splitting + vendor chunks (`index` entry `< 70 kB`), client-side canvas downscaling for large camera photos (`src/utils/imageOptimize.ts`), Node native `gzip` response compression (`server/middleware/security.ts`), MongoDB compound indexes, single-pass `GET /api/incidents`, and bounded Overpass/Nominatim caches.
- **Accessibility (WCAG 2.2 AA):** Global `:focus-visible` outlines, `"Skip to main content"` link, dynamic per-route `document.title`, high-contrast text (`> 4.5:1`), `Escape` + `Tab` modal focus trapping (`ExportModal`), `scope="col"` table headers, `aria-live` status updates, `ErrorBoundary`, and `prefers-reduced-motion` support.

## Local Setup & Commands

1. Configure `.env` from `.env.example` (never commit `.env`):
   - `GEMINI_API_KEY` (required for live AI analysis/transcription)
   - `ADMIN_ID` / `ADMIN_ACCESS_KEY` (required for `/admin`)
   - `MONGODB_URI` (optional locally; falls back cleanly to in-memory store when omitted)
2. Run in two terminals or combined dev mode:
   ```bash
   npm install
   npm run dev        # Combined server (:8080) + Vite client (:5173)
   # Or separate terminals:
   npm run dev:server
   npm run dev:client
   ```
3. Run checks and production build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   npm start
   ```
