
￼
❄️ FROSTGUARD AI
Know the air. Trust the data. Make smarter outdoor decisions.
Real-time air-quality intelligence for safer, better-informed winter outdoor plans.
� � � �


Built for WINTERHACKS 2026 · WeMakeDevs × AWS Builder Center
Bharat Builds Tour · 17–20 December 2026 · Online across India

🌨️ The winter problem
Winter smog and temperature inversions can make a simple decision—“Should our team practise outside this morning?”—surprisingly difficult.
A single AQI number does not tell people whether the underlying observation is:
from a monitoring station far away from their ground;
several hours old; or
missing important pollutant measurements.
FROSTGUARD AI helps campus cricket captains, runners, cyclists and walkers compare current air-quality observations while making the reliability and limitations of the data visible.
[!IMPORTANT] AirTrust measures data reliability—not air safety. It is not a medical assessment or a substitute for official AQI readings and public-health guidance. Always follow local advisories when deciding whether to exercise outdoors.
✨ What makes FrostGuard different?

💠 AirTrust
🧭 FrostEngine
🛰️ Source transparency
A 0–100 data-reliability score
Compares current conditions across grounds
Shows observation age, distance and data gaps

Instead of presenting a number without context, FrostGuard explains how fresh, nearby, complete and consistent the underlying data is.
📊 AirTrust: reliability you can inspect
AirTrust is a deterministic weighted score:
AirTrust = round(
  0.40 × Freshness +
  0.25 × Distance +
  0.20 × Completeness +
  0.15 × Consistency
)
Dimension
Weight
What it checks
Freshness
40%
Age of the source observation timestamp (IST normalized to UTC)
Distance
25%
Haversine distance between the selected ground and reporting station
Completeness
20%
Availability of core pollutant measurements
Consistency
15%
Like-for-like PM2.5 / PM10 consistency checks
Data sufficiency: AirTrust returns INSUFFICIENT_DATA when essential timestamp, coordinate, or PM2.5/PM10 inputs are unavailable.
Confidence bands
Band
Score
🟢 HIGH
80–100
🟡 MODERATE
65–79
🟠 LOW
40–64
🔴 VERY_LOW
0–39
⚪ INSUFFICIENT_DATA
Not scored
🧠 FrostEngine: compare before you decide
FrostEngine compares current observations for four activities:
🏏 Cricket
🏃 Running
🚶 Walking
🚴 Cycling
It adjusts guidance for activity intensity, demotes weak readings (AirTrust < 40), and warns when the leading option has low confidence (AirTrust < 65). It can also point users toward higher-confidence alternatives.
Every recommendation is labelled: “Current-conditions comparison, not a forecast.”
🛰️ Real data. Clear attribution. No fabricated readings.
FrostGuard uses live or archived provider observations; it does not invent readings to fill gaps.
WAQI / AQICN — Physical monitoring-station observations through api.waqi.info. The known "demo" token response is rejected rather than being mistaken for local live data.
CPCB / data.gov.in — Government dataset resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69. The verified fixture schema records min_value, max_value and avg_value as CPCB sub-indices (0–500), timestamped in IST—not raw pollutant concentrations.
Open-Meteo Air Quality API (CAMS) — Zero-key fallback for live and past-24-hour hourly observations across the 12 curated Indian grounds. CO is converted from µg/m³ to mg/m³ before CPCB October 2014 breakpoint estimation.
Provider availability and station coverage can vary. The interface should identify the source and expose uncertainty rather than silently presenting fallback data as a nearby physical monitor.
🏗️ AWS serverless architecture
Target AWS region: ap-south-1 (Mumbai)
flowchart LR
  UI["React + Vite frontend<br/>AWS Amplify"] -->|JWT / HTTPS| API["API Gateway HTTP API<br/>Cognito JWT authorizer"]
  API --> APP["Lambda<br/>frostguard-api"]
  API --> EXP["Lambda<br/>report-export"]
  EB["EventBridge<br/>30-minute schedules"] --> ING["Lambda<br/>aqi-ingest"]
  EB --> ALERT["Lambda<br/>alert-evaluator"]
  ING --> SSM["SSM Parameter Store<br/>SecureString"]
  ING --> DB[("DynamoDB<br/>FrostguardTable + GSI1 + TTL")]
  APP --> DB
  ALERT --> DB
  EXP --> DB
  ALERT -->|Confirmed subscriptions only| SNS["Amazon SNS"]
  EXP -->|Encrypted reports<br/>short-lived pre-signed URL| S3["Private Amazon S3 bucket"]
AWS services
AWS service
Role in FrostGuard
AWS Amplify Hosting
Hosts the React single-page application
Amazon Cognito
Email user pool and public SRP web client
Amazon API Gateway HTTP API
21 explicit routes: 10 public and 11 JWT-protected
AWS Lambda
Four Node.js handlers: ingestion, API, alert evaluation and report export
Amazon DynamoDB
On-demand single-table storage, GSI1, TTL, encryption and point-in-time recovery
Amazon EventBridge
Two 30-minute schedules for ingestion and alert evaluation
Amazon SNS
Publishes alerts only for confirmed subscriptions
Amazon S3
Private encrypted report storage with blocked public access and lifecycle expiry
AWS Systems Manager Parameter Store
Stores optional upstream API keys as SecureString
Amazon CloudWatch
Lambda error alarms and HTTP API 5xx monitoring
See template.yaml, docs/api.md and docs/security.md for implementation details.
🖥️ Product features
Page
What users can do
Landing /
Understand the winter-air problem, AirTrust and the product
Dashboard /dashboard
View current AQI, pollutants, AirTrust, saved grounds and refresh status
Compare /compare
Compare 2–4 grounds by distance, observation age and reliability
Planner /planner
Compare activity-specific options and inspect observed past-24-hour conditions
History /history
View past-24-hour trends and export CSV reports
Map /map
Explore curated grounds and stations on Leaflet / OpenStreetMap
Alerts /alerts
Configure thresholds, pause/resume rules and manually evaluate alerts
About /about
Review the formula, data attribution and AWS architecture
Alert handling includes cooldown deduplication and explicit pending-confirmation / skipped states. The map uses escaped popups and explicit user geolocation.
🧰 Technology stack
Frontend: React 18 · Vite · TypeScript · Tailwind CSS · React Router · Recharts · Lucide · Leaflet
Backend: Node.js · Express local preview · AWS Lambda · Zod
Cloud: AWS Amplify · API Gateway · Cognito · DynamoDB · EventBridge · SNS · S3 · SSM · CloudWatch
Testing: Vitest · TypeScript compiler · production build checks
🚀 Run locally
Prerequisites
Node.js and npm
Git
Optional provider credentials for WAQI or data.gov.in
Setup
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd FROSTGUARD-AI

