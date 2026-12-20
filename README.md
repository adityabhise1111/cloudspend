# CloudSpend

**CloudSpend** is a full-stack cloud cost intelligence and FinOps web application inspired by Juno. It helps developers and small engineering teams turn raw FOCUS-formatted cloud billing CSV exports into actionable spending breakdowns, Median/MAD anomaly detections, period-over-period cost driver attributions, monthly budgets, what-if savings simulations, and AI-assisted explanations—without requiring a live AWS account connection.

---

## Problem Statement

Cloud billing exports contain thousands of granular usage records with inconsistent JSON tags, multi-cloud service names, and negative credit/adjustment lines. Understanding where money is going—and spotting sudden cost spikes—normally requires manually filtering spreadsheets, grouping by service or tag, comparing periods, and hunting for the underlying resources. CloudSpend automates this entire workflow end-to-end.

---
## Demonstration & Links

[![CloudSpend Demo](https://img.youtube.com/vi/c7E870EdZqA/maxresdefault.jpg)](https://www.youtube.com/watch?v=c7E870EdZqA)

- **Live Application (Vercel):** https://cloudspend-iota.vercel.app/
- **Demo Video (YouTube):** https://www.youtube.com/watch?v=c7E870EdZqA
- **GitHub Repository:** https://github.com/adityabhise1111/cloudspend
- **Backend Service URL (Render):** https://cloudspend-backend.onrender.com *(requires production `MONGODB_URI`, `CLERK_SECRET_KEY`, and `CORS_ORIGINS` configured in Render Environment)*
- **Sample Datasets:**
  - `cloudspend-backend/tests/fixtures/aws-cur/focus_sample.csv` (1,000 multi-cloud FOCUS rows, `2024-09`, `USD`, 13 negative credit rows, JSON tags)
  - `cloudspend-backend/tests/fixtures/focus_anomaly_demo.csv` (30 FOCUS rows across `2024-08` and `2024-09` with a `2024-09-24` EC2 GPU burst spike)

### Main Demonstration Workflow
1. Sign in via Clerk at `/sign-in`.
2. Open **Upload CSV** (`/upload`) and upload `cloudspend-backend/tests/fixtures/focus_anomaly_demo.csv` (or `focus_sample.csv`).
3. Inspect the detected FOCUS schema, period, currency totals, validation warnings, and preview table, then click **Confirm Import**.
4. Open **Dashboard** (`/`) and **Analytics** (`/analytics`) to explore service, project, environment, and daily breakdowns plus the **"What Changed?"** cost driver analysis.
5. Open **Anomalies** (`/anomalies`) to inspect the `2024-09-24` `Amazon Elastic Compute Cloud` spike (baseline vs. actual vs. additional cost), supporting records, and AI explanation.
6. Open **Budgets** (`/budgets`), **Cost Simulator** (`/simulator`), **Ask CloudSpend** (`/ask`), or the bottom-right **Ask AI** floating assistant.

---

## Features & Functionality

- **Clerk Authentication & User Isolation:** Sign-in/sign-up via `@clerk/react` (Core 3) and Clerk Bearer JWT verification (`requireClerkAuth`) on every `/api/v1/*` route. All MongoDB queries and Redis cache keys are scoped to `userId`.
- **Schema-Based CSV Ingestion (`POST /api/v1/billing/preview`, `/import`):**
  - 20 MB Multer memory upload (`csvUpload`) + streaming `csv-parse` parser (`cloudspend-backend/src/utils/csvParser.ts`) with 1,000-record batch inserts.
  - Detects FOCUS headers (`BilledCost`, `BillingCurrency`, `ServiceName`, `ChargePeriodStart`) and structurally supports native AWS CUR headers.
  - Preserves negative costs (credits/adjustments), keeps currencies separated, normalizes JSON `Tags` (`project`/`application`, `environment`/`env`, `business_unit`) with an explicit `Untagged` fallback, and deduplicates via stable `Id` or deterministic field fingerprint + occurrence counter.
  - Import history listing and transactional import deletion (`DELETE /api/v1/billing/imports/:id`).
- **Cost Analytics & Cost Driver Analysis (`/analytics`, `GET /api/v1/analytics/summary`, `/cost-drivers`):**
  - MongoDB aggregation pipelines grouped by `service`, `project`, `environment`, or `day`, defaulting to the latest month in the user's imported dataset with automatic previous-period comparison.
  - **"What Changed?"** Cost Driver Analysis comparing current vs. previous periods across `service`, `resourceId`, `project`, `environment`, `region`, and `provider`, including `service` → `resourceId` drill-down.
  - Paginated billing records explorer (`GET /api/v1/billing/records`).
- **Median / MAD Anomaly Detection (`/anomalies`, `GET /api/v1/anomalies`):**
  - Deterministic detection in `cloudspend-backend/src/services/anomaly.service.ts` using a 14-day historical window, minimum 7 observed days, `≥ 1.5x` baseline (and `baseline + 2 * MAD`), `≥ $5` additional cost, and exclusion of the latest dataset date, paired with top supporting billing records.
- **Monthly Budget Management (`/budgets`, `POST/GET/DELETE /api/v1/budgets`):**
  - Supports `overall`, `service`, `project`, and `environment` scopes, defaulting to the latest imported billing month, with `ok` (<80%), `warning` (≥80%), and `exceeded` (≥100%) threshold statuses.
- **What-If Cost Simulator (`/simulator`):**
  - Interactive frontend simulator (`cloudspend-frontend/src/pages/SimulatorPage.tsx` & `src/utils/simulator.ts`) supporting **Percentage Reduction**, **Environment Shutdown** (weekly hours & affected spend %), and **Commitment Discount** assumptions against real API baselines (negative credits excluded from reducible spend).
- **AI Copilot & Floating Assistant (`/anomalies`, `/ask`, and all authenticated pages):**
  - `POST /api/v1/ai/explain-anomaly`, `POST /api/v1/ai/ask` (6 preset questions), and `POST /api/v1/ai/chat` (`FloatingChatWidget.tsx` in `AppLayout.tsx`).
  - MongoDB calculations always execute first; the OpenAI-compatible LLM (`OpenRouter` via `cloudspend-backend/src/utils/llmClient.ts`, 12s timeout) summarizes verified metrics with automatic deterministic fallback if unavailable.
- **Upstash Redis Caching & Rate Limiting (`cloudspend-backend/src/lib/redis.ts`):**
  - Caches analytics, cost drivers, anomalies, and budgets (300s TTL) with O(1) per-user version invalidation (`cs:ver:<userId>`) on CSV import/delete and budget mutations.
  - Sliding-window rate limiting on `/api/v1/ai/*` via `@upstash/ratelimit` (with automatic in-memory fallback when Redis is unconfigured).
- **Responsive Light/Dark Mode:** Persistent theme toggle (`ThemeToggle.tsx`) across all pages.

---

## Technologies Used

| Layer | Stack |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, TanStack React Query, Recharts, Axios, Lucide Icons, `@clerk/react` (Core 3) |
| **Backend** | Node.js, Express 5, TypeScript, Mongoose (MongoDB Atlas), `@clerk/express`, Zod, Multer, `csv-parse`, `@upstash/redis`, `@upstash/ratelimit`, `express-rate-limit`, Helmet, CORS |
| **AI Provider** | OpenAI-compatible REST client (OpenRouter / NVIDIA API) with deterministic template fallback |
| **Testing & QA** | Vitest, Supertest, ESLint, Postman Collection, k6 smoke script |
| **Deployment** | Vercel (Frontend), Render (Backend), MongoDB Atlas (Database), Upstash (Redis), Clerk (Auth) |

---

## Repository Layout & Architecture

This is **one Git repository with two independent application folders** communicating exclusively via REST (`/api/v1`):

```text
cloudspend/
|-- cloudspend-frontend/          # React + Vite + TypeScript (Vercel)
|   |-- src/
|   |   |-- components/           # AppLayout, FloatingChatWidget, Primitives, ProtectedRoute, ThemeToggle
|   |   |-- config/               # api.ts (Axios + Clerk Bearer token)
|   |   |-- pages/                # Dashboard, Upload, Analytics, Anomalies, Budgets, Simulator, Ask, Auth
|   |   |-- types/                # api.ts
|   |   `-- utils/                # format.ts, simulator.ts
|   `-- tests/                    # simulator.test.ts
|-- cloudspend-backend/           # Express + TypeScript (Render)
|   |-- src/
|   |   |-- config/               # env.ts (Zod validation), cors.ts
|   |   |-- controllers/          # billing, analytics, anomaly, budget, ai
|   |   |-- db/                   # db.ts (Mongoose Atlas connection)
|   |   |-- lib/                  # redis.ts (Upstash Redis + Ratelimit)
|   |   |-- middlewares/          # auth, error, upload, validate
|   |   |-- model/                # import, billingRecord, budget
|   |   |-- routes/               # billing, analytics, anomaly, budget, ai
|   |   |-- services/             # billing, analytics, costDriver, anomaly, budget, ai
|   |   `-- utils/                # apiResponse, csvParser, datePeriod, llmClient
|   `-- tests/                    # Unit, integration (Supertest + Atlas), fixtures, k6
|-- postman/                      # CloudSpend.postman_collection.json, environment, README
|-- apis.md                       # Full REST API & frontend route reference
`-- README.md
```

```text
[React + Vite + Clerk]  --(Bearer Token + REST /api/v1)-->  [Express + TypeScript + Clerk Auth]
                                                                 |-- CSV Stream Parser (csv-parse)
                                                                 |-- MongoDB Atlas (Mongoose Aggregations)
                                                                 |-- Upstash Redis (Cache + AI Rate Limit)
                                                                 |-- Median/MAD Anomaly & Cost Driver Engines
                                                                 `-- Optional OpenAI-Compatible AI + Fallback
```

See [apis.md](./apis.md) for the complete REST API and frontend route reference.

---

## Setup, Environment Variables & Running Locally

### 1. Backend (`cloudspend-backend`)

```bash
cd cloudspend-backend
npm install
cp .env.example .env
```

Configure `cloudspend-backend/.env` (see `cloudspend-backend/.env.example`):

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | No | `development`, `test`, or `production` |
| `PORT` | No | Server port (default `5000`) |
| `CLIENT_URL` / `CORS_ORIGINS` | No | Allowed frontend origin(s), e.g. `http://localhost:5173` |
| `MONGODB_URI` | **Yes** | MongoDB Atlas connection string |
| `CLERK_SECRET_KEY` | **Yes** | Clerk Backend secret key |
| `CLERK_PUBLISHABLE_KEY` | No | Clerk publishable key |
| `MAX_FILE_SIZE_MB` | No | Max CSV upload size in MB (default `20`) |
| `AI_PROVIDER` / `AI_BASE_URL` / `AI_MODEL` | No | OpenAI-compatible provider config (e.g. `openrouter`, `https://openrouter.ai/api/v1`, `openrouter/free`) |
| `AI_API_KEY` | No | Optional LLM API key (falls back to deterministic templates if omitted) |
| `AI_RATE_LIMIT` | No | Max AI requests per user per minute (default `20`) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | No | Optional Upstash Redis REST credentials (falls back gracefully if omitted) |

Run the backend dev server:

```bash
npm run dev
```

### 2. Frontend (`cloudspend-frontend`)

```bash
cd cloudspend-frontend
npm install
cp .env.example .env
```

Configure `cloudspend-frontend/.env` (see `cloudspend-frontend/.env.example`):

| Variable | Required | Description |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | **Yes** | Clerk publishable key for React |
| `VITE_API_URL` | **Yes** | Backend base URL (e.g. `http://localhost:5000` or `http://localhost:5000/api/v1`) |

Run the frontend dev server:

```bash
npm run dev
```

Open `http://localhost:5173`.

---



## Testing Instructions

### Backend Tests, Typecheck & Build
```bash
cd cloudspend-backend
npm run typecheck
npm run build
npm test
```
Runs 4 Vitest suites (`csvIngestion.test.ts`, `anomalyAlgorithm.test.ts`, `costDriver.test.ts`, and `api.integration.test.ts` using Supertest against MongoDB with mocked Clerk `verifyToken` test tokens).

### Frontend Build, Lint & Simulator Tests
```bash
cd cloudspend-frontend
npm run build
npm run lint
```
```bash
# Run What-If Simulator unit tests using Vitest
./cloudspend-backend/node_modules/.bin/vitest.cmd run cloudspend-frontend/tests/simulator.test.ts
```

### Postman & k6
- **Postman:** Import `postman/CloudSpend.postman_collection.json` and `postman/CloudSpend.postman_environment.json`. See [postman/README.md](./postman/README.md) for setup and token instructions.
- **k6 Smoke Test:** `k6 run -e BASE_URL=http://localhost:5000 -e CLERK_TOKEN=<token> cloudspend-backend/tests/k6/smoke.js`

---

## Known Limitations

- **Deduplication without stable IDs:** When a CSV provides a stable `Id` column (as in FOCUS), records are deduplicated by `{ userId, dedupeKey }`. For exports without stable IDs, CloudSpend uses a deterministic field fingerprint with an intra-file occurrence counter (`:occ:<n>`); indistinguishable records across overlapping partial exports cannot always be perfectly deduplicated without a stable source identifier.
- **Native AWS CUR:** `focus_sample.csv` is FOCUS-formatted data. Native AWS CUR headers are structurally mapped in `cloudspend-backend/src/utils/csvParser.ts` (`normalizeAwsCurRow`), but have not yet been verified against a real native AWS CUR export fixture.
- **AI Provider:** AI explanations and chat are optional and strictly summarize verified backend calculations. If no AI key is configured or the provider times out (>12s), CloudSpend falls back to deterministic template responses.
- **Live Cloud Hosting:** Production deployment requires configuring secret environment variables (`MONGODB_URI`, `CLERK_SECRET_KEY`, `UPSTASH_REDIS_REST_*`, `CORS_ORIGINS`) in Render and importing `cloudspend-frontend` on Vercel with `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_URL`.

---

## AI Development Experience — Code0

During development, **Code0** was used for four focused planning and debugging activities. Below is an accurate record of what Code0 assisted with versus what was independently verified or implemented.

### 1. Project Planning and Architecture
- **Problem / Task:** Translating CloudSpend's requirements into a realistic, 72-hour implementation roadmap without overengineering the repository or coupling frontend and backend builds.
- **How Code0 Assisted:** Created and revised the structured seven-phase implementation plan (covering infrastructure, CSV ingestion, analytics/anomalies, frontend integration, AI explanations, testing, and submission).
- **Technical Approach:** Corrected the repository layout to a single Git repository with two independent application folders (`cloudspend-frontend/` and `cloudspend-backend/`) communicating strictly over `/api/v1` REST endpoints, and finalized FOCUS CSV canonical field mappings (`BilledCost`, `BillingCurrency`, `ServiceName`, `ChargePeriodStart`, `Tags`, `Id`), Clerk Bearer auth, MongoDB Atlas models, and testing/deployment milestones.
- **Independently Reviewed & Verified:** Inspected `cloudspend-backend/tests/fixtures/aws-cur/focus_sample.csv` (44 columns, 1,000 rows, USD, 13 negative credit rows, JSON `Tags`) and verified existing `.env` variable names before starting implementation.
- **Final Outcome:** Adopted the seven-phase plan as the blueprint for building the full backend and frontend; later simplified the backend directory layout (`routes/`, `controllers/`, `services/`, `model/`, `middlewares/`) for clarity.

### 2. CSV Upload API Debugging
- **Problem / Task:** Encountered a `400 FILE_REQUIRED` error (`"Please upload a CSV file in the \"file\" field"`) when testing `POST /api/v1/billing/preview` in Postman.
- **How Code0 Assisted:** Inspected the Express route (`cloudspend-backend/src/routes/billing.routes.ts`), Multer upload middleware (`cloudspend-backend/src/middlewares/upload.middleware.ts`), controller (`previewCsvController` in `cloudspend-backend/src/controllers/billing.controller.ts`), and integration tests (`cloudspend-backend/tests/api.integration.test.ts`).
- **Technical Approach:** Traced the failure to `csvUpload.single('file')` expecting a multipart file under the exact key `file` (`req.file`), and identified that Postman `form-data` misconfiguration (using `Text` instead of `File` or manually overriding the `Content-Type` header without the multipart boundary) prevents Multer from populating `req.file`.
- **Independently Reviewed & Verified:** Verified `csvUpload.single('file')` in `billing.routes.ts`, the `.csv` extension/MIME filter in `upload.middleware.ts`, and `Supertest` `.attach('file', csvPath)` in `api.integration.test.ts`.
- **Final Outcome:** Resolved the Postman upload issue without altering backend security or validation by selecting **File** on the `file` key and letting Postman auto-generate the `multipart/form-data` boundary.

### 3. Clerk Authentication Debugging
- **Problem / Task:** Encountered frequent `401 UNAUTHORIZED` responses caused by session token expiration while testing protected `/api/v1/*` endpoints in Postman.
- **How Code0 Assisted:** Inspected the backend Clerk middleware (`requireClerkAuth` using `verifyToken` in `cloudspend-backend/src/middlewares/auth.middleware.ts`) and the frontend API client (`useApiClient` in `cloudspend-frontend/src/config/api.ts`).
- **Technical Approach:** Explained that Clerk session JWTs are intentionally short-lived (~60 seconds by default) and are automatically refreshed in the browser via Clerk's `useAuth().getToken()`. Recommended retrieving fresh tokens via `getToken()` for manual API testing rather than disabling `requireClerkAuth` or extending token lifetimes insecurely.
- **Independently Reviewed & Verified:** Confirmed `requireClerkAuth` verifies Bearer tokens via `@clerk/express` `verifyToken` on every protected router (`billing`, `analytics`, `anomalies`, `budgets`, `ai`) and documented the token retrieval workflow in `postman/README.md`.
- **Final Outcome:** Preserved strict Clerk authentication across all protected endpoints and documented how to refresh `CLERK_TOKEN` during Postman testing.

### 4. Floating AI Chatbot Planning
- **Problem / Task:** Planning a floating conversational AI assistant available across all authenticated screens to answer free-text spending questions accurately without hallucinating numbers or using RAG.
- **How Code0 Assisted:** Analyzed the existing AI architecture (`cloudspend-backend/src/routes/ai.routes.ts`, `cloudspend-backend/src/services/ai.service.ts`, `cloudspend-backend/src/utils/llmClient.ts`, and `cloudspend-frontend/src/components/AppLayout.tsx`) and drafted an implementation plan covering `POST /api/v1/ai/chat`, user-scoped MongoDB spend context, rate limiting, `FloatingChatWidget.tsx`, and tests.
- **Technical Approach:** Designed a verified Spend Snapshot pattern—aggregating `getAnalyticsSummary`, `getAnomaliesForUser`, `listBudgetsWithStatus`, and `listUserImports` on the backend before calling the OpenAI-compatible LLM with conversation history and deterministic fallback.
- **Independently Reviewed & Verified:** Reviewed and approved Code0's plan. Code0's own execution was **blocked** because its working branch contained incomplete application source files.
- **Final Outcome:** Code0 contributed the **planning** for this feature only; the actual implementation of `POST /api/v1/ai/chat` (`chatController`, `chatWithSpendAssistant`), `FloatingChatWidget.tsx`, and its integration tests was completed directly on the main codebase after verifying the plan.
