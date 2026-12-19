# CloudSpend Postman Collection

Complete Postman collection and environment template for testing all **CloudSpend** backend REST endpoints (`/health` and `/api/v1/*`).

---

## Files

- [`CloudSpend.postman_collection.json`](./CloudSpend.postman_collection.json) — Complete collection organized into 7 folders with automated Postman test scripts.
- [`CloudSpend.postman_environment.json`](./CloudSpend.postman_environment.json) — Environment template (`BASE_URL`, `CLERK_TOKEN`, `SECONDARY_CLERK_TOKEN`, `IMPORT_ID`, `BUDGET_ID`).

---

## 1. Import into Postman

1. Open **Postman**.
2. Click **Import** (top-left).
3. Select both:
   - `postman/CloudSpend.postman_collection.json`
   - `postman/CloudSpend.postman_environment.json`
4. In the top-right environment dropdown, select **CloudSpend Local Environment**.

---

## 2. Configure Environment Variables

| Variable | Default / Example | Required | Description |
|---|---|---|---|
| `BASE_URL` | `http://localhost:5000` | Yes | Backend Express server base URL (without `/api/v1`) |
| `CLERK_TOKEN` | *(empty)* | Yes (for `/api/v1/*`) | Clerk session JWT for User A |
| `SECONDARY_CLERK_TOKEN` | *(empty)* | Optional | Clerk session JWT for User B (for cross-user isolation test) |
| `IMPORT_ID` | *(auto-set)* | Auto | Set automatically by `Import Billing CSV into MongoDB` |
| `BUDGET_ID` | *(auto-set)* | Auto | Set automatically by `Create Monthly Environment Budget` |

### How to Obtain a Clerk Session Token (`CLERK_TOKEN`)

1. Start the backend (`cd cloudspend-backend && npm run dev`) and frontend (`cd cloudspend-frontend && npm run dev`).
2. Open `http://localhost:5173` and sign in via Clerk.
3. Open Browser DevTools (`F12`) → **Network** tab → trigger any API call (e.g., refresh Dashboard).
4. Click a request to `/api/v1/...`, inspect the **Request Headers**, and copy the JWT after `Authorization: Bearer `.
5. Paste the JWT into `CLERK_TOKEN` in **CloudSpend Local Environment** and save.

> **Note:** Clerk session tokens are short-lived (~60 seconds by default). If you see `401 UNAUTHORIZED` during testing, copy a fresh token from DevTools (or use Clerk's `window.Clerk.session.getToken()` in the browser console).

---

## 3. Recommended Execution Order

Run folders in order **01 → 07** (or use **Run collection** in Postman):

1. **01. Health & Authentication**
   - `Health Check (Public)` — confirms backend + MongoDB Atlas connectivity.
   - `Reject Missing Clerk Token (401)` & `Reject Invalid Clerk Token (401)` — negative auth checks.
2. **02. Billing & CSV Ingestion**
   - In `Preview Billing CSV` and `Import Billing CSV`, ensure the `file` field points to `cloudspend-backend/tests/fixtures/focus_anomaly_demo.csv` (or `focus_sample.csv`).
   - `Import Billing CSV into MongoDB` automatically saves `IMPORT_ID`.
   - `Re-Import Duplicate Billing CSV` verifies deduplication (`insertedRows === 0`, `duplicateRows > 0`).
3. **03. Cost Analytics**
   - Verifies `service`, `project`, `environment`, and `day` groupings plus invalid `groupBy` validation (`400`).
4. **04. Anomaly Detection**
   - Detects the `2024-09-24` EC2 spike from `focus_anomaly_demo.csv`.
5. **05. Budgets**
   - `Create Monthly Environment Budget` saves `BUDGET_ID`, `List Budgets` checks threshold status, and `Delete Created Budget` cleans up `BUDGET_ID`.
6. **06. AI Explanations & Ask CloudSpend**
   - Tests `POST /api/v1/ai/explain-anomaly` and all 6 `POST /api/v1/ai/ask` preset questions (plus negative validation checks).
7. **07. Cleanup & Cross-User Isolation**
   - Tests cross-user deletion rejection (`404` / `401`) and deletes `IMPORT_ID`.

---

## 4. Frontend Route → Backend API Mapping

| Frontend Route | Page | Backend Endpoints Used |
|---|---|---|
| `/sign-in/*`, `/sign-up/*` | `AuthPage` | Clerk Hosted Auth API |
| `/` | `DashboardPage` | `GET /api/v1/analytics/summary?groupBy=service\|project\|environment`, `GET /api/v1/anomalies`, `GET /api/v1/budgets` |
| `/upload` | `UploadPage` | `POST /api/v1/billing/preview`, `POST /api/v1/billing/import`, `GET /api/v1/billing/imports`, `DELETE /api/v1/billing/imports/:id` |
| `/analytics` | `AnalyticsPage` | `GET /api/v1/analytics/summary`, `GET /api/v1/billing/records` |
| `/anomalies` | `AnomaliesPage` | `GET /api/v1/anomalies`, `POST /api/v1/ai/explain-anomaly` |
| `/budgets` | `BudgetsPage` | `GET /api/v1/budgets`, `POST /api/v1/budgets`, `DELETE /api/v1/budgets/:id` |
| `/ask` | `AskPage` | `POST /api/v1/ai/ask` |
