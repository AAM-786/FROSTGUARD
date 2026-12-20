# FROSTGUARD AI

**Know the air. Trust the data. Make smarter outdoor decisions.**

Built for **WINTERHACKS 2026** (WeMakeDevs × AWS Builder Center) — Serverless Environmental Intelligence on AWS (`ap-south-1`, Mumbai).

---

## 1. Problem Statement & Target Users

During Indian winters, smog and temperature inversions make morning outdoor decisions difficult. A campus cricket captain, runner, cyclist, or daily walker typically looks at a single AQI number—without knowing whether that reading came from a monitoring station **110 km away**, an observation **5 hours old**, or an incomplete sensor feed missing PM2.5.

**FROSTGUARD AI** pairs real-time air-quality observations with **AirTrust**, a deterministic 0–100 score that tells users **how reliable the underlying data is**.

> **Core Differentiator:** **AirTrust Score measures the reliability of the underlying air-quality data, not whether the air is safe.** Always check official AQI readings and public-health guidance before outdoor exertion.

## 2. How AirTrust Works

```text
AirTrust = round(
  0.40 × Freshness +
  0.25 × Distance +
  0.20 × Completeness +
  0.15 × Consistency
)
```

- **Freshness (40%):** Age of the observation source timestamp (IST → UTC normalized).
- **Distance (25%):** Haversine distance from the selected cricket ground to the reporting station.
- **Completeness (20%):** Share of core pollutants present (returns `INSUFFICIENT_DATA` if timestamp, coordinates, or both PM2.5 and PM10 are missing).
- **Consistency (15%):** Apples-to-apples PM2.5 / PM10 consistency check (using CPCB sub-indices directly for `cpcb_api`).

Confidence bands: `HIGH` (80–100), `MODERATE` (65–79), `LOW` (40–64), `VERY_LOW` (0–39), `INSUFFICIENT_DATA`.

## 3. FrostEngine Recommendation Logic

FrostEngine compares **current observations** across multiple grounds for `cricket`, `running`, `walking`, or `cycling`:
- Tightens guidance based on activity intensity.
- Demotes weak (`AirTrust < 40`) readings so distant/stale sensors cannot silently win.
- Displays an explicit uncertainty warning when the top option is `LOW` (`AirTrust < 65`) and points to higher-confidence alternatives.
- Always displays: **"Current-conditions comparison, not a forecast."**

## 4. Real-Time Data Sources & Attribution

Zero fabricated or simulated readings are used:

1. **WAQI / AQICN (`WAQI_API_TOKEN`):** Real-time physical monitoring stations across Indian metros (`api.waqi.info`). WAQI's misleading `"demo"` token (which always returns Shanghai) is explicitly rejected.
2. **CPCB / `data.gov.in` (`DATA_GOV_IN_API_KEY`):** Resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`. Verified live schema (`data/fixtures/cpcb-sample.json`) publishes `min_value`, `max_value`, and `avg_value` as **0–500 CPCB sub-indices** in IST (not raw `µg/m³`/`mg/m³`).
3. **Open-Meteo Air Quality API (CAMS — Zero-Key Fallback):** Live readings and past-24-hour hourly archive across all 12 curated Indian grounds. Carbon monoxide is divided by `1000` (`µg/m³` → `mg/m³`) before CPCB Oct 2014 breakpoint estimation.

## 5. System Architecture (AWS Serverless — `ap-south-1`)

```mermaid
flowchart LR
  UI["React + Vite + Tailwind\nAWS Amplify Hosting"] -->|JWT| Cog["Amazon Cognito\nUser Pool"]
  UI -->|HTTPS REST| APIGW["API Gateway HTTP API\nCognito JWT Authorizer"]
  APIGW --> ApiFn["Lambda: frostguard-api"]
  APIGW --> ExportFn["Lambda: report-export"]
  EB["EventBridge Schedule\n(every 30 min)"] --> IngestFn["Lambda: aqi-ingest"]
  EB --> AlertFn["Lambda: alert-evaluator"]
  IngestFn -->|SecureString| SSM["SSM Parameter Store"]
  IngestFn --> DDB[("DynamoDB\nFrostguardTable + GSI1 + TTL")]
  ApiFn --> DDB
  AlertFn --> DDB
  AlertFn -->|Confirmed only| SNS["Amazon SNS"]
  ExportFn --> DDB
  ExportFn -->|AES256, 1-day TTL| S3["Private S3 Bucket\n5-min Pre-signed URLs"]
