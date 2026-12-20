# FROSTGUARD AI — 3-Minute Winning Demo Script (WINTERHACKS 2026)

> Use the **real deployed application** only. Do not use fabricated readings or staged screenshots.

## Script & Timing (Target: 2:45–2:55)

- **0:00–0:20 — The Problem:**
  Open the landing page (`/`). *"Every winter morning, a campus cricket captain checks one AQI number and decides whether to practice. But that number might come from a station 100 km away, 5 hours old, or missing PM2.5. Knowing the air isn't enough if you can't trust the data."*
- **0:20–1:05 — Live Application:**
  Navigate to `/dashboard`. Show live station selection (e.g., Shivaji Park Mumbai, IIT Delhi, or BR Stadium Guntur). Point to the real AQI reading, active upstream provider note (`WAQI / AQICN` or `Open-Meteo CAMS`), monitoring station name, distance in km, exact observation timestamp, and pollutant averages (`Not available` for missing fields).
- **1:05–1:35 — Core Innovation (AirTrust):**
  Expand the **AirTrust** gauge breakdown: **Freshness (40%)**, **Distance (25%)**, **Completeness (20%)**, and **Consistency (15%)**. Switch to a ground with a distant or older station (such as Deccan Gymkhana Pune) to show how AirTrust flags `LOW` confidence while emphasizing: *"AirTrust measures data reliability, not air safety."*
- **1:35–2:00 — FrostEngine Comparison:**
  Open `/compare` and `/planner`. Select **Cricket**. Show the side-by-side comparison, weak/low-trust caution pointing to a more reliable alternative, and the mandatory label: **"Current-conditions comparison, not a forecast."**
- **2:00–2:25 — Intelligent Workflows (Alerts & CSV):**
  Open `/alerts`, show a real rule, click **Evaluate rules now** (highlight cooldown deduplication and honest `SKIPPED` vs confirmed SNS `SENT` status), and pause/resume toggle. Open `/history`, show the past-24-hour Recharts curve, and trigger a formula-safe CSV export.
- **2:25–2:50 — Real AWS Architecture:**
  Show `template.yaml` and the AWS Console (after deployment): Amplify Hosting, API Gateway HTTP API (21 routes, strict CORS), 4 Node.js 22 Lambdas (`aqi-ingest`, `frostguard-api`, `alert-evaluator`, `report-export`), DynamoDB `FrostguardTable` (`GSI1` + TTL + PITR), EventBridge 30-min schedules, Cognito User Pool, SNS topic, encrypted private S3 bucket, and CloudWatch alarms.
- **2:50–3:00 — Close:**
  Show the live URL and public GitHub repository. *"FROSTGUARD AI: Know the air. Trust the data. Make smarter outdoor decisions."*

## Pre-Recording Checklist
- [ ] Real AWS stack deployed (`CREATE_COMPLETE` / `UPDATE_COMPLETE`) and `aqi-ingest` run at least once.
- [ ] Browser zoom at 100%, clean tab bar, no exposed API tokens or personal emails in console/address bar.
- [ ] Test one quick run-through with a stopwatch (strictly under 3:00).
- [ ] Upload to YouTube as **Unlisted** or **Public**, verify playback in an incognito tab.
