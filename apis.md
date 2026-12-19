# CloudSpend — API & Route Reference

Complete reference for all **CloudSpend Backend REST APIs** (`/api/v1`) and **CloudSpend Frontend Routes & API Integrations**.

---

## Table of Contents

1. [Base URLs & Authentication](#1-base-urls--authentication)
2. [Standard Response & Error Envelopes](#2-standard-response--error-envelopes)
3. [Backend REST API Endpoints](#3-backend-rest-api-endpoints)
   - [Health](#31-health)
   - [Billing & CSV Ingestion](#32-billing--csv-ingestion)
   - [Analytics](#33-analytics)
   - [Anomalies](#34-anomalies)
   - [Budgets](#35-budgets)
   - [AI Explanations & Q&A](#36-ai-explanations--qa)
4. [Frontend Routes & Backend Endpoint Mapping](#4-frontend-routes--backend-endpoint-mapping)

---

## 1. Base URLs & Authentication

- **Backend Local Base URL:** `http://localhost:5000`
- **API Prefix:** `/api/v1`
- **Frontend Local URL:** `http://localhost:5173`

### Authentication

All `/api/v1/*` endpoints require a Clerk session JWT in the `Authorization` header:

```http
Authorization: Bearer <Clerk session token>
```

- `GET /health` is the only public endpoint.
- Every user-owned MongoDB query and mutation is strictly scoped to `{ userId: authenticatedUserId }` extracted from the verified Clerk token (`req.userId`). User IDs are never accepted from request bodies or query parameters for authorization.

---

## 2. Standard Response & Error Envelopes

### Success Response

```json
{
  "data": {},
  "meta": {}
}
```

### Error Response

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": []
  }
}
```

### Common Error Codes

| HTTP Status | Code | Description |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Zod request body, query, or params validation failed |
| `400` | `INVALID_FILE_TYPE` | Uploaded file is not a `.csv` |
| `400` | `FILE_REQUIRED` | Missing multipart `file` field |
| `400` | `EMPTY_CSV` | Uploaded CSV has no data rows |
| `400` | `INVALID_CSV` | Malformed CSV stream |
| `400` | `UNSUPPORTED_SCHEMA` | Headers do not match FOCUS or native AWS CUR schemas |
| `400` | `INVALID_ID` | Invalid MongoDB ObjectId |
| `400` | `INVALID_DATE` / `INVALID_DATE_RANGE` / `INVALID_MONTH` | Invalid date or month parameter |
| `401` | `UNAUTHORIZED` | Missing, empty, or invalid Clerk Bearer token |
| `404` | `NOT_FOUND` / `IMPORT_NOT_FOUND` / `BUDGET_NOT_FOUND` | Resource not found or not owned by user |
| `413` | `FILE_TOO_LARGE` | File exceeds `20 MB` limit |
| `429` | `RATE_LIMIT_EXCEEDED` | Exceeded per-user AI rate limit (`AI_RATE_LIMIT` req/min) |
| `500` | `INTERNAL_ERROR` | Unexpected server error |

---

## 3. Backend REST API Endpoints

### 3.1 Health

#### `GET /health`
- **Auth:** Public
- **Accepts:** No parameters
- **Returns (`200 OK`):**

```json
{
  "data": {
    "status": "ok",
    "service": "cloudspend-backend",
    "database": "connected",
    "timestamp": "2026-12-19T08:40:31.573Z"
  },
  "meta": {}
}
```

---

### 3.2 Billing & CSV Ingestion

#### `POST /api/v1/billing/preview`
Validates an uploaded CSV file (`.csv`, max 20 MB), detects its schema (`focus` or `aws_cur`), computes currency-separated totals and warnings, and returns up to 50 normalized preview records without persisting to MongoDB.

- **Auth:** Required (`Bearer <token>`)
- **Accepts:** `multipart/form-data` with field `file` (`.csv`)
- **Returns (`200 OK`):**

```json
{
  "data": {
    "detectedSchema": "focus",
    "sourceCostField": "BilledCost",
    "periodStart": "2024-09-01T00:00:00.000Z",
    "periodEnd": "2024-10-01T00:00:00.000Z",
    "totalRows": 1000,
    "validRows": 1000,
    "rejectedRows": 0,
    "rejectionSample": [],
    "currencySummary": [
      { "currency": "USD", "totalCost": 20.5202, "recordCount": 1000 }
    ],
    "warnings": [
      "13 record(s) contain negative costs (credits or adjustments) and are included in totals."
    ],
    "previewRecords": [
      {
        "usageDate": "2024-09-18T22:00:00.000Z",
        "service": "Amazon Simple Queue Service",
        "usageType": "Requests",
        "resourceId": "arn:...",
        "cost": 0.0000008,
        "currency": "USD",
        "project": "Untagged",
        "environment": "Untagged",
        "businessUnit": "Untagged",
        "region": "US West (Oregon)",
        "provider": "AWS"
      }
    ]
  },
  "meta": {}
}
```

#### `POST /api/v1/billing/import`
Stream-parses the CSV and inserts normalized billing records into MongoDB in batches of 1,000, skipping duplicates via `{ userId, dedupeKey }`.

- **Auth:** Required (`Bearer <token>`)
- **Accepts:** `multipart/form-data` with field `file` (`.csv`)
- **Returns (`201 Created`):**

```json
{
  "data": {
    "importId": "6763...",
    "fileName": "focus_sample.csv",
    "status": "completed",
    "sourceSchema": "focus",
    "totalRows": 1000,
    "insertedRows": 1000,
    "duplicateRows": 0,
    "rejectedRows": 0,
    "periodStart": "2024-09-01T00:00:00.000Z",
    "periodEnd": "2024-10-01T00:00:00.000Z",
    "currencySummary": [
      { "currency": "USD", "totalCost": 20.5202, "recordCount": 1000 }
    ]
  },
  "meta": {}
}
```

#### `GET /api/v1/billing/imports`
Lists all imports owned by the authenticated user, sorted newest first.

- **Auth:** Required (`Bearer <token>`)
- **Accepts:** No parameters
- **Returns (`200 OK`):**
  - `data`: Array of import history objects (`id`, `fileName`, `status`, `periodStart`, `periodEnd`, `totalRows`, `insertedRows`, `duplicateRows`, `rejectedRows`, `currencySummary`, `sourceSchema`, `createdAt`)
  - `meta`: `{ "count": <number> }`

#### `DELETE /api/v1/billing/imports/:id`
Deletes an import and all associated `BillingRecord` documents owned by the authenticated user (uses a MongoDB transaction when supported).

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Path Params):** `id` (MongoDB ObjectId string)
- **Returns (`200 OK`):**

```json
{
  "data": {
    "deletedImportId": "6763...",
    "deletedRecordsCount": 1000
  },
  "meta": {}
}
```

#### `GET /api/v1/billing/records`
Returns paginated normalized billing records owned by the authenticated user.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `importId` *(optional string)*
  - `service` *(optional string)*
  - `project` *(optional string)*
  - `environment` *(optional string)*
  - `currency` *(optional string)*
  - `from` *(optional ISO date or `YYYY-MM-DD`)*
  - `to` *(optional ISO date or `YYYY-MM-DD`)*
  - `page` *(optional integer ≥ 1, default `1`)*
  - `limit` *(optional integer `1..200`, default `50`)*
- **Returns (`200 OK`):**
  - `data`: Array of `BillingRecord` items (`id`, `importId`, `usageDate`, `service`, `usageType`, `resourceId`, `cost`, `currency`, `project`, `environment`, `businessUnit`, `region`, `provider`, `chargeCategory`, `chargeDescription`)
  - `meta`: `{ "page": 1, "limit": 50, "total": 1000, "totalPages": 20 }`

---

### 3.3 Analytics

#### `GET /api/v1/analytics/summary`
Runs MongoDB aggregation pipelines for spending totals, previous-period comparison, grouped breakdown, and daily trend. Defaults to the latest month present in the user's imported data when `from` and `to` are omitted. Currencies are never mixed in totals.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `from` *(optional `YYYY-MM-DD` or ISO timestamp)*
  - `to` *(optional `YYYY-MM-DD` or ISO timestamp)*
  - `groupBy` *(optional: `service` | `project` | `environment` | `day`, default `service`)*
  - `currency` *(optional currency code, e.g. `USD`)*
- **Returns (`200 OK`):**

```json
{
  "data": {
    "hasData": true,
    "period": {
      "from": "2024-09-01T00:00:00.000Z",
      "to": "2024-09-30T23:59:59.999Z",
      "previousFrom": "2024-08-01T00:00:00.000Z",
      "previousTo": "2024-08-31T23:59:59.999Z",
      "latestDatasetDate": "2024-09-25T12:00:00.000Z"
    },
    "currency": "USD",
    "availableCurrencies": ["USD"],
    "totalSpending": 424.95,
    "currentPeriodTotal": 424.95,
    "previousPeriodTotal": 335,
    "percentageChange": 26.85,
    "currencyTotals": [
      {
        "currency": "USD",
        "currentTotal": 424.95,
        "previousTotal": 335,
        "percentageChange": 26.85
      }
    ],
    "groupedSpending": [
      {
        "key": "Amazon Elastic Compute Cloud",
        "currency": "USD",
        "totalCost": 392.0,
        "recordCount": 26,
        "percentageOfTotal": 92.25
      }
    ],
    "dailySpending": [
      {
        "date": "2024-09-01",
        "currency": "USD",
        "totalCost": 22.5,
        "recordCount": 1
      }
    ]
  },
  "meta": {}
}
```

#### `GET /api/v1/analytics/cost-audit`
Classifies networking charges (`nat_gateway`, `cross_az_transfer`, `cross_region_transfer`, `load_balancer`, `public_ip`, `data_transfer`, `other_network`) using deterministic single-category rules over positive billed charges (`cost > 0`, tracking credits separately).

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `startDate` *(optional `YYYY-MM-DD` or ISO timestamp; defaults to latest dataset month)*
  - `endDate` *(optional `YYYY-MM-DD` or ISO timestamp)*
  - `currency` *(optional currency code)*
  - `provider` *(optional string)*
  - `project` *(optional string)*
  - `environment` *(optional string)*
- **Returns (`200 OK`):** `hasData`, `currency`, `availableCurrencies`, `period`, `calculationBasis`, `summary` (`totalSpend`, `positiveTotalSpend`, `creditsTotal`, `creditRecordCount`, `networkSpend`, `nonNetworkSpend`, `networkSpendPercentage`, `categoriesDetected`), and `categories` (each with `category`, `label`, `cost`, `recordCount`, `percentageOfTotalSpend`, `recommendation`, `investigationSteps`, `topResources`, `services`, `regions`, `supportingRecords`).

#### `GET /api/v1/analytics/cost-drivers`
Computes period-over-period cost attribution across a selected dimension (`service`, `resourceId`, `project`, `environment`, `region`, `provider`), including net differences, percentage changes (`null` when previous cost is `0`), contribution percentages, and change classifications (`increased`, `decreased`, `unchanged`, `newly_observed`, `no_longer_observed`).

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `startDate`, `endDate`, `comparisonStartDate`, `comparisonEndDate` *(optional `YYYY-MM-DD` or ISO timestamps)*
  - `currency` *(optional currency code)*
  - `groupBy` *(optional: `service` | `resourceId` | `project` | `environment` | `region` | `provider`, default `service`)*
  - `service`, `project`, `environment`, `provider`, `region` *(optional drill-down filters)*
- **Returns (`200 OK`):** `hasData`, `insufficientHistory`, `currency`, `availableCurrencies`, `groupBy`, `period`, `summary` (`previousCost`, `currentCost`, `difference`, `percentageChange`), and `drivers` array.

---

### 3.4 Anomalies

#### `GET /api/v1/anomalies`
Detects spending anomalies using Median + Median Absolute Deviation (MAD) over a 14-day historical window per `(service, currency)`. Rules: minimum 7 observed historical days, `actualCost >= max(1.5 * baseline, baseline + 2 * MAD)`, `additionalCost >= 5`, and excludes the latest usage date in the dataset.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `from` *(optional `YYYY-MM-DD` or ISO timestamp)*
  - `to` *(optional `YYYY-MM-DD` or ISO timestamp)*
- **Returns (`200 OK`):**

```json
{
  "data": {
    "hasData": true,
    "period": {
      "from": "2024-09-01T00:00:00.000Z",
      "to": "2024-09-30T23:59:59.999Z",
      "excludedLatestDate": "2024-09-25"
    },
    "anomalies": [
      {
        "service": "Amazon Elastic Compute Cloud",
        "currency": "USD",
        "date": "2024-09-24",
        "actualCost": 88.5,
        "baselineCost": 22.45,
        "mad": 0.45,
        "additionalCost": 66.05,
        "percentageIncrease": 294.21,
        "ratio": 3.94,
        "observedHistoricalDays": 14,
        "severity": "high",
        "supportingRecords": [
          {
            "id": "...",
            "usageDate": "2024-09-24T14:00:00.000Z",
            "resourceId": "arn:...",
            "usageType": "Usage",
            "project": "BrightLensMatrix",
            "environment": "prod",
            "region": "US West (Oregon)",
            "cost": 88.5,
            "currency": "USD",
            "chargeDescription": "Unscheduled GPU p3.2xlarge burst"
          }
        ]
      }
    ],
    "insufficientHistoryInfo": {
      "evaluationsSkipped": 9,
      "minObservedHistoricalDays": 7,
      "historicalWindowDays": 14
    }
  },
  "meta": {}
}
```

---

### 3.5 Budgets

#### `POST /api/v1/budgets`
Creates a monthly spending budget.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (JSON Body):**

```json
{
  "name": "Production Budget",
  "amount": 500,
  "currency": "USD",
  "period": "monthly",
  "scope": {
    "type": "environment",
    "value": "prod"
  }
}
```
  - `scope.type`: `overall` | `service` | `project` | `environment`
  - `scope.value`: required when `scope.type !== "overall"`
- **Returns (`201 Created`):**

```json
{
  "data": {
    "id": "6763...",
    "name": "Production Budget",
    "amount": 500,
    "currency": "USD",
    "period": "monthly",
    "scope": { "type": "environment", "value": "prod" },
    "createdAt": "2026-12-19T08:40:00.000Z"
  },
  "meta": {}
}
```

#### `GET /api/v1/budgets`
Lists all user budgets with calculated spending, remaining amount, percentage consumed, and threshold status (`ok` < 80%, `warning` ≥ 80%, `exceeded` ≥ 100%). Defaults to the latest month in the user's imported data when `month` is omitted.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Query Params):**
  - `month` *(optional `YYYY-MM`)*
- **Returns (`200 OK`):**
  - `data`: Array of budget status items (`id`, `name`, `amount`, `currency`, `period`, `scope`, `month`, `currentSpending`, `remainingAmount`, `percentageConsumed`, `thresholdStatus`, `createdAt`)
  - `meta`: `{ "month": "2024-09", "count": 1 }`

#### `DELETE /api/v1/budgets/:id`
Deletes a budget owned by the authenticated user.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (Path Params):** `id` (MongoDB ObjectId string)
- **Returns (`200 OK`):**

```json
{
  "data": {
    "deletedBudgetId": "6763..."
  },
  "meta": {}
}
```

---

### 3.6 AI Explanations & Q&A

Both AI endpoints are protected by Clerk auth and per-user rate limiting (`AI_RATE_LIMIT` requests/minute). Backend MongoDB calculations always execute first; the OpenAI-compatible LLM (`OpenRouter` / `NVIDIA`) summarizes verified metrics with a ~10-second timeout and deterministic template fallback.

#### `POST /api/v1/ai/explain-anomaly`
Generates a concise explanation for a service's spending on a given date using verified backend calculations and supporting records.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (JSON Body):**

```json
{
  "service": "Amazon Elastic Compute Cloud",
  "date": "2024-09-24",
  "currency": "USD"
}
```
- **Returns (`200 OK`):**

```json
{
  "data": {
    "service": "Amazon Elastic Compute Cloud",
    "date": "2024-09-24",
    "currency": "USD",
    "explanation": "...",
    "usedFallback": false,
    "provider": "openrouter:openrouter/free",
    "metrics": {
      "actualCost": 88.5,
      "baselineCost": 22.45,
      "mad": 0.45,
      "additionalCost": 66.05,
      "percentageIncrease": 294.21,
      "observedHistoricalDays": 14,
      "isAnomaly": true
    },
    "supportingRecords": []
  },
  "meta": {}
}
```

#### `POST /api/v1/ai/ask`
Answers one of 6 predefined spending questions using verified MongoDB aggregations / anomaly results.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (JSON Body):**

```json
{
  "questionType": "biggest_concern",
  "currency": "USD"
}
```
  - `questionType` *(required)*: `top_service` | `month_comparison` | `environment_spend` | `project_spend` | `biggest_concern` | `spend_increase`
  - `currency` *(optional string)*
- **Returns (`200 OK`):**

```json
{
  "data": {
    "questionType": "biggest_concern",
    "answer": "...",
    "usedFallback": false,
    "provider": "openrouter:openrouter/free",
    "supportingData": {}
  },
  "meta": {}
}
```

#### `POST /api/v1/ai/chat`
Conversational spend assistant used by the floating chat widget across all authenticated pages. Builds a verified MongoDB spend snapshot (analytics, anomalies, budgets, imports) and sends it with recent conversation history to the LLM, with deterministic fallback.

- **Auth:** Required (`Bearer <token>`)
- **Accepts (JSON Body):**

```json
{
  "message": "What is my biggest spending concern?",
  "history": [
    { "role": "user", "content": "Hi" },
    { "role": "assistant", "content": "Hello! Ask me anything about your spend." }
  ],
  "currency": "USD"
}
```
  - `message` *(required string, 1–1000 chars)*
  - `history` *(optional array of `{ role: "user" | "assistant", content }`, max 10 items)*
  - `currency` *(optional string)*
- **Returns (`200 OK`):**

```json
{
  "data": {
    "reply": "...",
    "usedFallback": false,
    "provider": "openrouter:openrouter/free",
    "hasData": true,
    "period": {
      "from": "2024-09-01T00:00:00.000Z",
      "to": "2024-09-30T23:59:59.999Z"
    }
  },
  "meta": {}
}
```

---

## 4. Frontend Routes & Backend Endpoint Mapping

All authenticated frontend routes are wrapped in `ProtectedRoute` (`cloudspend-frontend/src/components/ProtectedRoute.tsx`) + `AppLayout` (`cloudspend-frontend/src/components/AppLayout.tsx`) via `cloudspend-frontend/src/App.tsx` and attach the Clerk session token via `useApiClient()` (`cloudspend-frontend/src/config/api.ts`).

| Frontend Route | Page Component | Auth | Purpose | Backend Endpoints Called |
|---|---|---|---|---|
| `/sign-in/*` | `AuthPage` (`mode="sign-in"`) | Public | Clerk Sign-In flow | Clerk Hosted Auth API |
| `/sign-up/*` | `AuthPage` (`mode="sign-up"`) | Public | Clerk Sign-Up flow | Clerk Hosted Auth API |
| `/` | `DashboardPage` | Protected | Period spend KPIs, daily trend chart, service/project/env breakdowns, budgets & anomalies overview | `GET /api/v1/analytics/summary?groupBy=service`, `GET /api/v1/analytics/summary?groupBy=project`, `GET /api/v1/analytics/summary?groupBy=environment`, `GET /api/v1/anomalies`, `GET /api/v1/budgets` |
| `/upload` | `UploadPage` | Protected | Drag-and-drop CSV upload, preview table, confirm import, import history & deletion | `POST /api/v1/billing/preview`, `POST /api/v1/billing/import`, `GET /api/v1/billing/imports`, `DELETE /api/v1/billing/imports/:id` |
| `/analytics` | `AnalyticsPage` | Protected | Date-range & currency filtering, service/project/env/day grouping chart & table, paginated billing records | `GET /api/v1/analytics/summary`, `GET /api/v1/billing/records` |
| `/anomalies` | `AnomaliesPage` | Protected | Anomaly list with severity, baseline/actual/additional cost, supporting records & AI explanation | `GET /api/v1/anomalies`, `POST /api/v1/ai/explain-anomaly` |
| `/budgets` | `BudgetsPage` | Protected | Create/delete monthly budgets, filter by month, view consumption & threshold status | `GET /api/v1/budgets`, `POST /api/v1/budgets`, `DELETE /api/v1/budgets/:id` |
| `/simulator` | `SimulatorPage` | Protected | Interactive What-If Cost Simulator (% reduction, environment shutdown, commitment discount) | `GET /api/v1/analytics/summary` (`service`, `project`, `environment`) |
| `/optimization` | `OptimizationPage` | Protected | Optimization Center — Hidden Network Cost Auditor & Simulate Savings link | `GET /api/v1/analytics/cost-audit` |
| `/ask` | `AskPage` | Protected | Predefined Ask CloudSpend questions with AI answers & verified supporting JSON | `POST /api/v1/ai/ask` |
