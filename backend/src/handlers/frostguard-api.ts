import crypto from "crypto";
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { z } from "zod";
import { calculateAirTrust } from "../core/airtrust.js";
import { evaluateAlertRule } from "../core/alert-logic.js";
import { getAqiCategory } from "../core/aqi.js";
import { AIRTRUST_CONFIG } from "../core/config.js";
import { haversine } from "../core/distance.js";
import { runFrostEngine } from "../core/frostengine.js";
import type {
  ActivityType,
  AlertEvent,
  AlertRule,
  CuratedLocation,
  LocationAssessment,
  Observation,
} from "../core/types.js";
import {
  dynamoRepo,
  type DynamoSavedLocation,
  type IngestStatusRecord,
} from "../shared/dynamodb-repo.js";
import { CURATED_LOCATIONS } from "../shared/locations.js";
import { fetchOpenMeteoObservation } from "../shared/upstream.js";
import { runIngestionPass } from "./aqi-ingest.js";

const DEFAULT_INGEST_STATUS: IngestStatusRecord = {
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

function response(
  statusCode: number,
  payload: unknown,
  cachePublic = false
): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...(cachePublic ? { "Cache-Control": "public, max-age=60" } : {}),
    },
    body: JSON.stringify(payload),
  };
}

function ok(data: unknown, statusCode = 200, cachePublic = false) {
  return response(statusCode, { data, error: null }, cachePublic);
}

function fail(statusCode: number, code: string, message: string) {
  return response(statusCode, { data: null, error: { code, message } });
}

interface JwtClaims {
  sub?: string;
  email?: string;
  name?: string;
}

function getAuthenticatedClaims(event: APIGatewayProxyEventV2): JwtClaims | null {
  const ctx = event.requestContext as APIGatewayProxyEventV2["requestContext"] & {
    authorizer?: { jwt?: { claims?: JwtClaims } };
  };
  const claims = ctx.authorizer?.jwt?.claims;
  if (!claims?.sub) return null;
  return claims;
}

