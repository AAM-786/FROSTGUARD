import { INDIA_BOUNDS } from "./config.js";
import type { Observation, PollutantId } from "./types.js";

/**
 * Verified raw record schema returned by data.gov.in resource:
 * 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69
 * Note: actual API returns `min_value`, `max_value`, `avg_value`.
 * We also tolerate `pollutant_min`, `pollutant_max`, `pollutant_avg` aliases if present.
 */
export interface RawCpcbRecord {
  country?: string;
  state?: string;
  city?: string;
  station?: string;
  last_update?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  pollutant_id?: string;
  min_value?: string | number | null;
  max_value?: string | number | null;
  avg_value?: string | number | null;
  pollutant_min?: string | number | null;
  pollutant_max?: string | number | null;
  pollutant_avg?: string | number | null;
  pollutant_unit?: string;
}

export interface NormalizationError {
  index: number;
  station?: string;
  reason: string;
}

export interface NormalizationResult {
  observations: Observation[];
  skippedCount: number;
  errors: NormalizationError[];
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const POLLUTANT_MAP: Record<string, PollutantId> = {
  "PM2.5": "PM2.5",
  PM25: "PM2.5",
  "PM2_5": "PM2.5",
  PM10: "PM10",
  NO2: "NO2",
  SO2: "SO2",
  CO: "CO",
  OZONE: "OZONE",
  O3: "OZONE",
  NH3: "NH3",
};

/**
 * Parses timestamps in Asia/Kolkata (IST, UTC+05:30, no DST) into UTC ISO strings.
 * Handles verified CPCB format "DD-MM-YYYY HH:mm:ss" as well as ISO strings.
 */
export function parseIstTimestampToUtc(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === "NA") return null;

  // Format: DD-MM-YYYY HH:mm:ss (verified from data.gov.in live API)
  const dmyMatch = trimmed.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/
  );
  if (dmyMatch) {
    const [, dd, mm, yyyy, hh, min, ss = "00"] = dmyMatch;
    const day = Number(dd);
    const month = Number(mm);
    const year = Number(yyyy);
    const hour = Number(hh);
    const minute = Number(min);
    const second = Number(ss);
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }
    const isoIst = `${String(year).padStart(4, "0")}-${String(month).padStart(
      2,
      "0"
    )}-${String(day).padStart(2, "0")}T${String(hour).padStart(
      2,
      "0"
    )}:${String(minute).padStart(2, "0")}:${String(second).padStart(
      2,
      "0"
    )}+05:30`;
    const parsed = new Date(isoIst);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  }

  // ISO-like timestamp without timezone: assume Asia/Kolkata
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const normalized = trimmed.replace(" ", "T");
    const withSeconds = normalized.length === 16 ? `${normalized}:00` : normalized;
    const parsed = new Date(`${withSeconds}+05:30`);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  }

  // Already includes timezone designator
  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  return fallback.toISOString();
}

export function parseNumericValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.toUpperCase() === "NA" ||
    trimmed.toUpperCase() === "N/A" ||
    trimmed === "-"
  ) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function validateIndiaCoords(
  rawLat: unknown,
  rawLng: unknown
): { lat: number; lng: number } | null {
  const lat = parseNumericValue(rawLat);
  const lng = parseNumericValue(rawLng);
  if (lat === null || lng === null) return null;
  if (
    lat < INDIA_BOUNDS.minLat ||
    lat > INDIA_BOUNDS.maxLat ||
    lng < INDIA_BOUNDS.minLng ||
    lng > INDIA_BOUNDS.maxLng
  ) {
    return null;
  }
  return { lat, lng };
}

/**
 * Normalizes raw data.gov.in CPCB records (one row per station per pollutant)
 * into grouped station Observation objects without fabricating or substituting values.
 */
