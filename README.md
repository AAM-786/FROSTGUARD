
<div align="center">

<img src="assets/frostguard-winter-animation.gif" alt="FrostGuard AI Winter Wonderland Animation" width="100%" />

# ❄️ FROSTGUARD AI

### Know the air. Trust the data. Make smarter outdoor decisions.

**Real-Time Air Quality Intelligence for Smarter Winter Outdoor Activities**

[![WINTERHACKS 2026](https://img.shields.io/badge/WINTERHACKS-2026-7C3AED?style=for-the-badge)](https://wemakedevs.org/)
[![AWS](https://img.shields.io/badge/BUILT%20WITH-AWS-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://aws.amazon.com/)
[![Region](https://img.shields.io/badge/AWS-ap--south--1-232F3E?style=for-the-badge&logo=amazonaws)](https://aws.amazon.com/)
[![License](https://img.shields.io/badge/LICENSE-MIT-22C55E?style=for-the-badge)](LICENSE)

**Built for WINTERHACKS 2026**

WeMakeDevs × AWS Builder Center

Bharat Builds Tour · December 17–20, 2026 · Online Across India

</div>

---

## 🌨️ 01. The Problem

Winter in India brings smog, temperature inversions, and unpredictable air-quality conditions.

For a campus cricket captain, runner, cyclist, or daily walker, deciding whether to exercise outdoors can be difficult.

A single AQI number does not explain:

- Is the monitoring station actually near the selected ground?
- How old is the reported observation?
- Are important pollutants missing?
- Can the data be trusted?

**FROSTGUARD AI** addresses this problem through transparent, real-time environmental intelligence.

It helps people compare current air-quality observations across multiple outdoor locations while showing how reliable the underlying data actually is.

> **Our Core Innovation**
>
> AirTrust measures the reliability of air-quality data, NOT whether the air is safe.

Always consult official AQI readings and public-health guidance before outdoor activities.

---

## 💡 02. Our Solution

FROSTGUARD AI combines real-time air-quality observations, intelligent data validation, and activity-aware recommendations.

### Three Core Innovations

| Innovation | Description |
|---|---|
| 💠 AirTrust | Deterministic 0–100 data reliability score |
| 🧠 FrostEngine | Intelligent comparison and activity recommendations |
| 🛰️ Data Transparency | Observation age, station distance, source and missing-data visibility |

### Target Users

- 🏏 Campus cricket teams
- 🏃 Runners and athletes
- 🚴 Cyclists
- 🚶 Daily walkers
- 🏫 Educational institutions
- 🌍 Outdoor activity communities

---

## 📊 03. AirTrust Reliability Engine

AirTrust evaluates the reliability of environmental observations using four weighted dimensions.

### Mathematical Formula

```text
AirTrust = round(
  0.40 × Freshness +
  0.25 × Distance +
  0.20 × Completeness +
  0.15 × Consistency
)
```

### Reliability Parameters

| Parameter | Weight | Purpose |
|---|---:|---|
| Freshness | 40% | Checks observation timestamp age |
| Distance | 25% | Measures distance from selected ground to reporting station |
| Completeness | 20% | Checks availability of core pollutants |
| Consistency | 15% | Evaluates PM2.5 / PM10 consistency |

### Confidence Classification

| Confidence | AirTrust Score |
|---|---:|
| 🟢 HIGH | 80–100 |
| 🟡 MODERATE | 65–79 |
| 🟠 LOW | 40–64 |
| 🔴 VERY LOW | 0–39 |
| ⚪ INSUFFICIENT DATA | Not scored |

AirTrust returns `INSUFFICIENT_DATA` when essential timestamps, coordinates, or PM2.5 and PM10 measurements are missing.

---

## 🧠 04. FrostEngine Recommendation System

FrostEngine compares current air-quality observations across multiple outdoor locations.

### Supported Activities

- 🏏 Cricket
- 🏃 Running
- 🚶 Walking
- 🚴 Cycling

### Intelligent Decision Logic

1. Evaluates current environmental observations.
2. Considers activity intensity.
3. Uses AirTrust to assess data reliability.
4. Demotes weak observations below 40.
5. Displays uncertainty warnings when the leading option has AirTrust below 65.
6. Identifies higher-confidence alternatives.

**Important:** FrostEngine compares current conditions, not future forecasts.

---

## 🛰️ 05. Real-Time Data Sources

FROSTGUARD AI prioritizes genuine environmental observations.

**Zero fabricated or simulated readings.**

### 1. WAQI / AQICN

- Real-time physical monitoring station observations.
- API: `api.waqi.info`
- Requires server-side `WAQI_API_TOKEN`.
- Rejects the misleading demo token response.

### 2. CPCB / data.gov.in

- Government environmental data.
- Resource ID:

`3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`

- Uses verified CPCB sub-index data.
- Normalizes IST timestamps correctly.
- Verified schema fixture: `data/fixtures/cpcb-sample.json`.

### 3. Open-Meteo Air Quality API

- CAMS-based air-quality observations.
- Zero-key fallback.
- Live and historical hourly observations.
- Supports all 12 curated Indian grounds.
- Performs carbon monoxide unit conversion before CPCB breakpoint estimation.

Provider availability, station coverage and observation freshness can vary.

---

## 🏗️ 06. AWS Serverless Architecture

<div align="center">

### POWERED BY AMAZON WEB SERVICES

**AWS Region: Mumbai — ap-south-1**

</div>

```mermaid
flowchart TD

    UI["React + Vite Frontend"]

    UI --> AMP["AWS Amplify Hosting"]

    UI --> API["Amazon API Gateway"]

    API --> COG["Amazon Cognito"]

    API --> APP["Lambda: frostguard-api"]

    API --> EXP["Lambda: report-export"]

    EB["Amazon EventBridge"]

    EB --> ING["Lambda: aqi-ingest"]

    EB --> ALERT["Lambda: alert-evaluator"]

    ING --> SSM["SSM Parameter Store"]

    ING --> DB[("Amazon DynamoDB")]

    APP --> DB

    ALERT --> DB

    EXP --> DB

    ALERT --> SNS["Amazon SNS"]

    EXP --> S3["Private Amazon S3"]
```

### AWS Services Used

| AWS Service | Implementation |
|---|---|
| AWS Amplify | Frontend hosting |
| Amazon Cognito | Authentication and user management |
| Amazon API Gateway | HTTPS REST API |
| AWS Lambda | Serverless backend processing |
| Amazon DynamoDB | Persistent application storage |
| Amazon EventBridge | Automated 30-minute schedules |
| Amazon SNS | Email notifications |
| Amazon S3 | Secure report storage |
| AWS Systems Manager | Secure API-key storage |
| Amazon CloudWatch | Monitoring and alarms |

### Backend Lambda Functions

1. `aqi-ingest`
2. `frostguard-api`
3. `alert-evaluator`
4. `report-export`

### Infrastructure Highlights

- 21 explicit API routes.
- 10 public routes.
- 11 Cognito JWT-protected routes.
- DynamoDB GSI1.
- 30-day TTL.
- Point-in-Time Recovery.
- Encrypted storage.
- Scheduled ingestion and alert evaluation.

---

## ✨ 07. Application Features

| Module | Features |
|---|---|
| 🏠 Landing | Product introduction and AirTrust explanation |
| 📊 Dashboard | Live AQI, pollutants, AirTrust gauge and saved grounds |
| ⚖️ Compare | Compare 2–4 grounds side by side |
| 🧠 Planner | FrostEngine activity recommendations |
| 📈 History | Historical trends and CSV export |
| 🗺️ Map | Interactive Leaflet and OpenStreetMap |
| 🔔 Alerts | Threshold monitoring and notification controls |
| ℹ️ About | Technical details, formula and data attribution |

### Dashboard

- Current AQI.
- Pollutant breakdown.
- AirTrust score.
- Saved-ground quick switching.
- Refresh functionality.

### Compare

- Multiple ground comparison.
- Station distance.
- Observation age.
- Reliability confidence bands.

### Planner

- Activity-based comparison.
- Observed Clear Air Window.
- Historical 24-hour observations.
- Uncertainty warnings.

### History

- Recharts visualizations.
- Historical environmental trends.
- Formula-safe CSV export.
- S3 pre-signed URLs in AWS deployment.

### Interactive Map

- Leaflet integration.
- OpenStreetMap.
- Monitoring station visualization.
- Curated outdoor grounds.
- User geolocation.

### Intelligent Alerts

- AQI threshold rules.
- Stale observation detection.
- Pause and resume.
- Manual evaluation.
- Cooldown deduplication.
- Subscription confirmation checks.

---

## 🛠️ 08. Technology Stack

### Frontend

![React](https://img.shields.io/badge/React-20232A?style=flat&logo=react)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-06B6D4?style=flat&logo=tailwindcss&logoColor=white)

- React 18
- Vite
- TypeScript
- Tailwind CSS
- React Router
- Recharts
- Lucide
- Leaflet

### Backend

- Node.js
- Express
- AWS Lambda
- Zod
- Vitest

### Cloud Infrastructure

- AWS Amplify
- Amazon API Gateway
- Amazon Cognito
- Amazon DynamoDB
- Amazon EventBridge
- Amazon SNS
- Amazon S3
- AWS Systems Manager
- Amazon CloudWatch

---

## 🚀 09. Getting Started

### Prerequisites

- Node.js
- npm
- Git
- Optional WAQI or data.gov.in API credentials

### Clone Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>

cd FROSTGUARD-AI
```

### Install Dependencies

```bash
npm install
```

### Configure Environment

```bash
cp .env.example .env
```

Configure optional server-side provider credentials in `.env`.

Never expose secret API keys through frontend `VITE_*` variables.

### Start Development Server

```bash
npm run dev
```

Local application:

```text
http://localhost:3000
```

---

## 🧪 10. Testing and Verification

The project includes 32 automated Vitest tests across seven test files.

### Test Coverage

| Test File | Tests |
|---|---:|
| distance.test.ts | 3 |
| aqi.test.ts | 7 |
| normalize.test.ts | 4 |
| airtrust.test.ts | 7 |
| frostengine.test.ts | 3 |
| alert.test.ts | 5 |
| auth.test.ts | 3 |
| **TOTAL** | **32** |

### Run Tests

```bash
npm test
```

### TypeScript Verification

```bash
npx tsc --noEmit
```

### Production Build

```bash
npm run build
```

---

## ☁️ 11. AWS Deployment

**Target Region: ap-south-1 (Mumbai)**

The project includes AWS SAM infrastructure templates and deployment scripts.

AWS CLI, SAM CLI and configured AWS credentials are required.

### Configure Region

```bash
export AWS_DEFAULT_REGION=ap-south-1
```

### Configure Frontend Origin

```bash
export ALLOWED_ORIGIN="https://main.<your-amplify-domain>.amplifyapp.com"
```

### Deploy

```bash
./scripts/deploy.sh
```

### Secure API Credentials

Store provider keys using AWS Systems Manager Parameter Store.

```bash
aws ssm put-parameter \
  --region ap-south-1 \
  --name /frostguard/waqi-api-token \
  --type SecureString \
  --value "<WAQI_TOKEN>"
```

```bash
aws ssm put-parameter \
  --region ap-south-1 \
  --name /frostguard/datagov-api-key \
  --type SecureString \
  --value "<DATA_GOV_API_KEY>"
```

### AWS Amplify Environment Variables

```env
VITE_API_URL=<API_GATEWAY_URL>

VITE_USER_POOL_ID=<COGNITO_USER_POOL_ID>

VITE_USER_POOL_CLIENT_ID=<COGNITO_APP_CLIENT_ID>

VITE_AWS_REGION=ap-south-1
```

**Security:** Never store private provider credentials inside frontend environment variables.

---

## 🔐 12. Security Architecture

FROSTGUARD AI incorporates multiple security safeguards.

- Server-side API credentials.
- SSM SecureString secret management.
- Salted scrypt password hashing for local preview.
- Timing-safe password comparison.
- Amazon Cognito authentication in AWS.
- In-memory JWT handling.
- No localStorage or sessionStorage token persistence.
- JWT-based user ownership.
- Zod input validation.
- Strict HTTPS CORS.
- Formula-safe CSV export.
- HTML-escaped Leaflet popups.
- Private S3 bucket.
- TLS-only bucket policy.
- Least-privilege Lambda IAM permissions.

See:

- `docs/security.md`
- `docs/api.md`

---

## 💰 13. Estimated AWS Operating Costs

Costs depend on usage, region, account eligibility and data transfer.

For light demonstration workloads:

- Lambda and EventBridge may fit applicable free-tier allowances.
- DynamoDB on-demand costs depend on reads and writes.
- API Gateway costs depend on request volume.
- S3 storage and transfer depend on exported reports.
- Amplify build minutes and bandwidth may incur charges.
- SNS and CloudWatch usage may incur additional charges.

**Recommendation:** Configure an AWS Budget alert, such as US$5, before public deployment.

These are estimates, not guaranteed free-service commitments.

---

## ⚠️ 14. Limitations and Future Improvements

### Current Limitations

- FrostEngine compares current observations, not future forecasts.
- Monitoring stations may be far from selected grounds.
- Provider availability can vary.
- Some observations may have incomplete pollutant measurements.

### Future Roadmap

- OpenAQ v3 integration.
- Improved CloudWatch log retention.
- Seamless Cognito and Amplify Auth integration.
- Multilingual winter advisories.
- Additional environmental intelligence.
- Expanded monitoring station coverage.

---

## 🎥 15. WINTERHACKS 2026 Demo

**Event:** WINTERHACKS 2026  
**Organized by:** WeMakeDevs  
**In collaboration with:** AWS Builder Center  
**Theme:** Winter and Festive Season  
**Event Dates:** December 17–20, 2026  
**Platform:** Online Across India

### Our Demo Story

Imagine a campus cricket captain planning morning practice during winter smog.

Instead of trusting one AQI number, the captain can:

1. Open the FrostGuard dashboard.
2. Inspect current air-quality observations.
3. Compare multiple cricket grounds.
4. Check station distance and observation freshness.
5. Evaluate AirTrust reliability.
6. Use FrostEngine to compare current conditions.
7. Review uncertainty warnings before making an informed decision.

### Hackathon Submission Focus

- Real-world winter problem.
- Practical environmental intelligence.
- Transparent data reliability.
- Working application features.
- AWS serverless architecture.
- Secure backend infrastructure.
- Clear and explainable recommendations.

---

## 🤖 16. AI-Assisted Development Disclosure

AI-assisted development workflows using Google AI Studio / Gemini supported:

- Architecture scaffolding.
- Code development assistance.
- Test authoring.
- Documentation review.

Data-source attribution, CPCB normalization rules, automated tests, security assertions and AWS SAM configuration were checked during development.

No air-quality readings or cloud deployment outcomes are intentionally fabricated.

---

## 📜 17. License

This project is released under the **MIT License**.

See [LICENSE](LICENSE) for details.

---

<div align="center">

# ❄️ Making Every Winter Decision Smarter

**FROSTGUARD AI**

*Know the air. Trust the data. Make smarter outdoor decisions.*

Built with ❤️ and AWS for

### WINTERHACKS 2026

**WeMakeDevs × AWS Builder Center**

[![AWS](https://img.shields.io/badge/POWERED%20BY-AWS-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://aws.amazon.com/)
[![MIT](https://img.shields.io/badge/OPEN%20SOURCE-MIT-22C55E?style=for-the-badge)](LICENSE)

**❄️ Stay Informed. Stay Aware. Make Smarter Outdoor Decisions.**

</div>
