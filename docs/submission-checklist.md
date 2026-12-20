# WINTERHACKS 2026 — Submission Checklist

## Completed & Verified in This Repository
- [x] Core pure logic engines (`normalize`, `aqi`, `distance`, `airtrust`, `frostengine`, `alert-logic`) implemented in `backend/src/core/`.
- [x] Verified real CPCB API schema (`min_value`/`max_value`/`avg_value` are 0–500 sub-indices) saved to `data/fixtures/cpcb-sample.json`.
- [x] Live multi-provider cascade (`WAQI / AQICN` → `data.gov.in CPCB` → zero-key `Open-Meteo CAMS`), blocking WAQI `demo` token and never fabricating readings.
- [x] Atomic disk-persisted runtime database (`data/runtime-db.json`, gitignored) + DynamoDB `FrostguardTable` single-table helper blueprint (`backend/src/shared/db.ts`).
- [x] Non-overlapping 30-minute background scheduler (mirroring EventBridge `INGEST_RATE`) plus manual `"Evaluate rules now"` and pause/resume controls on `/alerts`.
- [x] Saved grounds quick-switch strip on `/dashboard` with remove controls.
- [x] Formula-safe CSV export, `scrypt` salted password hashing, in-memory Bearer JWT, Zod input validation, strict origin CORS, and escaped Leaflet popups.
- [x] 32 Vitest unit tests across 7 files (`normalize`, `aqi`, `distance`, `airtrust`, `frostengine`, `alert`, `auth`).
- [x] AWS SAM template (`template.yaml`), Lambda handler blueprints (`aqi-ingest`, `frostguard-api`, `alert-evaluator`, `report-export`), Amplify config (`amplify.yml`, `customHttp.yml`), `samconfig.toml.example`, `scripts/deploy.sh`, `scripts/cleanup.sh`.
- [x] Complete documentation (`README.md`, `LICENSE`, `docs/architecture.md`, `docs/api.md`, `docs/data-model.md`, `docs/security.md`, `docs/demo-script.md`, `docs/aws-env.example`).

## Manual Steps Required Outside This Sandbox
- [ ] Run `scripts/deploy.sh` (or `sam build && sam deploy --guided --stack-name frostguard-ai --region ap-south-1`) from a machine with AWS CLI + SAM CLI credentials.
- [ ] Store upstream secrets (e.g. `/frostguard/datagov-api-key`, `/frostguard/waqi-api-token`) in AWS SSM Parameter Store SecureString.
- [ ] Configure a $5 AWS Budget alert.
- [ ] Push repository to GitHub (confirming `.env*` and `data/runtime-db.json` remain ignored).
- [ ] Complete AWS Builder Center student verification (SheerID).
- [ ] Record sub-3-minute YouTube demo following `docs/demo-script.md` and submit before **Dec 20, 2026, 11:59 PM IST**.
