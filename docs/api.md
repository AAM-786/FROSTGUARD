# API Reference — FROSTGUARD AI

All endpoints return a consistent JSON envelope:

```json
{ "data": { ... }, "error": null }
```

On error:

```json
{ "data": null, "error": { "code": "ERROR_CODE", "message": "Human-readable detail." } }
```

## Public Endpoints

| Method | Path | Query / Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | — | Service status, active upstream provider, ingest summary, AirTrust config, and `dbStats`. |
| `GET` | `/api/v1/locations` | — | Curated list of 12 Indian cricket grounds and monitoring areas. |
| `GET` | `/api/v1/stations` | `?city=<str>` | Live normalized stations across CPCB, WAQI, and Open-Meteo caches. |
| `GET` | `/api/v1/stations/:id` | — | Single station observation by `stationId`. |
| `GET` | `/api/v1/nearby` | `?lat=&lng=&radiusKm=50&limit=8` | Nearest CPCB ground stations within radius (India bounds enforced). |
| `GET` | `/api/v1/airtrust` | `?lat=&lng=&stationId=&targetName=` | Deterministic AirTrust breakdown for a station relative to target coordinates. |
| `GET` | `/api/v1/assess` | `?locationId=&stationId=` | Full current observation + AirTrust assessment for a curated ground. |
| `GET` | `/api/v1/compare` | `?locationIds=a,b,c` (1–4) | Side-by-side live assessments for up to 4 grounds. |
| `GET` | `/api/v1/recommend` | `?locationIds=a,b&activity=cricket` | FrostEngine current-conditions comparison (never a forecast). |
| `GET` | `/api/v1/history` | `?stationId=&locationId=` | Real polled history or Open-Meteo CAMS 24-hour hourly archive. |
| `POST` | `/api/v1/refresh` | — | Forces a fresh upstream ingestion pass and returns updated summary. |

## Authentication Endpoints

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | `{ email, password (8+), displayName }` | Registers user with salted `scrypt` hash and returns HS256 JWT (in-memory on client). |
| `POST` | `/api/v1/auth/login` | `{ email, password }` | Verifies password via `timingSafeEqual` and returns HS256 JWT. |
| `GET` | `/api/v1/auth/me` | `Authorization: Bearer <jwt>` | Returns authenticated user's `sub`, `email`, and `displayName`. |

## Protected Endpoints (`Authorization: Bearer <jwt>`)

User identity (`sub`) is derived strictly from the verified JWT token—never from request bodies or query strings.

| Method | Path | Query / Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/me/locations` | — | List authenticated user's saved grounds. |
| `PUT` | `/api/v1/me/locations` | `{ locationId, name, city, lat, lng, activity }` | Save or update a ground for the user. |
| `DELETE` | `/api/v1/me/locations` | `?id=<savedIdOrLocationId>` | Remove a saved ground owned by the user. |
| `GET` | `/api/v1/me/alerts` | — | List user's alert rules and recent evaluation events. |
| `POST` | `/api/v1/me/alerts` | `{ locationId, thresholdAqi, staleHours, cooldownMin, email }` | Create alert rule and immediately evaluate against current live observation. |
| `POST` | `/api/v1/me/alerts/evaluate` | — | Run `evaluateAlertRule` across all active rules owned by the caller. |
| `PATCH` | `/api/v1/me/alerts` | `{ id, active?, thresholdAqi?, staleHours? }` | Pause/resume or adjust an alert rule. |
| `DELETE` | `/api/v1/me/alerts` | `?id=<alertId>` | Delete an alert rule and its associated events. |
| `POST` | `/api/v1/me/report` | `{ locationId?, stationId? }` | Export formula-safe CSV report of 24-hour real observations. |

## Standard Status Codes

- `200 OK` / `201 Created` — Request succeeded.
- `400 Bad Request` — Zod schema validation failed.
- `401 Unauthorized` — Missing, invalid, or expired Bearer token.
- `404 Not Found` — Location, station, alert, or route not found.
- `409 Conflict` — Duplicate account email on registration.
- `503 Service Unavailable` — Upstream air-quality providers temporarily unreachable.
