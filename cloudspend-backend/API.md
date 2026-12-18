# CloudSpend Backend API (`/api/v1`)

## Authentication
All `/api/v1/*` endpoints require a Clerk Bearer session token:
```http
Authorization: Bearer <Clerk session token>
```
`GET /health` is public.

## Standard Response Envelope
Success:
```json
{
  "data": {},
  "meta": {}
}
```
Error:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": []
  }
}
```

## Endpoints

### Health
- `GET /health` — Service & MongoDB connection status.

### Billing (`/api/v1/billing`)
- `POST /billing/preview` — Multipart `file` (`.csv`, max 20 MB). Returns detected schema, period, row counts, currency totals, warnings, and up to 50 preview records.
- `POST /billing/import` — Multipart `file` (`.csv`, max 20 MB). Streams records in batches of 1,000 into MongoDB with deduplication.
- `GET /billing/imports` — Lists user's import history.
- `DELETE /billing/imports/:id` — Deletes user's import and all associated billing records.
- `GET /billing/records` — Paginated billing records (`importId`, `service`, `project`, `environment`, `currency`, `from`, `to`, `page`, `limit`).

### Analytics (`/api/v1/analytics`)
- `GET /analytics/summary?from=&to=&groupBy=service|project|environment|day&currency=` — MongoDB aggregation totals, previous-period comparison, grouped breakdown, and daily trend.

### Anomalies (`/api/v1/anomalies`)
- `GET /anomalies?from=&to=` — Median + MAD anomaly detection over a 14-day historical window (min 7 observed days, ≥ 1.5x baseline, ≥ $5 additional cost, excludes latest dataset date).

### Budgets (`/api/v1/budgets`)
- `POST /budgets` — Create monthly budget (`overall`, `service`, `project`, or `environment` scope).
- `GET /budgets?month=YYYY-MM` — List budgets with spending, remaining amount, percentage consumed, and threshold status (`ok` / `warning` / `exceeded`). Defaults to latest imported dataset month.
- `DELETE /budgets/:id` — Delete user's budget.

### AI (`/api/v1/ai`)
- `POST /ai/explain-anomaly` — Explains verified anomaly metrics (`{ service, date, currency }`) with deterministic fallback if AI provider is unavailable.
- `POST /ai/ask` — Answers preset questions (`top_service`, `month_comparison`, `environment_spend`, `project_spend`, `biggest_concern`, `spend_increase`) using verified backend calculations.