```

### AWS Services in `template.yaml`
- **Amazon API Gateway (HTTP API):** 21 explicit routes (10 public, 11 Cognito JWT-protected) with strict HTTPS `AllowedOrigin` CORS.
- **Amazon Cognito:** Email User Pool + public SRP web client.
- **AWS Lambda (Node.js 22, esbuild CJS bundles):** `aqi-ingest`, `frostguard-api`, `alert-evaluator`, `report-export`.
- **Amazon DynamoDB (`PAY_PER_REQUEST`):** Single-table `FrostguardTable`, `GSI1` (`LATEST_STATIONS` & `ACTIVE_ALERTS`), 30-day TTL, SSE encryption, Point-in-Time Recovery.
- **Amazon EventBridge:** Two 30-minute schedules (`IngestRate`, `AlertRate`).
- **Amazon SNS:** Alert topic publishing only for `Confirmed` subscriptions.
- **Amazon S3:** Private AES256 encrypted bucket with TLS-only policy, public access blocked, and 1-day lifecycle expiry.
- **Amazon CloudWatch:** Error alarms for all 4 Lambdas plus HTTP API 5xx alarm.
- **AWS Amplify Hosting:** Frontend SPA with `customHttp.yml` security headers.

## 6. Features

- **Landing (`/`)** — Problem overview, AirTrust explanation, and live CTAs.
- **Dashboard (`/dashboard`)** — Live AQI, pollutant breakdown, AirTrust gauge, saved grounds quick-switch strip, refresh control.
- **Compare (`/compare`)** — Side-by-side comparison of 2–4 grounds with distance, age, and AirTrust bands.
- **Planner (`/planner`)** — FrostEngine activity comparison and Observed Clear Air Window (past 24h).
- **History (`/history`)** — Recharts past-24h trends and formula-safe CSV export (S3 pre-signed URL in AWS / direct stream locally).
- **Map (`/map`)** — Leaflet + OpenStreetMap view of curated grounds and stations with escaped popups and explicit user geolocation.
- **Alerts (`/alerts`)** — Threshold/stale rules, pause/resume toggle, manual `"Evaluate rules now"`, cooldown deduplication, honest `Pending confirmation` / `SKIPPED` gating.
- **About (`/about`)** — Full AirTrust formula, data-source attribution, and AWS blueprint details.

## 7. Local Setup & Verification

```bash
npm install
cp .env.example .env
# Optional: set WAQI_API_TOKEN or DATA_GOV_IN_API_KEY in .env
npm run dev       # Express + Vite preview at http://localhost:3000
npm test          # 32 Vitest unit tests across 7 files
npx tsc --noEmit  # TypeScript check
npm run build     # Production Vite bundle
```

### Verified Automated Test Results
- `backend/test/distance.test.ts` (3 tests)
- `backend/test/aqi.test.ts` (7 tests)
- `backend/test/normalize.test.ts` (4 tests, verified against real `data/fixtures/cpcb-sample.json`)
- `backend/test/airtrust.test.ts` (7 tests)
- `backend/test/frostengine.test.ts` (3 tests)
- `backend/test/alert.test.ts` (5 tests)
- `backend/test/auth.test.ts` (3 tests)

## 8. AWS Deployment (`ap-south-1`)

> Note: AWS CLI and SAM CLI were not installed in the sandbox environment used to build this app, so cloud deployment must be executed from a machine with configured AWS credentials.

```bash
export AWS_DEFAULT_REGION=ap-south-1
export ALLOWED_ORIGIN="https://main.<your-amplify-domain>.amplifyapp.com"
./scripts/deploy.sh
```

Store optional provider keys in SSM Parameter Store SecureString:

```bash
aws ssm put-parameter --region ap-south-1 --name /frostguard/waqi-api-token --type SecureString --value "<TOKEN>"
aws ssm put-parameter --region ap-south-1 --name /frostguard/datagov-api-key --type SecureString --value "<KEY>"
```

Set these public client variables in AWS Amplify Hosting (never put API tokens in `VITE_*` variables):
`VITE_API_URL`, `VITE_USER_POOL_ID`, `VITE_USER_POOL_CLIENT_ID`, `VITE_AWS_REGION=ap-south-1`.

Cleanup: `./scripts/cleanup.sh` (empty the S3 reports bucket first).

## 9. Security Summary

- Server-only upstream API secrets (`.env` / SSM SecureString); zero secrets in client bundles.
- Salted `scrypt` password hashing + `timingSafeEqual` in local preview; Amazon Cognito User Pool in AWS.
- In-memory Bearer JWT only (never `localStorage`/`sessionStorage`); user ownership derived strictly from JWT `sub`.
- Zod validation on inputs, strict HTTPS CORS (no wildcard with auth), formula-safe CSV escaping, HTML-escaped Leaflet popups, TLS-only encrypted S3 bucket, least-privilege IAM per Lambda.
- See `docs/security.md` and `docs/api.md` for details.

## 10. Estimated AWS Operating Cost (Demo / Light Usage)

Not guaranteed free; estimates for light hackathon usage in `ap-south-1`:
- **EventBridge + 4 Lambdas (256 MB, every 30 min):** ~3,000 invocations/month (typically within AWS Lambda free tier).
- **DynamoDB (`PAY_PER_REQUEST`, 12 stations + light users):** typically < $0.50/month.
- **API Gateway HTTP API, S3 (1-day expiry), SNS, CloudWatch Logs:** typically < $1.00/month.
- **AWS Amplify Hosting:** build minutes + egress; set a **$5 AWS Budget alert** before sharing publicly.

## 11. Limitations & Future Improvements

- **Not a forecast:** FrostEngine compares current observations only; predictive modeling is intentionally excluded.
- **Station sparsity:** Physical ground monitors can be far from campus grounds (which AirTrust surfaces explicitly).
- **Future improvements:** Add AWS CloudWatch log retention policies, OpenAQ v3 live provider adapter, Cognito hosted UI / Amplify Auth SDK integration on the frontend for seamless AWS login switching, and multi-language winter advisories.

## 12. AI-Tool Disclosure

Built with AI-assisted coding workflows (Google AI Studio / Gemini) for architecture scaffolding, test authoring, and documentation review. All air-quality data sources, CPCB sub-index normalization rules, unit tests, security assertions, and AWS SAM bundles were verified programmatically; no readings or deployment results were fabricated.

## 13. License

MIT License — see [`LICENSE`](./LICENSE).
