import { calculateAirTrust } from "../core/airtrust.js";
import { estimateCpcbAqi } from "../core/aqi.js";
import { AIRTRUST_CONFIG } from "../core/config.js";
import { parseIstTimestampToUtc } from "../core/normalize.js";
import type { Observation, PollutantId } from "../core/types.js";

const FETCH_TIMEOUT_MS = 10_000;

export interface SharedHistoryPoint {
  timestamp: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  airTrustScore: number | null;
  stale: boolean;
  source: "cpcb_api" | "waqi_api" | "open_meteo_cams";
}

export async function fetchWithTimeout(
  url: string,
  headers?: Record<string, string>
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} from upstream provider`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWaqiObservation(
  lat: number,
  lng: number,
  city: string,
  state: string,
  rawToken: string
): Promise<Observation | null> {
  const token = rawToken.trim();
  // Never fall back to WAQI's misleading "demo" token (always returns Shanghai).
  if (!token || token.toLowerCase() === "demo") return null;

  try {
    const url = `https://api.waqi.info/feed/geo:${lat};${lng}/?token=${encodeURIComponent(
      token
    )}`;
    const res = await fetchWithTimeout(url);
    const payload = (await res.json()) as {
      status?: string;
      data?: {
        aqi?: number | string;
        idx?: number;
        dominentpol?: string;
        city?: { name?: string; geo?: [number, number] };
        time?: { iso?: string };
        iaqi?: Record<string, { v?: number }>;
      };
    };
    if (payload.status !== "ok" || !payload.data) return null;
    const d = payload.data;
    const rawAqi = typeof d.aqi === "number" ? d.aqi : Number(d.aqi);
    const aqi = Number.isFinite(rawAqi) ? Math.round(rawAqi) : null;
    const iaqi = d.iaqi ?? {};
    const pollutants: Partial<Record<PollutantId, number | null>> = {
      "PM2.5": typeof iaqi.pm25?.v === "number" ? iaqi.pm25.v : null,
      PM10: typeof iaqi.pm10?.v === "number" ? iaqi.pm10.v : null,
      NO2: typeof iaqi.no2?.v === "number" ? iaqi.no2.v : null,
      SO2: typeof iaqi.so2?.v === "number" ? iaqi.so2.v : null,
      CO: typeof iaqi.co?.v === "number" ? iaqi.co.v : null,
      OZONE: typeof iaqi.o3?.v === "number" ? iaqi.o3.v : null,
    };
    const domMap: Record<string, PollutantId> = {
      pm25: "PM2.5",
      pm10: "PM10",
      no2: "NO2",
      so2: "SO2",
      co: "CO",
      o3: "OZONE",
    };
    const stationLat =
      Array.isArray(d.city?.geo) && typeof d.city.geo[0] === "number"
        ? d.city.geo[0]
        : lat;
    const stationLng =
      Array.isArray(d.city?.geo) && typeof d.city.geo[1] === "number"
        ? d.city.geo[1]
        : lng;

    return {
      stationId: `waqi-${d.idx ?? `${lat.toFixed(2)}-${lng.toFixed(2)}`}`,
      stationName: d.city?.name ?? `WAQI Station (${city})`,
      city,
      state,
      lat: stationLat,
      lng: stationLng,
      sourceTimestamp: d.time?.iso ? new Date(d.time.iso).toISOString() : null,
      fetchedAt: new Date().toISOString(),
      pollutants,
      aqi,
      aqiBasis: aqi !== null ? "official" : null,
      dominantPollutant: d.dominentpol ? domMap[d.dominentpol] : undefined,
      source: "waqi_api",
      sourceLabel: "WAQI / AQICN Real-Time Ground Station",
    };
  } catch {
    return null;
  }
}

export async function fetchOpenMeteoObservation(
  lat: number,
  lng: number,
  labelName: string,
  city: string,
  state: string
): Promise<{ observation: Observation; history: SharedHistoryPoint[] } | null> {
  try {
    const key = `cams-${lat.toFixed(2)}-${lng.toFixed(2)}`;
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(
      String(lat)
    )}&longitude=${encodeURIComponent(
      String(lng)
    )}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=pm10,pm2_5,nitrogen_dioxide&past_hours=24&forecast_hours=0&timezone=Asia/Kolkata`;

    const res = await fetchWithTimeout(url);
    const payload = (await res.json()) as {
      current?: {
        time?: string;
        pm2_5?: number | null;
        pm10?: number | null;
        nitrogen_dioxide?: number | null;
        sulphur_dioxide?: number | null;
        carbon_monoxide?: number | null;
        ozone?: number | null;
      };
      hourly?: {
        time?: string[];
        pm2_5?: Array<number | null>;
        pm10?: Array<number | null>;
        nitrogen_dioxide?: Array<number | null>;
      };
    };

    const cur = payload.current;
    if (!cur) return null;

    // Open-Meteo returns CO in ug/m3; CPCB breakpoints require mg/m3.
    const coMg =
      typeof cur.carbon_monoxide === "number" &&
      Number.isFinite(cur.carbon_monoxide)
        ? Math.round((cur.carbon_monoxide / 1000) * 100) / 100
        : null;

    const pollutants: Partial<Record<PollutantId, number | null>> = {
      "PM2.5": typeof cur.pm2_5 === "number" ? Math.round(cur.pm2_5 * 10) / 10 : null,
      PM10: typeof cur.pm10 === "number" ? Math.round(cur.pm10 * 10) / 10 : null,
      NO2:
        typeof cur.nitrogen_dioxide === "number"
          ? Math.round(cur.nitrogen_dioxide * 10) / 10
          : null,
      SO2:
        typeof cur.sulphur_dioxide === "number"
          ? Math.round(cur.sulphur_dioxide * 10) / 10
          : null,
      CO: coMg,
      OZONE: typeof cur.ozone === "number" ? Math.round(cur.ozone * 10) / 10 : null,
    };

    const est = estimateCpcbAqi(pollutants);
    const sourceTimestamp = parseIstTimestampToUtc(cur.time ?? null);
    const fetchedAt = new Date().toISOString();

    const observation: Observation = {
      stationId: key,
      stationName: `Open-Meteo CAMS — ${labelName}`,
      city,
      state,
      lat,
      lng,
      sourceTimestamp,
      fetchedAt,
      pollutants,
      aqi: est.aqi,
      aqiBasis: est.aqi !== null ? "estimated" : null,
      dominantPollutant: est.dominantPollutant,
      source: "open_meteo_cams",
      sourceLabel: "Open-Meteo Air Quality API (CAMS, no key required)",
    };

    const nowMs = Date.now();
    const history: SharedHistoryPoint[] = [];
    const times = payload.hourly?.time ?? [];
    for (let i = 0; i < times.length; i += 1) {
      const tsUtc = parseIstTimestampToUtc(times[i]);
      if (!tsUtc) continue;
      const pm25 = payload.hourly?.pm2_5?.[i] ?? null;
      const pm10 = payload.hourly?.pm10?.[i] ?? null;
      const no2 = payload.hourly?.nitrogen_dioxide?.[i] ?? null;
      const hEst = estimateCpcbAqi({ "PM2.5": pm25, PM10: pm10, NO2: no2 });
      const ageHrs = Math.max(0, (nowMs - Date.parse(tsUtc)) / 3_600_000);
      const hObs: Observation = {
        ...observation,
        sourceTimestamp: tsUtc,
        pollutants: { "PM2.5": pm25, PM10: pm10, NO2: no2 },
        aqi: hEst.aqi,
      };
      const hTrust = calculateAirTrust({
        observation: hObs,
        targetLat: lat,
        targetLng: lng,
        targetName: labelName,
        now: new Date(nowMs),
      });
      history.push({
        timestamp: tsUtc,
        aqi: hEst.aqi,
        pm25: pm25 !== null ? Math.round(pm25 * 10) / 10 : null,
        pm10: pm10 !== null ? Math.round(pm10 * 10) / 10 : null,
        no2: no2 !== null ? Math.round(no2 * 10) / 10 : null,
        airTrustScore: hTrust.score,
        stale: ageHrs > AIRTRUST_CONFIG.liveThresholdHours,
        source: "open_meteo_cams",
      });
    }

    return { observation, history };
  } catch {
    return null;
  }
}
