import fs from "fs";
import path from "path";
import { calculateAirTrust } from "../core/airtrust.js";
import { estimateCpcbAqi, getAqiCategory } from "../core/aqi.js";
import {
  AIRTRUST_CONFIG,
  CPCB_RESOURCE_ID,
} from "../core/config.js";
import { haversine } from "../core/distance.js";
import {
  normalizeCpcbRecords,
  parseIstTimestampToUtc,
  type RawCpcbRecord,
} from "../core/normalize.js";
import type {
  CuratedLocation,
  LocationAssessment,
  Observation,
  PollutantId,
} from "../core/types.js";
import { appStore } from "./store.js";

const CACHE_TTL_MS = 10 * 60 * 1000;
const OPEN_METEO_TTL_MS = 15 * 60 * 1000;
const WAQI_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

export interface HistoryPoint {
  timestamp: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  airTrustScore: number | null;
  stale: boolean;
  source: "cpcb_api" | "waqi_api" | "open_meteo_cams";
}

export interface IngestSummary {
  fetched: number;
  stations: number;
  skipped: number;
  errors: number;
  durationMs: number;
  completedAt: string;
  cpcbMode: "personal_key" | "public_demo_slice";
  activeProvider: "waqi_live" | "cpcb_personal" | "open_meteo_primary";
  hasWaqiToken: boolean;
  hasOpenAqKey: boolean;
  hasDataGovKey: boolean;
  lastError: string | null;
}

class LiveDataService {
  private stations = new Map<string, Observation>();
  private stationHistory = new Map<string, Observation[]>();
  private openMeteoCache = new Map<
    string,
    { observation: Observation; history: HistoryPoint[]; fetchedAtMs: number }
  >();
  private waqiCache = new Map<
    string,
    { observation: Observation; fetchedAtMs: number }
  >();
  private lastCpcbFetchMs = 0;
  private inflightCpcb: Promise<void> | null = null;
  private curatedLocations: CuratedLocation[] = [];
  public lastIngest: IngestSummary = {
    fetched: 0,
    stations: 0,
    skipped: 0,
    errors: 0,
    durationMs: 0,
    completedAt: new Date(0).toISOString(),
    cpcbMode: "public_demo_slice",
    activeProvider: "open_meteo_primary",
    hasWaqiToken: false,
    hasOpenAqKey: false,
    hasDataGovKey: false,
    lastError: null,
  };

  constructor() {
    this.loadCuratedLocations();
  }

  private loadCuratedLocations(): void {
    try {
      const p = path.resolve(process.cwd(), "data/locations.json");
      const raw = fs.readFileSync(p, "utf8");
      this.curatedLocations = JSON.parse(raw) as CuratedLocation[];
    } catch {
      this.curatedLocations = [];
    }
  }

  public getCuratedLocations(): CuratedLocation[] {
    return this.curatedLocations;
  }

  private getProviderFlags() {
    const hasDataGovKey = Boolean((process.env.DATA_GOV_IN_API_KEY ?? "").trim());
    const hasWaqiToken = Boolean((process.env.WAQI_API_TOKEN ?? "").trim());
    const hasOpenAqKey = Boolean((process.env.OPENAQ_API_KEY ?? "").trim());
    const activeProvider: IngestSummary["activeProvider"] = hasWaqiToken
      ? "waqi_live"
      : hasDataGovKey
      ? "cpcb_personal"
      : "open_meteo_primary";
    return { hasDataGovKey, hasWaqiToken, hasOpenAqKey, activeProvider };
  }

