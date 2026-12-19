# CloudSpend

CloudSpend is a cloud cost intelligence application for importing FOCUS-formatted CSV billing data and calculating spending summaries, anomalies, budgets, and AI-assisted explanations.

## Repository layout

This project is one Git repository with two independent application folders:

```text
cloudspend/
|-- cloudspend-frontend/
|-- cloudspend-backend/
|-- README.md
`-- .gitignore
```

- `cloudspend-frontend/` is a React, Vite, and TypeScript application deployed independently to Vercel.
- `cloudspend-backend/` is an Express and TypeScript application deployed independently to Render.
- Each folder has its own `package.json`, lockfile, dependencies, scripts, environment variables, and tests.
- The frontend and backend communicate only through documented REST endpoints under `/api/v1`. See [apis.md](./apis.md) for the complete backend REST API and frontend route reference.
- MongoDB is provided by MongoDB Atlas. Authentication uses Clerk; API requests carry Clerk Bearer session tokens.

## Architecture

```text
[React + Vite + Clerk]  --(Bearer Token + REST /api/v1)-->  [Express + TypeScript + Clerk Auth]
                                                                 |-- CSV Stream Parser (csv-parse)
                                                                 |-- MongoDB Atlas (Mongoose Aggregations)
                                                                 |-- Median/MAD Anomaly Engine
                                                                 `-- Optional OpenAI-Compatible AI (10s timeout + deterministic fallback)
```

## Running Locally

### Backend (`cloudspend-backend`)
```bash
cd cloudspend-backend
npm install
cp .env.example .env   # fill in MONGODB_URI, CLERK_SECRET_KEY, etc.
npm run dev
```

### Frontend (`cloudspend-frontend`)
```bash
cd cloudspend-frontend
npm install
cp .env.example .env   # fill in VITE_CLERK_PUBLISHABLE_KEY and VITE_API_URL
npm run dev
```

## Running Tests

```bash
cd cloudspend-backend
npm test
npm run typecheck
npm run build
```

```bash
cd cloudspend-frontend
npm run build
```

## Main Demonstration Workflow

1. Sign in via Clerk.
2. Go to **Upload CSV** and upload `cloudspend-backend/tests/fixtures/focus_anomaly_demo.csv` (or `cloudspend-backend/tests/fixtures/aws-cur/focus_sample.csv`).
3. Review the detected FOCUS schema, billing period (`2024-08` / `2024-09`), currency totals, and preview rows, then click **Confirm Import**.
4. Open **Dashboard** and **Analytics** to inspect spending by service, project, environment, and day.
5. Open **Anomalies** to see the detected `Amazon Elastic Compute Cloud` spike on `2024-09-24` (baseline vs actual vs additional cost) and click **Investigate** to view supporting records and an explanation.
6. Open **Budgets** and **Ask CloudSpend** to track monthly limits and ask predefined questions.

## Known Limitations

- **Deduplication without stable IDs:** When a CSV provides a stable `Id` column (as in FOCUS), records are deduplicated by `userId + Id`. For exports without stable IDs, CloudSpend uses a deterministic field fingerprint with an intra-file occurrence counter; indistinguishable records across overlapping partial exports cannot always be perfectly deduplicated without a stable source identifier.
- **Native AWS CUR:** `focus_sample.csv` is FOCUS-formatted data; native AWS CUR headers are supported structurally in `awsCurAdapter.ts` and require a real native CUR fixture before full verification.
- **AI Provider:** AI explanations are optional and strictly summarize backend-calculated metrics. If no AI key is configured or the provider times out (>10s), CloudSpend falls back to deterministic template explanations.
