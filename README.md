# ConnectPath

**Connectivity-aware route planning.** ConnectPath helps you compare routes not only on distance and time but also on *estimated* mobile-network connectivity along the way, with clearly-labelled data sources and explicit fallbacks.

> **Status & honesty note.** This is an academic/prototype application. It is not a real-time navigation product and it does **not** measure your actual signal. Every number that is an estimate, a heuristic, or a synthetic fallback is labelled as such below and in the UI. **Nothing is fabricated to look verified.** See [What is real vs. estimated](#what-is-real-vs-estimated) and [Known limitations](#known-limitations).

---

## Requirements

- **Node.js** 20.19–20.x or 22.12+ (required by the locked Mongoose and Vite React plugin dependencies). Use `npm` or Bun (`bun.lock` is included).
- A modern browser. Geolocation, Web Speech API, Cache Storage/IndexedDB, and service workers require a secure context (`localhost` or HTTPS).
- Optional: **MongoDB** (local or Atlas). Optional: **OpenCelliD** API key. Optional: **OpenWeatherMap** API key. The app works without all of these (see [Fallbacks](#fallbacks)).
- Outbound network access to the public services it calls: OSRM (`router.project-osrm.org`), OpenStreetMap tiles, Overpass API, OpenCelliD, Open-Meteo, OpenWeatherMap. No service is guaranteed; every external call has a graceful fallback.

---

## Getting started

```bash
# 1. Install dependencies
npm install            # or: bun install

# 2. Configure environment
cp .env.example .env   # then edit .env; NEVER commit .env or real secrets

# 3. Run in development (Express + Vite middleware)
npm run dev            # http://localhost:3000  (PORT overrides)

# 4. Build for production
npm run build          # outputs dist/ (frontend) + dist/server.cjs (server)

# 5. Run the production build
npm start              # serves dist/ statically; production mode auto-detected

# 6. Verify
npm run lint           # tsc --noEmit (type check; no tests are bundled)
npm run preview        # preview the built frontend with Vite
npm run clean          # remove dist/ and server.js (cross-platform)
```

- `npm run dev` runs `tsx server.ts`; in non-production it attaches **Vite in middleware mode** and serves the SPA. HMR is intentionally disabled by `server.ts` (`hmr: false`), so use a full reload during development. `npm start` serves the built `dist/` and runs production mode (`NODE_ENV=production` **or** `npm start`).
- `PORT` (default `3000`). `NODE_ENV=production`.
- `GET /api/health` returns `{ "status": "ok", "environment": ... }` to verify the server.

---

## What ConnectPath does

ConnectPath takes a **start** and **destination** (typed place, preset, GPS, or map-pinned), then calls `getThemedRoutes(start, end)` and returns **three route options** rendered on an interactive Leaflet map with connectivity overlays.

### Route options (`RouteOption`)

| id | meaning |
|---|---|
| `fastest` | Direct route; favours speed. |
| `connectivity` | Same real road geometry, slightly offset; intended to favour connectivity. **This is not a separately computed real road; it is a synthetic offset of the base route.** |
| `emergency` | Same real road geometry, slightly offset; labelled "Resilient Safety Corridor". **Not a verified emergency-services corridor; it is a synthetic offset with `emergencySafetyRating`.** |

Per route, ConnectPath shows: `distance`, `duration`, `signalStrength`, `routeHealth`, `confidenceScore`, `emergencySafetyRating`, `bestProvider`, `deadZones` / `deadZonesCount`, `dataSource`, `towerCount` (only when real), `weather`, `pointsOfInterest`, `recommendedStops`, `accuracyBadge`, `whyThisRoute`. **All scores are estimates.**

### Connectivity analysis

- **Real tower data (`dataSource: 'opencellid'`).** When an OpenCelliD key is configured **and** towers are returned, ConnectPath queries OpenCelliD `GET /cell/getInArea` (via the server proxy `GET /api/celltowers`, `[lng,lat]` bounding box, 24h `localStorage` cache). It computes per-point signal by **nearest-tower distance** and **clusters dead zones** (no tower within 2 km). `towerCount` = number of real towers returned. `signalStrength`/`routeHealth` are still **heuristics**, not measured network quality.
  - Nearest-tower distance → signal estimate (see `calculateSignalStrength`): `≤0.4 km` ~95–100, `0.4–1.2 km` ~80–95, `1.2–2.0 km` ~50–80, `2.0–3.5 km` ~15–50, `>3.5 km` ~0–15. **This is a modelled curve, not a measurement.**
- **Predicted (`dataSource: 'predicted'`).** With no key, no towers, or any error, ConnectPath uses a **synthetic regional model**, not real measurements:
  - a small built-in **Telangana route table** (`telanganaSignalData.ts`, `getTelanganaRouteDetails`) for known routes; and
  - a **generic synthetic fallback** (fixed estimated scores). 
  - The UI shows **"Est. Coverage"** vs **"Based on tower data"**. `towerCount` is hidden in predicted mode (no invented tower counts).
- **`confidenceScore`** blends modelled confidence with recorded prediction accuracy. It is an estimate. **No topographical elevation data is used** despite earlier wording. `route.elevations` is unused.
- **`bestProvider`** (`Jio` | `Airtel` | `Vi` | `BSNL`) is a heuristic label, **not** a measured carrier-quality ranking and not an endorsement.
- **`routeHealth`** = modelled score, reduced 10% if severe/rain weather.
- **`deadZones`** are estimated from tower proximity (real tower mode) or synthetic (predicted mode); not verified field measurements.
- **`ConnectivityTimeline`** shows an honest **flat average** baseline plus model-derived dead-zone markers from the route data: based on tower proximity when OpenCelliD data is available, and synthetic in predicted mode. It does **not** show a per-segment measured scan.
- **Route geometry.** Real road geometry comes from **OSRM** public demo. `connectivity`/`emergency` are **synthetic offsets** of the base polyline, not separately routed roads. On OSRM failure a **synthetic fallback line** is used. `distance`/`duration` are **estimates** (straight-line `baseDistance` `haversine`, `/40 km/h`, scaled `*0.98/1.12/1.08`, `*0.85/1.05/1.02`); OSRM's own route distance/duration are **not** used. Distance/time are not guaranteed accurate.

### Weather (`RouteWeatherSummary`)

`fetchWeatherForRoute` samples start/mid/end. Order: **OpenWeatherMap** (browser if `VITE_OPENWEATHERMAP_API_KEY`, or `window.OPENWEATHERMAP_API_KEY`) → server proxy `GET /api/weather` (server checks `OPENWEATHERMAP_API_KEY` / `VITE_OPENWEATHERMAP_API_KEY`, then Open-Meteo, then synthetic) → keyless **Open-Meteo** → **synthetic fallback**. Severe/rain reduces `routeHealth`. **Weather fallback is synthetic; not a real forecast.** A weather **warning banner** is shown when `hasSevereWeather`.

### Points of interest (`PointOfInterest`)

`fetchPointsOfInterest`. **Overpass API** (fuel/restaurant/rest_area/hotel) results are merged with a static Telangana-highway POI list on each query; the static entries also provide results when Overpass is slow, empty, or unavailable. `distanceKm` is computed. **No fabricated `rating` or `amenities`.** Static entries are not verified live businesses. `recommendedStops` are added for trips `>120 min`. (`POI address`/`name` fall back to generic labels.)

### Prediction accuracy & feedback

- **`PredictionAccuracy` / `feedbackService`.** Accuracy is computed **only from real recorded user feedback** (`'Exactly as predicted' | 'Better than expected' | 'Worse than expected'`) stored in `localStorage` + `POST /api/feedback`. **No seeded baseline.** With no data it shows **0 / no data yet**. **Not an independently verified accuracy metric.**
- **`JourneyFeedbackModal`.** Records `predictedScore` (= predicted `signalStrength`) + user verdict + optional notes; logs a `JourneyRecord` (`POST /api/journeys`) using **real route values**; awards local gamification points. It does **not** independently measure actual signal during the trip.
- **`UserAnalytics`.** Reads recorded journeys (`localStorage` + server); empty when none. `deadZoneMins` derived from **predicted** `expectedDurationMins`. No seeded journeys. No hardcoded chart values. "Most used carrier" from recorded data; `—` when none.

### Community reports

- **`CommunityReports` + `/api/reports`.** Users submit `locationName`, `signalStatus` (`None`/`Weak`/`Slow`; server also allows `Strong`/`Dead`/`Good`), `description`, optional `[lng,lat]`. **No fabricated location** (no SF/Hyderabad default; GPS used when available, `[lng,lat]`). **No seeded reports.** `votes` + `votedUserIds` toggle; `userId` defaults `user-anonymous`/`user-node-operator`. **No authentication** — any client can post or vote; **crowdsourced, unverified.** Server-held keys; no API key accepted from the caller.
- Offline fallback keeps a local-only report (not persisted server-side) — clearly not equivalent to a published report; points are **not** awarded on server failure.

### Saved routes / bookmarks

- **`SavedPathsList`.** `SavedPath` persisted in `localStorage` (`connectpath_saved_corridors`) **and** `POST /api/routes` → `SavedRoute` (MongoDB or in-memory). `GET /api/routes`, `DELETE /api/routes/:id`. `preference` = speed-vs-signal slider (0–100), **not** measured signal. Loading re-fetches real routes.

### Offline cache & PWA

- **`offlineCache`.** Cached route `connectpath_cached_route` (geometry compressed ~1.1m, turn estimate, timestamp); clear/resume. Saved paths local. **`isRouteCached`.**
- **`offlineTileService`.** `downloadRouteOfflineMap` downloads OSM tiles (zoom 8–12, corridor-padded, batches of 3 concurrent requests) into CacheStorage **`connectpath-offline-tiles-v1`** + IndexedDB `connectpath_offline_maps_db`. Size estimates ~13 KB/tile. Not guaranteed offline completeness.
- **Service worker** `public/sw.js`. Shell cache `connectpath-shell-v1`; tile cache `connectpath-offline-tiles-v1`; network-first app; offline tile fallback 1px; `activate` preserves `connectpath-offline-tiles-v1`. **`manifest.json`** + real `pwa-192x192.png` / `pwa-512x512.png` / `pwa-maskable-512x512.png` / `icon.svg`. **`PWAInstallButton`**. **`SettingsModal`.**
- Offline maps still need downloaded tiles; app shell + saved route work offline; **route calculation + weather + community + saved-route sync need network**.

### Route deviation / GPS / voice / emergency

- **`useGeolocation`** (`watchPosition`, permission tracking). **`useRouteDeviation`** haversine + segment distance, 200m threshold. **`RouteDeviationAlert`.** **`ProximityAlert`.** **`simulatedDeviation` / `Simulate`.** **`useSpeech`** Web Speech API. **`EmergencyPanel`** quick-dial `112`,`100`,`108`,`103`,`1033`. **`DeadZoneAlert`** (real-dead-zone auto + **Simulate** labelled) + **Journey Prep** (cache route, **WhatsApp draft** share — *not* automatic live-location sending; user must send), **offline map download**. 

### Convoy (demo only)

**`ConvoyPanel`.** **Not real.** Sample members, no real device pairing / live location / mesh networking / hotspot control. No backend. **Clearly labelled demo.** `Sync Mesh` returns a demo response. Invite link/code is not functional.

### Gamification (local, not verified)

**`gamificationService`.** Points start at **0**; +10 report / +5 upvote (local). **No seeded points.** **No cross-user leaderboard backend**; `LEADERBOARD_COMMUNITY` is empty; only current user. Badges computed locally. Synced best-effort to `/api/gamification`. **Not verified.**

### Theming / i18n / mobile

**`ThemeContext`** dark/light. **`useLanguage`** English/Telugu/Hindi (`translations`, `getLocalizedLocationName`, `localizeLocationText`; per-string fallback to English/key). **`usePWAInstall`.** Responsive desktop + mobile bottom sheet. `ErrorBoundary`. 

### Journey types

`JourneyPurpose`: `Daily Commute`, `Business`, `Road Trip`, `Delivery`, `Emergency`, `Custom`. (Journey type is stored/saved but **does not currently change route scoring**.)

---

## What is real vs. estimated

| Item | Real | Estimated / synthetic | Labelled |
|---|---|---|---|
| Road geometry | OSRM real roads (`fastest`) | synthetic fallback line; `connectivity`/`emergency` offsets; `telanganaSignalData` | `dataSource` |
| distance / duration | — | straight-line + scaling; `/40 km/h` | shown as estimate |
| cell towers | OpenCelliD real towers | — | `Based on tower data` / `towerCount` only when `opencellid` |
| `signalStrength`/`routeHealth`/`confidenceScore` | — | nearest-tower model **or** synthetic regional model + accuracy blend | `dataSource`, "Est. Coverage" |
| `deadZones` | no tower within 2km (real mode) | synthetic (predicted) | shown as detected/estimated |
| `bestProvider` | — | heuristic | not measured ranking |
| weather | OWM / Open-Meteo | synthetic fallback | not a guarantee |
| POIs | Overpass results merged with static list | static list not verified live businesses | no fabricated `rating`/`amenities` |
| prediction accuracy | recorded user feedback | none (0/no-data) | not independently verified |
| journey analytics | recorded real route values | `deadZoneMins` = predicted `expectedDurationMins` | recorded |
| community reports | user-submitted | none seeded | unverified crowdsourced |
| convoy | — | **demo sample data** | clearly labelled |
| gamification | local actions | none seeded; no backend | not verified |
| emergency numbers | real public numbers | — | verify locally |
| location | GPS / typed / pinned | **never fabricated** | — |

**No fabricated content:** no invented location, no seeded community users, no seeded leaderboard, no seeded accuracy/journey baselines, no fake `rating`/`amenities`, no fake `towerCount`, no fabricated offline size, no fake convoy members presented as real, no claims of live measured signal or guaranteed 5G.

---

## Fallbacks

| Concern | Primary | Fallback |
|---|---|---|
| Database | MongoDB (`MONGODB_URI`) | in-memory, empty (no seeds); same API shape; not persisted; `timestamps` |
| Routing | OSRM public demo | synthetic fallback line + synthetic scoring; `dataSource:'predicted'` |
| Tower data | OpenCelliD | `dataSource:'predicted'`; no real towers |
| Weather | OpenWeatherMap → `/api/weather` → Open-Meteo | synthetic clear/seasonal fallback |
| POIs | Overpass results merged with static Telangana POIs | static entries still contribute when Overpass is unavailable; `[]` if none are in range |
| Saved routes | MongoDB | `localStorage` + in-memory |
| Community | MongoDB | in-memory (empty) |
| Offline | service worker + caches | offline shell, cached route, downloaded tiles |
| Geolocation | browser | error message; app usable without GPS |
| Voice | Web Speech API | no-op when unsupported/muted |

When MongoDB is unset/unreachable, `connectToDatabase()` returns `null` and routes use in-memory; `serverSelectionTimeoutMS=3000`. **In-memory data is lost on restart; not a durable store.**

---

## Technology stack

**Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Leaflet (`@types/leaflet`), `motion`, `lucide-react`, `recharts`, `axios`. **PWA.**
**Backend:** Node, Express 4, TypeScript, `tsx` (dev), `esbuild` (server bundle), `dotenv`.
**Database:** MongoDB + Mongoose 9 (`CommunityReport`, `SavedRoute`, `JourneyFeedback`, `JourneyHistory`, `UserGamification`; 2dsphere on `location` when present); in-memory fallback. `sanitizeMongoUri`.
**External services:** OpenStreetMap tiles, OSRM, OpenCelliD, Overpass, OpenWeatherMap, Open-Meteo, Web Speech API, WhatsApp (`api.whatsapp.com/send` draft).
**Build/test:** `tsc --noEmit`, `vite`, `esbuild`. **No test suite** (`npm run lint` is type-check only).

---

## Environment variables

Copy `.env.example` → `.env`. **Never commit `.env`.** `dotenv/config` loads `.env`; it does **not** override already-set process env. `VITE_*` are also exposed to the browser by Vite. **Server-held keys are used server-side; no caller-supplied key is trusted.**

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PORT` | no | `3000` | HTTP port |
| `NODE_ENV` | no | — | `production` serves `dist`; `npm start` auto-detects production; **not required in `.env`** |
| `MONGODB_URI` | no | in-memory | `mongodb://` or `mongodb+srv://`; credentials percent-encoded by `sanitizeMongoUri`; unset→in-memory. Example shape only in docs; **no real credentials** |
| `VITE_OPENCELLID_KEY` | no | — | OpenCelliD key (browser + server proxy fallback). Register at opencellid.org (free tier; rate-limited). See `OPEN_CELL_ID_SETUP.md`. Without it → `dataSource:'predicted'`. `VITE_` values are visible in the browser; the proxy avoids CORS but does **not** make a public key secret |
| `OPENCELLID_KEY` | no | — | server-only OpenCelliD key (preferred server-side; checked before `VITE_OPENCELLID_KEY`) |
| `OPENWEATHERMAP_API_KEY` | no | — | OpenWeatherMap. Without it → Open-Meteo → synthetic |
| `VITE_OPENWEATHERMAP_API_KEY` | no | — | browser fallback for OpenWeatherMap |

---

## HTTP API

All `POST` bodies are JSON. `Content-Type: application/json`. **No auth.** `GET` returns JSON; fallback shapes match persisted shapes (`_id` vs `id` normalized by frontend where applicable).

| Method | Path | Body / Query | Notes |
|---|---|---|---|
| GET | `/api/health` | — | `{status:'ok', environment}` |
| GET | `/api/reports` | — | community reports, newest first |
| POST | `/api/reports` | `{userId?,userName?,locationName,signalStatus,description,coordinates?}` | `locationName`,`signalStatus`,`description` required; `signalStatus ∈ {Strong,Weak,Dead,None,Slow,Good}`; `coordinates` optional `[lng,lat]`, validated, **never defaulted**; `votes=1`, `votedUserIds=[user]`. 400 on missing/invalid |
| POST | `/api/reports/:id/vote` | `{userId?}` | toggle upvote; `votes≥0`; 404 if not found |
| GET | `/api/routes` | — | saved routes, newest first |
| POST | `/api/routes` | `{userId?,name,start,end,coordinates,signalStrength?,duration?,distance?}` | `name`,`start`,`end`,`coordinates` required; `??` defaults `80/30/15` (0 allowed); `start`/`end` `{name,lat,lng}` |
| DELETE | `/api/routes/:id` | — | removes from DB + memory; `{success:true}` |
| GET | `/api/celltowers` | `minLon,minLat,maxLon,maxLat` | OpenCelliD proxy; server key only; `key` query **not** accepted; 400 if no server key |
| GET | `/api/weather` | `lat,lng` | OWM→Open-Meteo→synthetic; 400 if no `lat`/`lng` |
| GET | `/api/feedback` | — | recorded feedback, newest first, limit 50; `[]` |
| POST | `/api/feedback` | `{routeId,routeName,feedback,predictedScore?,actualSignalNotes?}` | `feedback ∈ {Exactly as predicted,Better than expected,Worse than expected}`; `?? 85` predictedScore; `[]`/201; 400 |
| GET | `/api/gamification` | `userId?` | default `user-local-operator`; `points:0` baseline; no seeded badges |
| POST | `/api/gamification` | `{userId?,points,reportsCount,upvotesCount,badges,reportedCities}` | `findOneAndUpdate` upsert `$set`; (sends defined fields) |
| GET | `/api/journeys` | — | newest first, limit 30; `[]` |
| POST | `/api/journeys` | `{routeId,routeName,distanceKm?,durationMins?,deadZoneMins?,carrier?,avgSignalPercent?}` | `carrier ∈ {Jio,Airtel,Vi,BSNL}` `?? Jio`; `??` numeric defaults `10/20/0/85`; `userId=user-local-operator`; real route values from client; **not independently measured** |
| `*` | SPA | — | production serves `dist/index.html`; API routes above |

---

## Project structure

```
ConnectPath/
├── public/                 icon.svg, manifest.json, pwa-*.png, apple-touch-icon.png, sw.js
├── scripts/                generate-icons.cjs (PNG icon generator; `node scripts/generate-icons.cjs`)
├── src/
│   ├── App.tsx             main app state, route calc, map, panels, offline resume, deviation, voice
│   ├── main.tsx            React root, StrictMode, ThemeProvider, ErrorBoundary, service-worker register
│   ├── types.ts            JourneyPurpose, LocationData, RouteOption, Weather*, POI, JourneyFeedback, AccuracyStats, UserGamificationState, JourneyRecord, SavedPath
│   ├── index.css
│   ├── components/         Button, Card, Header, MapCanvas, SearchPanel, RouteResults, ConnectivityTimeline,
│   │                       DeadZoneAlert, CommunityReports, ConvoyPanel, EmergencyPanel, ProximityAlert,
│   │                       RouteDeviationAlert, CachedRouteModal, SavedPathsList, JourneyFeedbackModal,
│   │                       PredictionAccuracy, UserAnalytics, SettingsModal, PWAInstallButton, RestStopsModal,
│   │                       ConfidenceBadge, ErrorBoundary
│   ├── contexts/           ThemeContext.tsx
│   ├── hooks/              useGeolocation, useRouteDeviation, useSpeech, usePWAInstall, useLanguage
│   ├── data/               presets.ts (Telangana preset locations)
│   ├── lib/
│   │   ├── routingService.ts       getThemedRoutes, fetchOSRMRoute, enrichRoutes
│   │   ├── cellTowerService.ts     OpenCelliD proxy, calculateSignalStrength, findDeadZones, haversine
│   │   ├── weatherService.ts       getRouteWeather, adjustHealthScoreForWeather, synthetic fallback
│   │   ├── pointsOfInterestService.ts  Overpass + merged static POIs, getRecommendedStops
│   │   ├── telanganaSignalData.ts  synthetic Telangana route model (dataSource:'predicted')
│   │   ├── telanganaLocations.ts / indiaLocations.ts / themedLocationNames.ts  place names + coords + i18n names
│   │   ├── offlineCache.ts         cached route + saved paths + formatting
│   │   ├── offlineTileService.ts   OSM tile download → CacheStorage + IndexedDB
│   │   ├── feedbackService.ts      feedback + accuracy + journeys (no seeds)
│   │   ├── gamificationService.ts  local points/badges (no seeded leaderboard)
│   │   ├── mongodb.ts              sanitizeMongoUri + cached connect + in-memory
│   │   ├── translations.ts         en/te/hi
│   │   └── mockData.ts             CommunityReport type only (no synthetic data)
│   └── models/                 Mongoose schemas
├── server.ts                   Express + dotenv + Vite middleware + in-memory fallback + API
├── .env.example
├── OPEN_CELL_ID_SETUP.md
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

(`dist/`, `node_modules/`, `.env`, lockfiles not committed; `.gitignore`. `bun.lock` present; `npm` used for verification.)

---

## Known limitations

- **Prototype; not safe for emergency or safety-critical navigation.** Signal/connectivity, distance, time, weather, POIs, and prediction accuracy are **estimates**; do not rely on them for safety. `EmergencyPanel` provides real public numbers but ConnectPath itself is not emergency software; always keep offline emergency info.
- **No real-time signal measurement.** Nothing measures your actual cellular network during a trip; `signalStrength` etc. are modelled. `ConnectivityTimeline` is schematic.
- **Synthetic route variants & predicted mode.** `connectivity`/`emergency` are offsets of real OSRM, not separately routed real roads; `dataSource:'predicted'` uses synthetic scoring; OSRM/OpenCelliD/Overpass/weather fallbacks are synthetic. When `dataSource:'predicted'`, numbers are **not** measured.
- **No authentication / authorization.** Community posts, voting, saved routes, gamification, feedback, journeys are not tied to a verified user; `userId` is client-supplied; anyone can read/write. Not multi-user safe. CORS not configured. No rate limiting. The JSON body parser has a 1 MB limit; `/api/reports` trims and truncates `locationName` to 200 characters and `description` to 1,000. Other routes validate their own required fields but have no comparable shared field-length cap. No HTML sanitization beyond React. Persisted shapes vary DB vs in-memory.
- **No real convoy.** `ConvoyPanel` is a labelled **demo** with sample data; no pairing/live location/mesh.
- **`Send Live Location` is a WhatsApp draft**, not automatic live-location sharing; user reviews + sends; no location coordinates injected by ConnectPath.
- **No cross-user gamification/leaderboard backend; no seeded points.** No `Web Push`. No offline sync queue. 
- **`JourneyPurpose` doesn't affect scoring.** `route.elevations` unused. `OPENCELLID` `radio` captured but not used to claim 5G. `emergencySafetyRating`/`bestProvider` heuristic. `confidenceScore` not a guarantee. `accuracy` not independently verified. `recommendedStops`/`POI` fallback not verified. `telanganaSignalData` synthetic. `translations` partial (fallback English). `VITE_*` keys are public to browser. `dotenv` doesn't override existing env. `GET /api/gamification` creates a record when using MongoDB (side effect). `app.get('*')` Express 4. 
- **Requires network for real routing/weather/towers/POIs**; offline uses synthetic + cached. `npm start` needs `npm run build` first. `npm run lint` type-check only; **no test suite.** Large JS bundle (>500 kB) note. Windows `clean` uses Node; `npm start` doesn't set `NODE_ENV` itself but auto-detects.

---

## OpenCelliD setup

See [OPEN_CELL_ID_SETUP.md](./OPEN_CELL_ID_SETUP.md). Set `VITE_OPENCELLID_KEY` (and optionally server-only `OPENCELLID_KEY`). Without a key or on error, routes are `dataSource:'predicted'`. Tower data is cached 24h; rate limits respected. `GET /api/celltowers` uses server keys; no `key` query; no key logged. 

---

## Privacy & security

- Location is used for routing/weather/towers/POIs; not sent anywhere beyond those services; not persisted by ConnectPath beyond saved routes you create; community reports store only what you submit + optional `[lng,lat]`. **No auth.** 
- API keys belong in `.env`, never committed; `.gitignore` excludes `.env*` (not `.env.example`). `VITE_*` keys are exposed to the browser; `OPENCELLID_KEY`/`OPENWEATHERMAP_API_KEY`/`MONGODB_URI` are server-side. **Nothing fabricated is presented as verified.** 
- `dotenv/config`; `sanitizeMongoUri`. 

---

## License

Academic / educational prototype. No warranty. Verify all real-world data independently.
