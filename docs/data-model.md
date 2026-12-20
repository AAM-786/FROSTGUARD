# Verified Data Model — FROSTGUARD AI

## 1. Live Upstream API Cascade

FROSTGUARD AI selects the highest-fidelity **real** data source configured in the server environment—never fabricating readings:

1. **WAQI / AQICN Real-Time Ground Stations** (when `WAQI_API_TOKEN` is set; `"demo"` token explicitly rejected because it always returns Shanghai). Returns **official** station AQI, station coordinates, ISO timestamp, and pollutant readings.
2. **CPCB / `data.gov.in` Resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`** (when `DATA_GOV_IN_API_KEY` is valid and WAQI is not overriding). Nationwide physical monitoring stations.
3. **Open-Meteo Air Quality API (CAMS)** (zero-key default fallback). Real-time hourly atmospheric grid values and past-24-hour archive for any coordinate in India. Carbon monoxide (`carbon_monoxide`) is divided by `1000` (`µg/m³` → `mg/m³`) before CPCB breakpoint estimation.

### Verified `data.gov.in` Raw Record Fields (one row per station per pollutant)

Fixture saved from a live response at `data/fixtures/cpcb-sample.json` (60 real records across 11 Andhra Pradesh stations fetched on 2026-12-20).

| Field | Example | Verified Meaning |
| --- | --- | --- |
| `country` | `"India"` | Country identifier |
| `state` | `"Andhra Pradesh"` | State/UT name |
| `city` | `"Anantapur"` | City name |
| `station` | `"Gulzarpet, Anantapur - APPCB"` | Station name |
| `last_update` | `"20-12-2026 09:00:00"` | Timestamp in `Asia/Kolkata` (`DD-MM-YYYY HH:mm:ss`) |
| `latitude` | `"14.675886"` | String coordinate (India bounds: lat 6–38) |
| `longitude` | `"77.593027"` | String coordinate (India bounds: lng 68–98) |
| `pollutant_id` | `"PM10"` | One of `PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `OZONE`, `NH3` |
| `min_value` | `"71"` | Minimum **0–500 CPCB sub-index** (NOT substituted when `avg_value` is NA) |
| `max_value` | `"95"` | Maximum **0–500 CPCB sub-index** (NOT substituted when `avg_value` is NA) |
| `avg_value` | `"84"` | Average **0–500 CPCB sub-index** (NOT raw `µg/m³` / `mg/m³`) |

**Critical verified schema discovery:** `data.gov.in` resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69` publishes `min_value`, `max_value`, and `avg_value` (not `pollutant_min`/`max`/`avg`), and those values are **0–500 CPCB sub-indices** (for example, `CO avg_value` ranges 20–53, which would wrongly map to AQI 400+ if fed into raw `mg/m³` breakpoints). Accordingly:
- For `cpcb_api`, `normalize.ts` computes AQI as `max(reported sub-indices)` (requiring PM2.5 or PM10), labels pollutant cards as `CPCB sub-index`, and performs apples-to-apples PM sub-index consistency checks in `airtrust.ts`.
- For `open_meteo_cams`, raw concentrations are interpolated via verified CPCB Oct 2014 breakpoints and labeled **Estimated AQI from reported pollutant averages (CPCB breakpoints).**

## 2. Persistence Layers

### Local Preview Persistent Database (`data/runtime-db.json`)
Atomic temp-file-and-rename JSON persistence (`.gitignore`d) implemented in `backend/src/shared/store.ts`, storing:
- Registered users (salted `scrypt` password hashes, UUID `sub`)
- Saved cricket grounds / locations per user
- Alert rules and last 30 evaluation events per rule
- Up to 500 deduplicated real polled observations

### DynamoDB Single-Table Design (`FrostguardTable` — `backend/src/shared/db.ts`)

| Entity | PK | SK | GSI1PK | GSI1SK | TTL |
| --- | --- | --- | --- | --- | --- |
| Station META | `STATION#<id>` | `META` | `CITY#<city>` | `STATION#<id>` | — |
| Observation | `STATION#<id>` | `OBS#<UTC ISO>` | — | — | +30 days |
| Latest | `STATION#<id>` | `LATEST` | — | — | — |
| User Profile | `USER#<sub>` | `PROFILE` | — | — | — |
| Saved Location | `USER#<sub>` | `LOC#<id>` | — | — | — |
| Alert Rule | `USER#<sub>` | `ALERT#<id>` | — | — | — |
| Alert Event | `ALERT#<id>` | `EVT#<UTC ISO>` | — | — | +30 days |