  private async fetchWithRetry(
    url: string,
    attempts = 3,
    headers?: Record<string, string>
  ): Promise<Response> {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: controller.signal, headers });
        clearTimeout(timer);
        if (res.status === 429 && i < attempts - 1) {
          const jitter = Math.random() * 250;
          await new Promise((r) => setTimeout(r, 400 * 2 ** i + jitter));
          continue;
        }
        if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
          const err = new Error(`HTTP ${res.status} from upstream data provider`) as Error & {
            nonRetryable?: boolean;
            status?: number;
          };
          err.nonRetryable = true;
          err.status = res.status;
          throw err;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} from upstream data provider`);
        }
        return res;
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        if (
          err &&
          typeof err === "object" &&
          "nonRetryable" in err &&
          (err as { nonRetryable?: boolean }).nonRetryable
        ) {
          throw err;
        }
        if (i < attempts - 1) {
          const jitter = Math.random() * 250;
          await new Promise((r) => setTimeout(r, 400 * 2 ** i + jitter));
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error("Upstream fetch failed");
  }

  public async ensureCpcbFresh(force = false): Promise<void> {
    const now = Date.now();
    if (!force && this.lastCpcbFetchMs > 0 && now - this.lastCpcbFetchMs < CACHE_TTL_MS) {
      return;
    }
    if (this.inflightCpcb) {
      return this.inflightCpcb;
    }
    this.inflightCpcb = this.ingestCpcb().finally(() => {
      this.inflightCpcb = null;
    });
    return this.inflightCpcb;
  }

  public async ingestCpcb(): Promise<void> {
    const started = Date.now();
    const flags = this.getProviderFlags();
    const personalKey = (process.env.DATA_GOV_IN_API_KEY ?? "").trim();

    // Skip data.gov.in when WAQI_API_TOKEN is configured or no personal data.gov.in key is present.
    if (!personalKey || flags.hasWaqiToken) {
      this.lastCpcbFetchMs = Date.now();
      this.lastIngest = {
        fetched: 0,
        stations: this.stations.size,
        skipped: 0,
        errors: 0,
        durationMs: Date.now() - started,
        completedAt: new Date().toISOString(),
        cpcbMode: flags.hasWaqiToken ? "personal_key" : "public_demo_slice",
        activeProvider: flags.activeProvider,
        hasWaqiToken: flags.hasWaqiToken,
        hasOpenAqKey: flags.hasOpenAqKey,
        hasDataGovKey: flags.hasDataGovKey,
        lastError: null,
      };
      return;
    }

    try {
      const allRecords: RawCpcbRecord[] = [];
      const url = `https://api.data.gov.in/resource/${CPCB_RESOURCE_ID}?api-key=${encodeURIComponent(
        personalKey
      )}&format=json&limit=1000&offset=0`;
      const res = await this.fetchWithRetry(url);
      const payload = (await res.json()) as { records?: RawCpcbRecord[] };
      if (Array.isArray(payload.records)) {
        allRecords.push(...payload.records);
      }

      const fetchedAt = new Date().toISOString();
      const normalized = normalizeCpcbRecords(allRecords, fetchedAt);

      for (const obs of normalized.observations) {
        const prev = this.stations.get(obs.stationId);
        if (
          !prev ||
          !prev.sourceTimestamp ||
          (obs.sourceTimestamp && obs.sourceTimestamp >= prev.sourceTimestamp)
        ) {
          this.stations.set(obs.stationId, obs);
        }

        const hist = this.stationHistory.get(obs.stationId) ?? [];
        if (
          obs.sourceTimestamp &&
          !hist.some((h) => h.sourceTimestamp === obs.sourceTimestamp)
        ) {
          hist.push(obs);
          hist.sort((a, b) =>
            (a.sourceTimestamp ?? "").localeCompare(b.sourceTimestamp ?? "")
          );
          if (hist.length > 48) hist.shift();
          this.stationHistory.set(obs.stationId, hist);
        }
      }

      appStore.recordObservations(normalized.observations);
      this.lastCpcbFetchMs = Date.now();
      this.lastIngest = {
        fetched: allRecords.length,
        stations: this.stations.size,
        skipped: normalized.skippedCount,
        errors: normalized.errors.length,
        durationMs: Date.now() - started,
        completedAt: fetchedAt,
        cpcbMode: "personal_key",
        activeProvider: flags.activeProvider,
        hasWaqiToken: flags.hasWaqiToken,
        hasOpenAqKey: flags.hasOpenAqKey,
        hasDataGovKey: flags.hasDataGovKey,
        lastError: null,
      };
      console.log(
        JSON.stringify({
          event: "ingest_complete",
          fetched: this.lastIngest.fetched,
          written: normalized.observations.length,
          skipped: this.lastIngest.skipped,
          durationMs: this.lastIngest.durationMs,
          activeProvider: this.lastIngest.activeProvider,
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "CPCB fetch error";
      const status =
        err && typeof err === "object" && "status" in err
          ? (err as { status?: number }).status
          : undefined;
      this.lastCpcbFetchMs = Date.now();
      this.lastIngest = {
        ...this.lastIngest,
        activeProvider:
          status === 401 || status === 403
            ? flags.hasWaqiToken
              ? "waqi_live"
              : "open_meteo_primary"
            : flags.activeProvider,
        hasWaqiToken: flags.hasWaqiToken,
        hasOpenAqKey: flags.hasOpenAqKey,
        hasDataGovKey: flags.hasDataGovKey,
        lastError:
          status === 401 || status === 403
            ? "DATA_GOV_IN_API_KEY was rejected (HTTP 403/401). Serving live Open-Meteo CAMS instead."
            : msg,
        durationMs: Date.now() - started,
      };
      console.warn(
        JSON.stringify({
          event: "cpcb_ingest_skipped_fallback",
          reason: this.lastIngest.lastError,
        })
      );
    }
  }

  public async fetchWaqiForCoord(
    lat: number,
    lng: number,
    city: string,
    state: string
  ): Promise<Observation | null> {
    const token = (process.env.WAQI_API_TOKEN ?? "").trim();
    // Never fall back to WAQI's misleading "demo" token (which always returns Shanghai).
    if (!token || token.toLowerCase() === "demo") return null;

    const key = `waqi-${lat.toFixed(2)}-${lng.toFixed(2)}`;
    const cached = this.waqiCache.get(key);
    if (cached && Date.now() - cached.fetchedAtMs < WAQI_TTL_MS) {
      return cached.observation;
    }

    try {
      const url = `https://api.waqi.info/feed/geo:${lat};${lng}/?token=${encodeURIComponent(
        token
      )}`;
      const res = await this.fetchWithRetry(url, 2);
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

      const observation: Observation = {
        stationId: `waqi-${d.idx ?? key}`,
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

      this.waqiCache.set(key, { observation, fetchedAtMs: Date.now() });
      appStore.recordObservation(observation);
      return observation;
    } catch (err) {
      console.error("WAQI fetch failed:", err instanceof Error ? err.message : err);
      return cached ? cached.observation : null;
    }
  }

  public async getAllStations(): Promise<Observation[]> {
    await this.ensureCpcbFresh();
    const map = new Map<string, Observation>();

    for (const [id, st] of this.stations.entries()) {
      map.set(id, st);
    }

    // Ensure curated grounds outside the CPCB slice also appear live via cached Open-Meteo/WAQI
    for (const cached of this.openMeteoCache.values()) {
      map.set(cached.observation.stationId, cached.observation);
    }
    for (const cached of this.waqiCache.values()) {
      map.set(cached.observation.stationId, cached.observation);
    }

    return Array.from(map.values()).sort(
      (a, b) => a.city.localeCompare(b.city) || a.stationName.localeCompare(b.stationName)
    );
  }

  public async getStationById(id: string): Promise<Observation | null> {
    await this.ensureCpcbFresh();
    const cpcb = this.stations.get(id);
    if (cpcb) return cpcb;

    for (const cached of this.waqiCache.values()) {
      if (cached.observation.stationId === id) return cached.observation;
    }
    const cams = this.openMeteoCache.get(id);
    if (cams) return cams.observation;

    return null;
  }

  public async fetchOpenMeteoForCoord(
    lat: number,
    lng: number,
    labelName: string,
    city: string,
    state: string
  ): Promise<{ observation: Observation; history: HistoryPoint[] } | null> {
    const key = `cams-${lat.toFixed(2)}-${lng.toFixed(2)}`;
    const cached = this.openMeteoCache.get(key);
    if (cached && Date.now() - cached.fetchedAtMs < OPEN_METEO_TTL_MS) {
      return { observation: cached.observation, history: cached.history };
    }

    try {
      const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(
        String(lat)
      )}&longitude=${encodeURIComponent(
        String(lng)
      )}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=pm10,pm2_5,nitrogen_dioxide&past_hours=24&forecast_hours=0&timezone=Asia/Kolkata`;

      const res = await this.fetchWithRetry(url, 2);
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

      const fetchedAt = new Date().toISOString();
      const cur = payload.current;
      if (!cur) return cached ? { observation: cached.observation, history: cached.history } : null;

      // Open-Meteo returns CO in ug/m3; CPCB breakpoints require mg/m3.
      const coMg =
        typeof cur.carbon_monoxide === "number" && Number.isFinite(cur.carbon_monoxide)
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
      const history: HistoryPoint[] = [];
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

      this.openMeteoCache.set(key, { observation, history, fetchedAtMs: Date.now() });
      appStore.recordObservation(observation);
      return { observation, history };
    } catch (err) {
      console.error("Open-Meteo fetch failed:", err instanceof Error ? err.message : err);
      return cached ? { observation: cached.observation, history: cached.history } : null;
    }
  }

  public async findNearbyCpcb(
    lat: number,
    lng: number,
    radiusKm = 50,
    limit = 10
  ): Promise<Array<{ observation: Observation; distanceKm: number }>> {
    await this.ensureCpcbFresh();
    const list: Array<{ observation: Observation; distanceKm: number }> = [];
    for (const obs of this.stations.values()) {
      if (obs.lat === null || obs.lng === null) continue;
      const dist = haversine(lat, lng, obs.lat, obs.lng);
      if (dist <= radiusKm) {
        list.push({ observation: obs, distanceKm: Math.round(dist * 10) / 10 });
      }
    }
    list.sort((a, b) => a.distanceKm - b.distanceKm);
    return list.slice(0, limit);
  }

  public async assessLocation(
    location: CuratedLocation,
    preferredStationId?: string
  ): Promise<LocationAssessment | null> {
    await this.ensureCpcbFresh();
    let chosenObs: Observation | null = null;

    if (preferredStationId) {
      const explicit = await this.getStationById(preferredStationId);
      if (explicit) chosenObs = explicit;
    }

    // 1. Optional WAQI / AQICN real-time physical ground station (when WAQI_API_TOKEN is set)
    if (!chosenObs && (process.env.WAQI_API_TOKEN ?? "").trim()) {
      chosenObs = await this.fetchWaqiForCoord(
        location.lat,
        location.lng,
        location.city,
        location.state
      );
    }

    // 2. Real CPCB physical ground station within 25 km (nationwide with DATA_GOV_IN_API_KEY, AP slice otherwise)
    if (!chosenObs) {
      const nearby = await this.findNearbyCpcb(location.lat, location.lng, 25, 5);
      if (nearby.length > 0) {
        chosenObs = nearby[0].observation;
      }
    }

    // 3. Default zero-key live alternative: Open-Meteo Air Quality API (CAMS) for any coordinate in India
    if (!chosenObs) {
      const cams = await this.fetchOpenMeteoForCoord(
        location.lat,
        location.lng,
        location.name,
        location.city,
        location.state
      );
      if (cams) chosenObs = cams.observation;
    }

    if (!chosenObs) {
      return null;
    }

    const airTrust = calculateAirTrust({
      observation: chosenObs,
      targetLat: location.lat,
      targetLng: location.lng,
      targetName: location.name,
    });

    return {
      locationId: location.id,
      name: location.name,
      city: location.city,
      state: location.state,
      lat: location.lat,
      lng: location.lng,
      station: {
        id: chosenObs.stationId,
        name: chosenObs.stationName,
        city: chosenObs.city,
        distanceKm: airTrust.distanceKm,
        source: chosenObs.source ?? "open_meteo_cams",
        sourceLabel:
          chosenObs.sourceLabel ?? "Open-Meteo Air Quality API (CAMS, no key required)",
      },
      observation: {
        aqi: chosenObs.aqi,
        aqiBasis: chosenObs.aqiBasis,
        category: chosenObs.aqi !== null ? getAqiCategory(chosenObs.aqi) : null,
        dominantPollutant: chosenObs.dominantPollutant,
        reportedAt: chosenObs.sourceTimestamp,
        fetchedAt: chosenObs.fetchedAt,
        ageHours: airTrust.ageHours,
        pollutants: chosenObs.pollutants,
      },
      airTrust,
    };
  }

  public async getHistoryForStationOrLocation(
    stationId?: string,
    locationId?: string
  ): Promise<{ sourceLabel: string; stationName: string; points: HistoryPoint[] }> {
    await this.ensureCpcbFresh();
    if (stationId && this.stations.has(stationId)) {
      const st = this.stations.get(stationId)!;
      const cpcbHist = this.stationHistory.get(stationId) ?? [];
      if (cpcbHist.length >= 3) {
        return {
          sourceLabel: "CPCB / data.gov.in polled history",
          stationName: st.stationName,
          points: cpcbHist.map((o) => {
            const trust = calculateAirTrust({
              observation: o,
              targetLat: o.lat ?? 0,
              targetLng: o.lng ?? 0,
              targetName: o.stationName,
            });
            return {
              timestamp: o.sourceTimestamp ?? o.fetchedAt,
              aqi: o.aqi,
              pm25: o.pollutants["PM2.5"] ?? null,
              pm10: o.pollutants.PM10 ?? null,
              no2: o.pollutants.NO2 ?? null,
              airTrustScore: trust.score,
              stale: (trust.ageHours ?? 99) > AIRTRUST_CONFIG.liveThresholdHours,
              source: "cpcb_api",
            };
          }),
        };
      }
      if (st.lat !== null && st.lng !== null) {
        const cams = await this.fetchOpenMeteoForCoord(
          st.lat,
          st.lng,
          st.stationName,
          st.city,
          st.state
        );
        if (cams) {
          return {
            sourceLabel: "Open-Meteo CAMS 24-hour real hourly archive",
            stationName: st.stationName,
            points: cams.history,
          };
        }
      }
    }

    const loc =
      this.curatedLocations.find((l) => l.id === locationId) ??
      this.curatedLocations[0];
    if (loc) {
      const cams = await this.fetchOpenMeteoForCoord(
        loc.lat,
        loc.lng,
        loc.name,
        loc.city,
        loc.state
      );
      if (cams) {
        return {
          sourceLabel: "Open-Meteo CAMS 24-hour real hourly archive",
          stationName: loc.name,
          points: cams.history,
        };
      }
    }

    return {
      sourceLabel: "Unavailable",
      stationName: "Unknown",
      points: [],
    };
  }
}

export const liveDataService = new LiveDataService();