function parseJsonBody(event: APIGatewayProxyEventV2): unknown {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function pickNearestStation(
  stations: Observation[],
  lat: number,
  lng: number,
  maxRadiusKm = 150
): Observation | null {
  let best: { obs: Observation; dist: number } | null = null;
  for (const obs of stations) {
    if (obs.lat === null || obs.lng === null) continue;
    const dist = haversine(lat, lng, obs.lat, obs.lng);
    if (dist <= maxRadiusKm && (!best || dist < best.dist)) {
      best = { obs, dist };
    }
  }
  return best?.obs ?? null;
}

async function buildAssessment(
  loc: CuratedLocation,
  allStations: Observation[],
  preferredStationId?: string
): Promise<LocationAssessment | null> {
  let obs: Observation | null = null;
  if (preferredStationId) {
    obs =
      allStations.find((s) => s.stationId === preferredStationId) ??
      (await dynamoRepo.getLatestStation(preferredStationId));
  }
  if (!obs) {
    obs = pickNearestStation(allStations, loc.lat, loc.lng, 150);
  }
  if (!obs) {
    const liveFallback = await fetchOpenMeteoObservation(
      loc.lat,
      loc.lng,
      loc.name,
      loc.city,
      loc.state
    );
    if (liveFallback) {
      obs = liveFallback.observation;
      await dynamoRepo.saveStationObservation(obs);
    }
  }
  if (!obs) return null;

  const airTrust = calculateAirTrust({
    observation: obs,
    targetLat: loc.lat,
    targetLng: loc.lng,
    targetName: loc.name,
  });

  return {
    locationId: loc.id,
    name: loc.name,
    city: loc.city,
    state: loc.state,
    lat: loc.lat,
    lng: loc.lng,
    station: {
      id: obs.stationId,
      name: obs.stationName,
      city: obs.city,
      distanceKm: airTrust.distanceKm,
      source: obs.source ?? "open_meteo_cams",
      sourceLabel:
        obs.sourceLabel ?? "Open-Meteo Air Quality API (CAMS, no key required)",
    },
    observation: {
      aqi: obs.aqi,
      aqiBasis: obs.aqiBasis,
      category: obs.aqi !== null ? getAqiCategory(obs.aqi) : null,
      dominantPollutant: obs.dominantPollutant,
      reportedAt: obs.sourceTimestamp,
      fetchedAt: obs.fetchedAt,
      ageHours: airTrust.ageHours,
      pollutants: obs.pollutants,
    },
    airTrust,
  };
}

async function evaluateAndPersistAlert(
  rule: AlertRule,
  allStations: Observation[]
): Promise<{ triggered: boolean; event: AlertEvent | null; reason: string }> {
  const loc = CURATED_LOCATIONS.find((l) => l.id === rule.locationId);
  if (!loc) {
    return { triggered: false, event: null, reason: "Configured location not found." };
  }
  const assessment = await buildAssessment(loc, allStations);
  if (!assessment) {
    return { triggered: false, event: null, reason: "Observation unavailable." };
  }
  const recent = await dynamoRepo.getEventsForAlert(rule.id, 1);
  const decision = evaluateAlertRule(rule, assessment, {
    lastAqi: recent[0]?.snapshot.aqi ?? null,
    snsConfigured: Boolean(process.env.ALERTS_TOPIC_ARN),
  });
  if (!decision.shouldTrigger || !decision.type) {
    return { triggered: false, event: null, reason: decision.reason };
  }
  const event: AlertEvent = {
    id: crypto.randomUUID(),
    alertId: rule.id,
    type: decision.type,
    outcome: decision.outcome,
    message: decision.reason,
    snapshot: {
      aqi: assessment.observation.aqi,
      ageHours: assessment.observation.ageHours,
      airTrustScore: assessment.airTrust.score,
    },
    createdAt: new Date().toISOString(),
  };
  await dynamoRepo.putAlertEvent(event);
  await dynamoRepo.updateAlertLastSent(rule.userId, rule.id, event.createdAt);
  return { triggered: true, event, reason: decision.reason };
}

const nearbySchema = z.object({
  lat: z.coerce.number().min(6).max(38),
  lng: z.coerce.number().min(68).max(98),
  radiusKm: z.coerce.number().min(1).max(500).default(50),
  limit: z.coerce.number().int().min(1).max(25).default(8),
});

const airtrustSchema = z.object({
  lat: z.coerce.number().min(6).max(38),
  lng: z.coerce.number().min(68).max(98),
  stationId: z.string().min(1).max(160),
  targetName: z.string().max(120).optional(),
});

const recommendSchema = z.object({
  locationIds: z.string().min(1),
  activity: z.enum(["cricket", "running", "walking", "cycling"]).default("cricket"),
});

const saveLocationSchema = z.object({
  locationId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  city: z.string().min(1).max(80),
  lat: z.number().min(6).max(38),
  lng: z.number().min(68).max(98),
  activity: z.enum(["cricket", "running", "walking", "cycling"]).default("cricket"),
});

const createAlertSchema = z.object({
  locationId: z.string().min(1).max(120),
  thresholdAqi: z.coerce.number().int().min(50).max(500),
  staleHours: z.coerce.number().min(1).max(48).default(6),
  cooldownMin: z.coerce.number().int().min(15).max(1440).default(60),
  email: z.string().email().max(160).or(z.literal("")).default(""),
});

const patchAlertSchema = z.object({
  id: z.string().min(1),
  active: z.boolean().optional(),
  thresholdAqi: z.coerce.number().int().min(50).max(500).optional(),
  staleHours: z.coerce.number().min(1).max(48).optional(),
});

/**
 * Production AWS Lambda HTTP API v2 router backed strictly by DynamoDB FrostguardTable.
 * Matches every public and Cognito JWT-protected route declared in template.yaml.
 */
export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const route = event.rawPath ?? event.requestContext.http.path ?? "/";
  const method = (event.requestContext.http.method ?? "GET").toUpperCase();
  const qs = event.queryStringParameters ?? {};

  try {
    if (route === "/api/v1/health" && method === "GET") {
      const [ingest, counts] = await Promise.all([
        dynamoRepo.getIngestStatus(),
        dynamoRepo.countEntitiesQuick(),
      ]);
      return ok({
        status: "ok",
        ingest: ingest ?? DEFAULT_INGEST_STATUS,
        airTrustConfig: {
          weights: AIRTRUST_CONFIG.weights,
          freshness: AIRTRUST_CONFIG.freshness,
          distance: AIRTRUST_CONFIG.distance,
          bands: AIRTRUST_CONFIG.bands,
          disclaimer: AIRTRUST_CONFIG.disclaimer,
        },
        awsMode: "dynamodb",
        dbStats: {
          latestStations: counts.latestStations,
          activeAlerts: counts.activeAlerts,
        },
      });
    }

    if (route === "/api/v1/locations" && method === "GET") {
      const ingest = (await dynamoRepo.getIngestStatus()) ?? DEFAULT_INGEST_STATUS;
      return ok({ locations: CURATED_LOCATIONS, ingest }, 200, true);
    }

    if (route === "/api/v1/stations" && method === "GET") {
      const [stations, ingest] = await Promise.all([
        dynamoRepo.getAllLatestStations(qs.city),
        dynamoRepo.getIngestStatus(),
      ]);
      return ok({ stations, ingest: ingest ?? DEFAULT_INGEST_STATUS }, 200, true);
    }

    if (route.startsWith("/api/v1/stations/") && method === "GET") {
      const id = decodeURIComponent(
        event.pathParameters?.id ?? route.slice("/api/v1/stations/".length)
      ).trim();
      const station = await dynamoRepo.getLatestStation(id);
      if (!station) return fail(404, "NOT_FOUND", "Monitoring station not found.");
      return ok(station, 200, true);
    }

    if (route === "/api/v1/nearby" && method === "GET") {
      const parsed = nearbySchema.safeParse(qs);
      if (!parsed.success) {
        return fail(400, "VALIDATION_ERROR", "Invalid coordinates or radius.");
      }
      const stations = await dynamoRepo.getAllLatestStations();
      const nearby = stations
        .filter((s) => s.lat !== null && s.lng !== null)
        .map((obs) => ({
          observation: obs,
          distanceKm:
            Math.round(
              haversine(parsed.data.lat, parsed.data.lng, obs.lat!, obs.lng!) * 10
            ) / 10,
        }))
        .filter((item) => item.distanceKm <= parsed.data.radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, parsed.data.limit);
      return ok(nearby, 200, true);
    }

    if (route === "/api/v1/airtrust" && method === "GET") {
      const parsed = airtrustSchema.safeParse(qs);
      if (!parsed.success) {
        return fail(
          400,
          "VALIDATION_ERROR",
          "Valid lat, lng, and stationId are required."
        );
      }
      const obs = await dynamoRepo.getLatestStation(parsed.data.stationId);
      if (!obs) return fail(404, "NOT_FOUND", "Station not found.");
      const airTrust = calculateAirTrust({
        observation: obs,
        targetLat: parsed.data.lat,
        targetLng: parsed.data.lng,
        targetName: parsed.data.targetName ?? "selected ground",
      });
      return ok(
        {
          observation: obs,
          airTrust,
          config: {
            weights: AIRTRUST_CONFIG.weights,
            freshness: AIRTRUST_CONFIG.freshness,
            distance: AIRTRUST_CONFIG.distance,
            bands: AIRTRUST_CONFIG.bands,
          },
        },
        200,
        true
      );
    }

    if (route === "/api/v1/assess" && method === "GET") {
      const loc =
        CURATED_LOCATIONS.find((l) => l.id === (qs.locationId ?? "").trim()) ??
        CURATED_LOCATIONS[0];
      const [stations, ingest] = await Promise.all([
        dynamoRepo.getAllLatestStations(),
        dynamoRepo.getIngestStatus(),
      ]);
      const assessment = await buildAssessment(
        loc,
        stations,
        (qs.stationId ?? "").trim() || undefined
      );
      if (!assessment) {
        return fail(
          503,
          "UPSTREAM_UNAVAILABLE",
          "No live observation could be fetched right now."
        );
      }
      return ok(
        {
          assessment,
          ingest: ingest ?? DEFAULT_INGEST_STATUS,
          config: {
            weights: AIRTRUST_CONFIG.weights,
            freshness: AIRTRUST_CONFIG.freshness,
            distance: AIRTRUST_CONFIG.distance,
            bands: AIRTRUST_CONFIG.bands,
          },
        },
        200,
        true
      );
    }

    if (route === "/api/v1/compare" && method === "GET") {
      const ids = (qs.locationIds ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      if (ids.length === 0) {
        return fail(
          400,
          "VALIDATION_ERROR",
          "Provide 1 to 4 locationIds separated by commas."
        );
      }
      const selected = ids
        .map((id) => CURATED_LOCATIONS.find((l) => l.id === id))
        .filter((x): x is CuratedLocation => Boolean(x));
      const [stations, ingest] = await Promise.all([
        dynamoRepo.getAllLatestStations(),
        dynamoRepo.getIngestStatus(),
      ]);
      const items = (
        await Promise.all(selected.map((loc) => buildAssessment(loc, stations)))
      ).filter((x): x is LocationAssessment => Boolean(x));
      return ok({ items, ingest: ingest ?? DEFAULT_INGEST_STATUS }, 200, true);
    }

    if (route === "/api/v1/recommend" && method === "GET") {
      const parsed = recommendSchema.safeParse(qs);
      if (!parsed.success) {
        return fail(
          400,
          "VALIDATION_ERROR",
          "Provide valid locationIds and activity."
        );
      }
      const ids = parsed.data.locationIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      const selected = ids
        .map((id) => CURATED_LOCATIONS.find((l) => l.id === id))
        .filter((x): x is CuratedLocation => Boolean(x));
      const [stations, ingest] = await Promise.all([
        dynamoRepo.getAllLatestStations(),
        dynamoRepo.getIngestStatus(),
      ]);
      const assessments = (
        await Promise.all(selected.map((loc) => buildAssessment(loc, stations)))
      ).filter((x): x is LocationAssessment => Boolean(x));
      const recommendation = runFrostEngine(
        assessments,
        parsed.data.activity as ActivityType
      );
      return ok(
        { recommendation, ingest: ingest ?? DEFAULT_INGEST_STATUS },
        200,
        true
      );
    }

    if (route === "/api/v1/history" && method === "GET") {
      const stationId = (qs.stationId ?? "").trim();
      const locationId = (qs.locationId ?? "").trim();

      if (stationId) {
        const rows = await dynamoRepo.getStationObservations(stationId, 48);
        if (rows.length >= 3) {
          return ok(
            {
              sourceLabel: "DynamoDB polled observation history",
              stationName: rows[rows.length - 1].stationName,
              points: rows.map((o) => {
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
                  source: o.source ?? "open_meteo_cams",
                };
              }),
            },
            200,
            true
          );
        }
      }

      const loc =
        CURATED_LOCATIONS.find((l) => l.id === locationId) ?? CURATED_LOCATIONS[0];
      const cams = await fetchOpenMeteoObservation(
        loc.lat,
        loc.lng,
        loc.name,
        loc.city,
        loc.state
      );
      if (cams) {
        return ok(
          {
            sourceLabel: "Open-Meteo CAMS 24-hour real hourly archive",
            stationName: loc.name,
            points: cams.history,
          },
          200,
          true
        );
      }
      return ok(
        { sourceLabel: "Unavailable", stationName: loc.name, points: [] },
        200,
        true
      );
    }

    // Protected routes require valid Cognito JWT authorizer claims
    const claims = getAuthenticatedClaims(event);

    if (route === "/api/v1/refresh" && method === "POST") {
      if (!claims?.sub) {
        return fail(401, "UNAUTHORIZED", "Valid Cognito JWT required.");
      }
      const last = await dynamoRepo.getIngestStatus();
      const lastMs = last ? Date.parse(last.completedAt) : 0;
      if (Date.now() - lastMs < 5 * 60 * 1000 && last) {
        return ok({ ingest: last, throttled: true });
      }
      const refreshed = await runIngestionPass();
      return ok({ ingest: refreshed, throttled: false });
    }

    if (route === "/api/v1/auth/me" && method === "GET") {
      if (!claims?.sub) {
        return fail(401, "UNAUTHORIZED", "Valid Cognito JWT required.");
      }
      return ok({
        sub: claims.sub,
        email: claims.email ?? "",
        displayName: claims.name ?? claims.email ?? "",
      });
    }

    if (route.startsWith("/api/v1/me/")) {
      if (!claims?.sub) {
        return fail(401, "UNAUTHORIZED", "Valid Cognito JWT required.");
      }
      const sub = claims.sub;

      if (route === "/api/v1/me/locations" && method === "GET") {
        const locations = await dynamoRepo.getUserLocations(sub);
        return ok({ locations });
      }

      if (route === "/api/v1/me/locations" && method === "PUT") {
        const parsed = saveLocationSchema.safeParse(parseJsonBody(event));
        if (!parsed.success) {
          return fail(400, "VALIDATION_ERROR", "Invalid location payload.");
        }
        const saved: DynamoSavedLocation = {
          id: crypto.randomUUID(),
          userId: sub,
          locationId: parsed.data.locationId,
          name: parsed.data.name,
          city: parsed.data.city,
          lat: parsed.data.lat,
          lng: parsed.data.lng,
          activity: parsed.data.activity,
          createdAt: new Date().toISOString(),
        };
        await dynamoRepo.putUserLocation(saved);
        return ok({ location: saved }, 201);
      }

      if (route === "/api/v1/me/locations" && method === "DELETE") {
        const id = (qs.id ?? "").trim();
        if (!id) {
          return fail(400, "VALIDATION_ERROR", "Query parameter id is required.");
        }
        const deleted = await dynamoRepo.deleteUserLocation(sub, id);
        if (!deleted) {
          return fail(404, "NOT_FOUND", "Saved location not found.");
        }
        return ok({ deleted: true });
      }

      if (route === "/api/v1/me/alerts" && method === "GET") {
        const [alerts, events] = await Promise.all([
          dynamoRepo.getUserAlerts(sub),
          dynamoRepo.getEventsForUser(sub),
        ]);
        return ok({ alerts, events });
      }

      if (route === "/api/v1/me/alerts" && method === "POST") {
        const parsed = createAlertSchema.safeParse(parseJsonBody(event));
        if (!parsed.success) {
          return fail(400, "VALIDATION_ERROR", "Invalid alert configuration.");
        }
        const loc = CURATED_LOCATIONS.find((l) => l.id === parsed.data.locationId);
        if (!loc) return fail(404, "NOT_FOUND", "Location not found.");
        const allStations = await dynamoRepo.getAllLatestStations();
        const assessment = await buildAssessment(loc, allStations);
        const rule: AlertRule = {
          id: crypto.randomUUID(),
          userId: sub,
          locationId: loc.id,
          locationName: loc.name,
          stationId: assessment?.station.id ?? "",
          thresholdAqi: parsed.data.thresholdAqi,
          staleHours: parsed.data.staleHours,
          cooldownMin: parsed.data.cooldownMin,
          email: parsed.data.email.trim(),
          subscriptionStatus: parsed.data.email.trim()
            ? "Pending confirmation"
            : "In-app only",
          lastSentAt: null,
          active: true,
          createdAt: new Date().toISOString(),
        };
        await dynamoRepo.putAlertRule(rule);
        const evaluation = await evaluateAndPersistAlert(rule, allStations);
        return ok({ alert: rule, evaluation }, 201);
      }

      if (route === "/api/v1/me/alerts/evaluate" && method === "POST") {
        const [rules, allStations] = await Promise.all([
          dynamoRepo.getUserAlerts(sub),
          dynamoRepo.getAllLatestStations(),
        ]);
        let evaluated = 0;
        let triggered = 0;
        const newEvents: AlertEvent[] = [];
        for (const rule of rules) {
          if (!rule.active) continue;
          evaluated += 1;
          const res = await evaluateAndPersistAlert(rule, allStations);
          if (res.triggered && res.event) {
            triggered += 1;
            newEvents.push(res.event);
          }
        }
        const [alerts, events] = await Promise.all([
          dynamoRepo.getUserAlerts(sub),
          dynamoRepo.getEventsForUser(sub),
        ]);
        return ok({ evaluated, triggered, newEvents, alerts, events });
      }

      if (route === "/api/v1/me/alerts" && method === "PATCH") {
        const parsed = patchAlertSchema.safeParse(parseJsonBody(event));
        if (!parsed.success) {
          return fail(400, "VALIDATION_ERROR", "Invalid alert update.");
        }
        const updated = await dynamoRepo.updateAlertRule(
          sub,
          parsed.data.id,
          parsed.data
        );
        if (!updated) return fail(404, "NOT_FOUND", "Alert rule not found.");
        return ok({ alert: updated });
      }

      if (route === "/api/v1/me/alerts" && method === "DELETE") {
        const id = (qs.id ?? "").trim();
        if (!id) {
          return fail(400, "VALIDATION_ERROR", "Query parameter id is required.");
        }
        const deleted = await dynamoRepo.deleteAlertRule(sub, id);
        if (!deleted) return fail(404, "NOT_FOUND", "Alert rule not found.");
        return ok({ deleted: true });
      }
    }

    return fail(404, "NOT_FOUND", "Route not found.");
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "frostguard_api_error",
        route,
        method,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return fail(500, "INTERNAL_ERROR", "Unexpected server error.");
  }
}
