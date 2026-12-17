# CopsHub (Critical Ops Tracker) — Project Documentation

> Comprehensive overview of the CopsHub (`copshub.in`) architecture, tech stack, hosting, CI/CD pipeline, database, background workers, frontend routes, and current state.

---

## 1. Overview

**CopsHub** (also referred to as **C-Ops Tracker**) is a full-stack web application for **Critical Ops** players, clans, and content creators. It provides:
- Player statistics tracking, match history, weapon arsenal breakdowns, and personal goals
- Global & regional ranked leaderboards (`global`, `india`, `sea`, `eu`, `na`, `community`, `clans`, `hall-of-fame`)
- Head-to-head player comparison (`/compare`)
- Meta analytics for weapons and maps (`/meta`, `/meta/weapons`, `/meta/maps`)
- Clans directory, clan details, Squads, LFG board, Tournaments, and Season Recaps
- Live Server/Room browser (`/servers`) and Standing Checker (`/tools/standing`)
- **Streamer Studio** (`/studio/*`), **Live Showcase** (`/live/*`), OBS Overlays (`/overlay/*`), and Embeddable Widgets (`/embed/*`)
- **Arena** (`/arena/*` — Predictions, Challenges, Shop)

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, React Router DOM v7, Tailwind CSS v4 (`@tailwindcss/vite`), Motion (`motion`), Lucide React |
| **Build Tool** | Vite 8 (`vite.config.ts`) |
| **Backend** | Node.js 20, Express 4 (`server.ts`), executed via `tsx` |
| **Database** | PostgreSQL (Neon Postgres) with Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`) |
| **Authentication** | Firebase Auth (`firebase` client + `firebase-admin` server middleware in `src/middleware/auth.ts`) |
| **AI / Integrations** | Google Gemini API (`@google/genai`), Critical Ops Public API v2 (`COPS_API_KEY`), Twitch & YouTube Live polling, Telegram & WhatsApp alert dispatchers, Web Push (`web-push` VAPID) |
| **Testing** | Node/tsx unit tests (`src/tests/*.test.ts`), E2E server tests (`tests/e2e/server.e2e.test.ts`), Playwright & Axe-core |

---

## 3. Hosting & Infrastructure

### Cloud Platform
- **Provider:** Google Cloud Platform (GCP)
- **Project ID:** `copshub-in`
- **Service:** Google Cloud Run
- **Region:** `asia-southeast1`
- **Container:** Built from `Dockerfile` (`node:20-alpine`, `npm ci --legacy-peer-deps`, `npm run build`, runs `./node_modules/.bin/tsx server.ts` on port `8080`).

### Environments & Feature Flags
Deployed automatically via `.github/workflows/deploy.yml`:

| Branch | Cloud Run Service | URL / Domain | `VITE_ENABLE_STUDIO` | `VITE_ENABLE_LIVE` | `VITE_ENABLE_ARENA` |
|---|---|---|---|---|---|
| `main` | `copshub` | `https://copshub.in` | `false` | `false` | `false` |
| `dev` | `copshub-dev` | `https://dev.copshub.in` | `true` | `true` | `false` |

### Cloud Run Resource Configuration
- **Ingress:** `--allow-unauthenticated`
- **Scaling:** `--min-instances=0`, `--max-instances=1`
- **Compute:** `--memory=512Mi`, `--cpu=1`, `--port=8080`

### Database Hosting
- **Provider:** Neon Postgres
- **Connection:** Configured via `DATABASE_URL` (pooled) or `SQL_HOST`/`SQL_USER`/`SQL_PASSWORD`/`SQL_DB_NAME` in `src/db/index.ts` (pool max 10, SSL enabled for `DATABASE_URL`).
- **Schema Management:** Drizzle Kit (`src/db/drizzle.config.ts`) pushes `src/db/schema.ts` to Neon during deployment using `PROD_DIRECT_DATABASE_URL` or `DEV_DIRECT_DATABASE_URL`.

---

## 4. CI/CD Pipeline

- **Pre-Merge CI (`.github/workflows/ci.yml`):** Runs on pull requests to `main` and `dev`:
  1. `npm ci --legacy-peer-deps`
  2. `npm run lint` (`tsc --noEmit`)
  3. `npm run test:unit`
  4. `npm run build` (tested with both flags disabled and dev flags enabled)
  5. `npm run test:e2e`
- **Deploy Workflow (`.github/workflows/deploy.yml`):** Runs on push to `main` or `dev`:
  1. Runs the full `test` job above.
  2. Pushes Drizzle schema to Neon (`npx drizzle-kit push --config=src/db/drizzle.config.ts --force`).
  3. Authenticates to GCP via `GCP_SA_KEY` and deploys to Cloud Run (`copshub` or `copshub-dev`).
  4. Runs post-deploy `e2e-qa` against the live service.

---

## 5. Repository Structure

```text
Critical-Ops-Tracker/
├── .github/workflows/
│   ├── ci.yml                  # PR checks (lint, unit, build, e2e)
│   └── deploy.yml              # Push to main/dev -> Neon push + Cloud Run deploy + QA
├── Dockerfile                  # node:20-alpine container, builds Vite & runs server.ts
├── DESIGN.md                   # FleetX Soft-Tactile Dashboard UI design system
├── server.ts                   # Express API server, SSR/SEO meta injection, static serving
├── vite.config.ts              # Vite 8 + React + Tailwind v4 + chunking & asset copy
├── .env.example                # Environment variable template
├── src/
│   ├── App.tsx                 # Main React Router routes & shell
│   ├── main.tsx                # Entry point, SW registration, stale-chunk reload guard
│   ├── components/             # 45+ page & UI view components
│   ├── db/                     # Drizzle schema, connection pool, and domain queries
│   ├── hooks/                  # Custom React hooks
│   ├── lib/                    # Shared helpers (crypto, bot text, formatting, etc.)
│   ├── middleware/             # Firebase Auth & Admin middleware (auth.ts)
│   ├── server/                 # Server-side SEO meta tag injection (seoMeta.ts)
│   ├── worker/                 # Background workers (copsQueue, livePoller, syncEngine)
│   └── tests/                  # Unit tests
└── tests/e2e/                  # End-to-end server tests
```

---

## 6. Backend & Workers

- **Express Server (`server.ts`):** Serves the REST API, handles Firebase-authenticated user/admin routes, serves the built Vite SPA (`dist/`), and injects dynamic SEO meta tags via `src/server/seoMeta.ts`.
- **Database Modules (`src/db/`):** Modularized by domain: `schema.ts`, `users.ts`, `clans.ts`, `community.ts`, `goals.ts`, `liveEvents.ts`, `meta.ts`, `moderation.ts`, `phase0.ts`, `quests.ts`, `ratings.ts`, `seasons.ts`, `shop.ts`, `squads.ts`, `streamers.ts`, `tournaments.ts`, `vault.ts`, `viewerQueue.ts`, `alerts.ts`, `webPush.ts`, `challenges.ts`, `exportAndPublic.ts`.
- **Background Workers (`src/worker/`):**
  - `copsQueue.ts` — Queued Critical Ops API fetching
  - `livePoller.ts` — Twitch/YouTube live stream polling
  - `syncEngine.ts` — Player & leaderboard snapshot synchronization

---

## 7. Frontend Routes (`src/App.tsx`)

- **Core:** `/`, `/p/:copsUserId` (`matches`, `arsenal`, `goals`), `/match/:matchId`, `/compare`, `/servers`, `/tools/standing`
- **Leaderboards:** `/leaderboards` (`global`, `india`, `sea`, `eu`, `na`, `community`, `clans`, `hall-of-fame`)
- **Community & Compete:** `/clans`, `/clan/:clanId`, `/lfg`, `/squads`, `/squad/:slug`, `/tournaments`, `/tournaments/:slug`, `/seasons/:seasonNumber`
- **Meta:** `/meta`, `/meta/weapons`, `/meta/maps`
- **Studio & Live (Flag-gated):** `/studio/*` (`dashboard`, `profile`, `queue`, `overlays`, `vods`, `engagement`, `bot`), `/live`, `/live/:streamerSlug`, `/creators`
- **Arena (Flag-gated):** `/arena` (`predictions`, `challenges`, `shop`)
- **Overlays & Embeds:** `/overlay/:copsUserId`, `/overlay/alerts/:streamerId`, `/overlay/queue/:streamerId`, `/overlay/marathon/:slug`, `/overlay/duel/:slug`, `/overlay/roulette/:streamerId`, `/overlay/gauntlet/:slug`, `/overlay/hype/:streamerId`, `/embed/player/:copsUserId`, `/embed/clan/:clanId`, `/embed/leaderboard`
- **Account, Admin & Info:** `/account`, `/admin`, `/developers`, `/terms`, `/privacy`

---

## 8. Environment Variables (`.env.example`)

- **Core:** `APP_URL`, `DATABASE_URL` / `DIRECT_DATABASE_URL`, `COPS_API_KEY`, `ROOM_CODE_SECRET`
- **Live & Alerts:** `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- **Analytics & Flags:** `VITE_CLARITY_ID`, `VITE_GA_MEASUREMENT_ID`, `VITE_ENABLE_STUDIO`, `VITE_ENABLE_LIVE`, `VITE_ENABLE_ARENA`

---

## 9. Local Development & Testing

```bash
npm install --legacy-peer-deps
npm run dev          # Starts Express + Vite via tsx server.ts
npm run lint         # TypeScript typecheck (tsc --noEmit)
npm run test:unit    # Runs unit test suite
npm run test:e2e     # Runs E2E server tests
npm run build        # Builds production Vite bundle to dist/
```
