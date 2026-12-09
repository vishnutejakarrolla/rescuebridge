<<<<<<< HEAD
# RescueBridge – AI Emergency Response & Action Platform

Transform messy real-world emergency information (witness text, live voice dictation, and scene photos) into structured, verified, and actionable guidance using React, Vite, Tailwind CSS, Node.js, Express, Google Gemini AI (`@google/genai`), and MongoDB Atlas (`mongoose`), ready for Google Cloud Run.

## Page Architecture

| Route | Page | Purpose |
| --- | --- | --- |
| `/` | Landing Page | Mission statement, **Report Emergency** CTA, How It Works, Supported Categories, Safety & Privacy guardrails |
| `/report` | Emergency Reporting | Text notes, Web Speech voice input, JPEG/PNG/WEBP upload (max 10 MB), category & GPS/location input, live urgent warnings |
| `/verify/:id?` | AI Analysis & Verification | Gemini factual summary, missing data alerts, 4 evidence statuses (`Reported`, `User-confirmed`, `Independently verified`, `Unknown`), inline editing & confirmation |
| `/dashboard` | Emergency Dashboard | Total incidents, category distribution, severity indicators, verification status, recent reports |
| `/actions/:id?` | Action Center | Situation-specific safety instructions, India emergency contacts (`112`, `101`, `108`, `100`), structured report, share/export |
| `/history` | Incident History | Search and filter saved reports by category, severity, and verification status |
| `/admin` | Admin Portal | Role-protected overview stats, category map, filterable/paginated reports table, incident details & status audit log |

## API Endpoints

- `GET /api/health` — Service health, Gemini key status, and MongoDB connection status
- `GET /api/incidents` — List incidents with `?search=&category=&severity=&verificationStatus=` + dashboard aggregates
- `GET /api/incidents/:id` — Fetch single incident by report ID
- `POST /api/incidents` — Create an incident record directly
- `POST /api/incidents/analyze` — Validate text/image (MIME + magic bytes + 10 MB limit), run Gemini structured extraction, and persist
- `PATCH /api/incidents/:id` — Update extracted fields, confirmations, checklist items, notes, category, or severity
- `DELETE /api/incidents/:id` — Delete an incident report
- `POST /api/admin/login` — Authenticate authorized administrator and issue `HttpOnly` signed session cookie
- `GET /api/admin/stats` — Role-protected real database KPIs (`totalReports`, `submittedToday`, `underReview`, `actionTaken`, `closed`, `byCategory`)
- `GET /api/admin/reports` — Role-protected search, category/status/date filter, sorting, and pagination
- `GET /api/admin/reports/:id` — Role-protected incident inspection with permission-gated uploaded evidence
- `POST /api/admin/reports/:id/status` — Update administrative status (`Submitted` / `Under Review` / `Action Taken` / `Closed`) and append timestamped `audit_history` entry

## Local Setup

1. Create `.env` from `.env.example`:
   ```bash
   PORT=8080
   NODE_ENV=development
   GEMINI_API_KEY=your_gemini_api_key_here
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/rescuebridge?retryWrites=true&w=majority
   ADMIN_ID=admin@rescuebridge.local
   ADMIN_ACCESS_KEY=replace_with_strong_passcode
   ```
   *(If `MONGODB_URI` is omitted locally, RescueBridge falls back to an in-memory incident store. Set `ADMIN_SESSION_SECRET` in production; `ADMIN_ACCOUNTS_JSON` can optionally define multiple scoped admin accounts.)*

### Maps & Geocoding (OpenStreetMap + Leaflet + Nominatim + Overpass)

RescueBridge uses **Leaflet**, **React-Leaflet**, **OpenStreetMap standard tiles**, **Nominatim**, and the **OpenStreetMap Overpass API** for interactive map selection, GPS centering, draggable pins, address lookup, and viewing nearby hospitals, clinics, fire stations, and police stations—with **no Google Maps API key or billing required**.

- **Attribution & Tile Policy:** Map tiles render with required `© OpenStreetMap contributors` attribution ([OpenStreetMap Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/)).
- **Nominatim & Overpass Usage Policies:** Address search requires explicit submission (pressing Enter or clicking **Search**) rather than per-keystroke queries, marker reverse-geocoding runs only on `dragend`/click with debouncing (`400ms`), nearby facility queries are debounced (`650ms`) and cached on a `~110m` grid (`<= 1 req/sec`), and facility distances are straight-line ([Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/)).
- **Data Limitations & Production Scaling:** OpenStreetMap contributor records may be incomplete, temporarily unavailable, or closed; coordinate navigation links do not confirm open routes or service availability. Do not rely on public OSM tile, Nominatim, or Overpass servers as unlimited high-volume production infrastructure; host dedicated instances or switch to a commercial provider for heavy traffic.

2. Install and run in development:
   ```bash
   npm install
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:8080`

3. Build and run production bundle:
   ```bash
   npm run typecheck
   npm run build
   npm start
   ```

## Google Cloud Run Deployment

```bash
gcloud run deploy rescuebridge \
  --source . \
  --platform managed \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest,MONGODB_URI=MONGODB_URI:latest
```
=======
# rescuebridge
>>>>>>> 9cae4b8f9ff5883bb0fe6a99cebe664ef618dffd
