# Security Posture — FROSTGUARD AI

## Secrets & Credentials
- Upstream API keys (`WAQI_API_TOKEN`, `OPENAQ_API_KEY`, `DATA_GOV_IN_API_KEY`) and `JWT_SECRET` live strictly on the server via environment variables or **AWS SSM Parameter Store SecureString** in production.
- Zero API keys, AWS credentials, or `VITE_` secret tokens are embedded in frontend bundles.
- WAQI's misleading `"demo"` token (which returns Shanghai for any coordinate) is explicitly blocked in `fetchWaqiForCoord`.

## Authentication & Authorization
- Passwords in local preview mode are hashed with `crypto.scrypt` using a unique per-user random salt and verified with `crypto.timingSafeEqual`.
- Session JWTs are held exclusively in React **in-memory state** (never written to `localStorage` or `sessionStorage`), eliminating XSS token exfiltration via persistent web storage.
- Every `/api/v1/me/*` endpoint derives the owning user ID strictly from the verified JWT `sub` claim. Callers cannot read or modify another user's saved grounds or alerts.
- In AWS deployment (`template.yaml`), Amazon Cognito User Pool issues tokens validated by an API Gateway HTTP API JWT Authorizer.

## Input Validation & Output Encoding
- All query parameters and JSON payloads are validated with **Zod** (`min`/`max` bounds, India geographic limits `lat 6–38`, `lng 68–98`, email format, enum constraints).
- CSV exports neutralize spreadsheet formula injection by prefixing cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`).
- Interactive Leaflet map popups escape all interpolated station names and values before DOM insertion.
- React JSX auto-escapes all rendered strings; zero raw HTML injection APIs (`dangerouslySetInnerHTML`, `innerHTML`) are used.

## Transport & Headers
- Express disables `X-Powered-By`, enforces strict origin matching for CORS (never wildcard `*` with authenticated routes), sets `X-Content-Type-Options: nosniff`, and sets `Referrer-Policy: strict-origin-when-cross-origin`.
- Amplify Hosting (`customHttp.yml`) configures HSTS, CSP, `X-Frame-Options: DENY`, and `Permissions-Policy`.

## Honest Alert & Error Handling
- Alert evaluation never reports `"SENT"` unless an actual confirmed Amazon SNS publish succeeds; unconfirmed or local preview evaluations are logged honestly as `"SKIPPED"`.
- Upstream HTTP `400`/`401`/`403`/`404` responses are not retried in loops; the ingestion service records a concise error and falls back cleanly without leaking secrets or stack traces.
- `data/runtime-db.json` is listed in `.gitignore` so persisted user hashes and alerts are never committed to version control.