npm install
cp .env.example .env

# Add optional provider keys to .env on the server side only.
npm run dev
The local Express + Vite preview is available at http://localhost:3000.
Verify the project
npm test
npx tsc --noEmit
npm run build
The project report records 32 Vitest tests across 7 test files:
Test file
Tests
distance.test.ts
3
aqi.test.ts
7
normalize.test.ts
4
airtrust.test.ts
7
frostengine.test.ts
3
alert.test.ts
5
auth.test.ts
3
Total
32
The CPCB normalization tests use the checked-in fixture at data/fixtures/cpcb-sample.json.
☁️ AWS deployment
Deployment note: The project includes AWS SAM deployment blueprints and scripts. Run deployment from a machine with AWS CLI, AWS SAM CLI and configured credentials. Do not describe the cloud stack as live until deployment has actually succeeded.
Set the region and frontend origin:
export AWS_DEFAULT_REGION=ap-south-1
export ALLOWED_ORIGIN="https://main.<your-amplify-domain>.amplifyapp.com"

./scripts/deploy.sh
Store optional provider credentials in SSM Parameter Store as SecureString values:
aws ssm put-parameter \
  --region ap-south-1 \
  --name /frostguard/waqi-api-token \
  --type SecureString \
  --value "<WAQI_TOKEN>"

aws ssm put-parameter \
  --region ap-south-1 \
  --name /frostguard/datagov-api-key \
  --type SecureString \
  --value "<DATA_GOV_API_KEY>"
Configure these frontend variables in Amplify:
VITE_API_URL=<API_GATEWAY_URL>
VITE_USER_POOL_ID=<COGNITO_USER_POOL_ID>
VITE_USER_POOL_CLIENT_ID=<COGNITO_APP_CLIENT_ID>
VITE_AWS_REGION=ap-south-1
Never put provider secrets in VITE_* variables—Vite exposes those values to browser code.
To remove the deployed stack, use ./scripts/cleanup.sh. Empty the S3 reports bucket first, as required by the cleanup workflow.
🔐 Security by design
Upstream API keys remain server-side in environment configuration / SSM SecureString.
Local preview uses salted scrypt password hashing and timingSafeEqual; AWS authentication uses Cognito.
Bearer JWTs are held in memory, not localStorage or sessionStorage.
User ownership is derived from the verified JWT sub.
Zod validates inputs; authenticated CORS uses an explicit HTTPS origin.
CSV values are formula-neutralized and Leaflet popup content is HTML-escaped.
S3 blocks public access, enforces TLS and uses server-side encryption.
Lambda roles follow least-privilege access patterns.
More detail: docs/security.md.
💸 Cost awareness
The following are rough light-demo estimates, not guaranteed prices or a promise of free usage:
EventBridge and scheduled Lambda workloads may fit within applicable free-tier allowances at low volume.
DynamoDB on-demand usage for a small demo may be low, depending on reads and writes.
API Gateway, S3, SNS and CloudWatch costs depend on traffic, retention and data transfer.
Amplify build minutes and bandwidth can add cost.
Set an AWS Budget alert (for example, US$5) before sharing a public deployment. Check current AWS pricing and free-tier eligibility for your account and region.
⚠️ Limitations & next steps
FrostEngine compares current observations; it does not predict future air quality.
Physical monitoring stations may be sparse or distant from a selected ground.
Provider uptime, timestamp quality and pollutant coverage can vary.
Potential next steps: OpenAQ v3 adapter, CloudWatch log-retention policies, smoother Cognito / Amplify Auth integration and multilingual winter advisories.
🎥 Hackathon demo checklist
For the WINTERHACKS submission video (under 3 minutes), show:
The winter use case: a campus cricket captain choosing a practice ground.
The dashboard and the source / timestamp behind an observation.
Two or more grounds in Compare, highlighting distance and AirTrust.
FrostEngine activity guidance and its uncertainty warning.
The AWS architecture and where the AWS services fit.
Keep the demo focused on a working end-to-end flow. Clearly distinguish a local demonstration from a deployment that is actually live on AWS.
🤖 AI-tool disclosure
AI-assisted coding workflows (Google AI Studio / Gemini) supported architecture scaffolding, test authoring and documentation review. Data-source attribution, CPCB normalization rules, tests, security assertions and AWS SAM configuration were checked as part of the development workflow. No air-quality readings or cloud deployment outcomes are intentionally fabricated.
📜 License
Released under the MIT License.

❄️ Built for clearer decisions on colder mornings.
FROSTGUARD AI · WINTERHACKS 2026 · WeMakeDevs × AWS Builder Center
Know the air. Trust the data. Make smarter outdoor decisions.