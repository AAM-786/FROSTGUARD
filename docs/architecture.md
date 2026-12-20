# Architecture — FROSTGUARD AI

FROSTGUARD AI separates **air-quality observation** from **data reliability** (AirTrust Score 0–100) using a deterministic, serverless-ready backend. The repository runs in two parity modes:
1. **Local / Hackathon Preview (`server.ts`):** Express + Vite dev middleware, real upstream air-quality APIs (`WAQI / AQICN`, `data.gov.in` CPCB, `Open-Meteo CAMS`), atomic disk-persisted JSON store (`data/runtime-db.json`), `scrypt` + HS256 JWT auth, and a non-overlapping 30-minute background ingestion and alert evaluation loop.
2. **AWS Serverless Production (`template.yaml`):** EventBridge Scheduler, AWS Lambda (Node.js 22), Amazon DynamoDB (`FrostguardTable` single-table design), Amazon Cognito User Pool, HTTP API Gateway with JWT Authorizer, Amazon SNS (email alerts), Amazon S3 (CSV exports with presigned URLs), AWS SSM Parameter Store (SecureString secrets), and AWS Amplify Hosting.

## AWS Serverless Architecture Diagram

```mermaid
flowchart LR
  subgraph Client["Frontend (React + Vite + Tailwind)"]
    UI["Amplify Hosting\nCustom Security Headers"]
  end

  subgraph Auth["Identity"]
    Cog["Amazon Cognito\nUser Pool (Email)"]
  end

  subgraph API["API Layer"]
    APIGW["API Gateway HTTP API\nJWT Authorizer (/me/*)"]
    ApiFn["Lambda: frostguard-api\nPublic + Protected Routes"]
    ExportFn["Lambda: report-export\nFormula-Safe CSV"]
  end

  subgraph Ingest["Scheduled Data Pipeline"]
    EB["EventBridge Schedule\n(every 30 min)"]
    IngestFn["Lambda: aqi-ingest\nNormalize + AirTrust"]
    AlertFn["Lambda: alert-evaluator\nCooldown + Thresholds"]
  end

  subgraph External["Real Upstream Providers"]
    WAQI["WAQI / AQICN API\n(Ground Stations)"]
    CPCB["data.gov.in CPCB API\n(Sub-index Schema)"]
    OM["Open-Meteo CAMS\n(Zero-Key Fallback)"]
  end

  subgraph Data["Persistence & Secrets"]
    DDB[("DynamoDB\nFrostguardTable\nTTL 30d")]
    S3[("Amazon S3\nExport Bucket")]
    SSM["SSM Parameter Store\nSecureString Keys"]
  end

  subgraph Notify["Notifications"]
    SNS["Amazon SNS\nConfirmed Email Topic"]
  end

  UI -->|Sign in / JWT| Cog
  UI -->|HTTPS REST| APIGW
  APIGW --> ApiFn
  APIGW --> ExportFn

  EB --> IngestFn
  EB --> AlertFn

  IngestFn -->|read secret| SSM
  IngestFn --> WAQI
  IngestFn --> CPCB
  IngestFn --> OM
  IngestFn --> DDB

  ApiFn --> DDB
  ExportFn --> DDB
  ExportFn --> S3

  AlertFn --> DDB
  AlertFn -->|confirmed subs only| SNS
```

## Core Engine Modules (`backend/src/core/`)

All business logic is pure TypeScript with zero AWS SDK or Express coupling so identical code executes in unit tests, local Express preview, and AWS Lambda handlers:
- `normalize.ts` — Parses verified `Asia/Kolkata` (`DD-MM-YYYY HH:mm:ss`) timestamps to UTC ISO, converts types safely, never substitutes `min_value`/`max_value` for missing `avg_value`, and enforces India geographic bounds.
- `aqi.ts` — Verified CPCB National AQI (Oct 2014) breakpoints for raw concentration feeds and official category mapping.
- `distance.ts` — Haversine great-circle distance in kilometers.
- `airtrust.ts` — 0–100 reliability engine across Freshness (40%), Distance (25%), Completeness (20%), and Consistency (15%), returning `INSUFFICIENT_DATA` when timestamp, coordinates, or both PM2.5 and PM10 are missing.
- `frostengine.ts` — Current-conditions comparison engine (never a forecast) applying activity strictness, demoting weak (`<40`) options, and surfacing uncertainty cautions for `LOW` (`<65`) confidence readings.
- `alert-logic.ts` — Deterministic rule evaluator handling `AQI_THRESHOLD`, `AQI_DELTA`, `STALE_DATA`, `STATION_OFFLINE`, cooldown deduplication, and honest `SENT` vs `SKIPPED` SNS gating.