export function normalizeCpcbRecords(
  records: RawCpcbRecord[],
  fetchedAt: string = new Date().toISOString()
): NormalizationResult {
  const errors: NormalizationError[] = [];
  let skippedCount = 0;

  interface Bucket {
    stationId: string;
    stationName: string;
    city: string;
    state: string;
    lat: number | null;
    lng: number | null;
    sourceTimestamp: string | null;
    pollutants: Partial<Record<PollutantId, number | null>>;
    pollutantMin: Partial<Record<PollutantId, number | null>>;
    pollutantMax: Partial<Record<PollutantId, number | null>>;
  }

  const buckets = new Map<string, Bucket>();

  records.forEach((rec, index) => {
    if (!rec || typeof rec !== "object") {
      skippedCount += 1;
      errors.push({ index, reason: "Malformed record object" });
      return;
    }

    const state = (rec.state ?? "").trim();
    const city = (rec.city ?? "").trim();
    const stationName = (rec.station ?? "").trim();
    const rawPollutant = (rec.pollutant_id ?? "").trim().toUpperCase();

    if (!state || !city || !stationName) {
      skippedCount += 1;
      errors.push({
        index,
        station: stationName || undefined,
        reason: "Missing state, city, or station identifier",
      });
      return;
    }

    const pollutantId = POLLUTANT_MAP[rawPollutant];
    if (!pollutantId) {
      skippedCount += 1;
      errors.push({
        index,
        station: stationName,
        reason: `Unrecognized pollutant_id: ${rawPollutant || "(empty)"}`,
      });
      return;
    }

    const stationId = slugify(`${state}-${city}-${stationName}`);
    const coords = validateIndiaCoords(rec.latitude, rec.longitude);
    if (!coords) {
      errors.push({
        index,
        station: stationName,
        reason: `Invalid or out-of-bounds India coordinates (${String(
          rec.latitude
        )}, ${String(rec.longitude)})`,
      });
    }

    const ts = parseIstTimestampToUtc(rec.last_update);
    if (!ts) {
      errors.push({
        index,
        station: stationName,
        reason: `Unparseable IST timestamp: ${String(rec.last_update)}`,
      });
    }

    let bucket = buckets.get(stationId);
    if (!bucket) {
      bucket = {
        stationId,
        stationName,
        city,
        state,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
        sourceTimestamp: ts,
        pollutants: {},
        pollutantMin: {},
        pollutantMax: {},
      };
      buckets.set(stationId, bucket);
    } else {
      if (bucket.lat === null && coords) {
        bucket.lat = coords.lat;
        bucket.lng = coords.lng;
      }
      if (!bucket.sourceTimestamp && ts) {
        bucket.sourceTimestamp = ts;
      } else if (ts && bucket.sourceTimestamp && ts > bucket.sourceTimestamp) {
        bucket.sourceTimestamp = ts;
      }
    }

    // Use avg_value (or pollutant_avg alias). Never substitute min/max when NA.
    const rawAvg = rec.avg_value !== undefined ? rec.avg_value : rec.pollutant_avg;
    const rawMin = rec.min_value !== undefined ? rec.min_value : rec.pollutant_min;
    const rawMax = rec.max_value !== undefined ? rec.max_value : rec.pollutant_max;

    bucket.pollutants[pollutantId] = parseNumericValue(rawAvg);
    bucket.pollutantMin[pollutantId] = parseNumericValue(rawMin);
    bucket.pollutantMax[pollutantId] = parseNumericValue(rawMax);
  });

  const observations: Observation[] = [];
  for (const bucket of buckets.values()) {
    // Verified live schema for data.gov.in resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69:
    // min_value / max_value / avg_value are published as CPCB 0-500 pollutant sub-indices
    // (e.g. CO avg_value ranges 20-53, not raw 0.2-1.5 mg/m3).
    const pm25 = bucket.pollutants["PM2.5"];
    const pm10 = bucket.pollutants.PM10;
    const hasParticulate =
      (typeof pm25 === "number" && Number.isFinite(pm25) && pm25 >= 0) ||
      (typeof pm10 === "number" && Number.isFinite(pm10) && pm10 >= 0);

    let maxSub: number | null = null;
    let dominant: PollutantId | undefined;
    if (hasParticulate) {
      for (const [pid, val] of Object.entries(bucket.pollutants) as Array<
        [PollutantId, number | null]
      >) {
        if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
          if (maxSub === null || val > maxSub) {
            maxSub = Math.round(Math.min(500, val));
            dominant = pid;
          }
        }
      }
    }

    observations.push({
      stationId: bucket.stationId,
      stationName: bucket.stationName,
      city: bucket.city,
      state: bucket.state,
      lat: bucket.lat,
      lng: bucket.lng,
      sourceTimestamp: bucket.sourceTimestamp,
      fetchedAt,
      pollutants: bucket.pollutants,
      pollutantMin: bucket.pollutantMin,
      pollutantMax: bucket.pollutantMax,
      aqi: maxSub,
      aqiBasis: maxSub !== null ? "estimated" : null,
      dominantPollutant: dominant,
      source: "cpcb_api",
      sourceLabel: "CPCB / data.gov.in Real-Time Station (sub-index scale)",
    });
  }

  return {
    observations,
    skippedCount,
    errors,
  };
}
