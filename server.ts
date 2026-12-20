import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import { calculateAirTrust } from "./backend/src/core/airtrust.js";
import { evaluateAlertRule } from "./backend/src/core/alert-logic.js";
import { AIRTRUST_CONFIG } from "./backend/src/core/config.js";
import { runFrostEngine } from "./backend/src/core/frostengine.js";
import type { ActivityType, AlertEvent, AlertRule } from "./backend/src/core/types.js";
import {
  extractBearerToken,
  signJwt,
  verifyJwt,
  type JwtPayload,
} from "./backend/src/shared/auth.js";
import { liveDataService } from "./backend/src/shared/live-data.js";
import { appStore } from "./backend/src/shared/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === "production";

interface AuthedRequest extends Request {
  user?: JwtPayload;
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "200kb" }));

// Baseline security headers (avoid X-Frame-Options: DENY so preview iframe works)
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Strict origin check for CORS (never wildcard with auth)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      const isLocal =
        originUrl.hostname === "localhost" || originUrl.hostname === "127.0.0.1";
      const matchesHost = originUrl.host === host;
      if (isLocal || matchesHost) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type, Authorization"
        );
        res.setHeader(
          "Access-Control-Allow-Methods",
          "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        );
      }
    } catch {
      // Ignore malformed origin header
    }
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

function ok(res: Response, data: unknown, status = 200, cachePublic = false) {
  if (cachePublic) {
    res.setHeader("Cache-Control", "public, max-age=60");
  }
  res.status(status).json({ data, error: null });
}

function fail(
  res: Response,
  status: number,
  code: string,
  message: string
) {
  res.status(status).json({
    data: null,
    error: { code, message },
  });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    fail(res, 401, "UNAUTHORIZED", "Authentication token is required.");
    return;
  }
  const payload = verifyJwt(token);
  if (!payload) {
    fail(res, 401, "INVALID_TOKEN", "Session expired or token is invalid.");
    return;
  }
  req.user = payload;
  next();
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ---------------------------------------------------------------------------
// Public Health & Metadata
// ---------------------------------------------------------------------------
app.get("/api/v1/health", async (_req, res) => {
  await liveDataService.ensureCpcbFresh();
  ok(res, {
    status: "ok",
    ingest: liveDataService.lastIngest,
    airTrustConfig: {
      weights: AIRTRUST_CONFIG.weights,
      freshness: AIRTRUST_CONFIG.freshness,
      distance: AIRTRUST_CONFIG.distance,
      bands: AIRTRUST_CONFIG.bands,
      disclaimer: AIRTRUST_CONFIG.disclaimer,
    },
    awsMode: process.env.AWS_REGION ? "configured" : "local_preview",
    dbStats: appStore.getStats(),
  });
});

// ---------------------------------------------------------------------------
// Public Data Endpoints
// ---------------------------------------------------------------------------
app.get("/api/v1/locations", async (_req, res) => {
  await liveDataService.ensureCpcbFresh();
  ok(
    res,
    {
      locations: liveDataService.getCuratedLocations(),
      ingest: liveDataService.lastIngest,
    },
    200,
    true
  );
});

app.get("/api/v1/stations", async (req, res) => {
  const city = typeof req.query.city === "string" ? req.query.city.trim().toLowerCase() : "";
  const all = await liveDataService.getAllStations();
  const filtered = city
    ? all.filter(
        (s) =>
          s.city.toLowerCase().includes(city) ||
          s.state.toLowerCase().includes(city) ||
          s.stationName.toLowerCase().includes(city)
      )
    : all;
  ok(res, { stations: filtered, ingest: liveDataService.lastIngest }, 200, true);
});

app.get("/api/v1/stations/:id", async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  const station = await liveDataService.getStationById(id);
  if (!station) {
    fail(res, 404, "NOT_FOUND", "Monitoring station not found.");
    return;
  }
  ok(res, station, 200, true);
});

const nearbySchema = z.object({
  lat: z.coerce.number().min(6).max(38),
  lng: z.coerce.number().min(68).max(98),
  radiusKm: z.coerce.number().min(1).max(500).default(50),
  limit: z.coerce.number().int().min(1).max(25).default(8),
});

app.get("/api/v1/nearby", async (req, res) => {
  const parsed = nearbySchema.safeParse(req.query);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Invalid coordinates or radius.");
    return;
  }
  const nearby = await liveDataService.findNearbyCpcb(
    parsed.data.lat,
    parsed.data.lng,
    parsed.data.radiusKm,
    parsed.data.limit
  );
  ok(res, nearby, 200, true);
});

const airtrustSchema = z.object({
  lat: z.coerce.number().min(6).max(38),
  lng: z.coerce.number().min(68).max(98),
  stationId: z.string().min(1).max(160),
  targetName: z.string().max(120).optional(),
});

app.get("/api/v1/airtrust", async (req, res) => {
  const parsed = airtrustSchema.safeParse(req.query);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Valid lat, lng, and stationId are required.");
    return;
  }
  const obs = await liveDataService.getStationById(parsed.data.stationId);
  if (!obs) {
    fail(res, 404, "NOT_FOUND", "Station not found.");
    return;
  }
  const result = calculateAirTrust({
    observation: obs,
    targetLat: parsed.data.lat,
    targetLng: parsed.data.lng,
    targetName: parsed.data.targetName ?? "selected ground",
  });
  ok(
    res,
    {
      observation: obs,
      airTrust: result,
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
});

app.get("/api/v1/assess", async (req, res) => {
  const locationId = typeof req.query.locationId === "string" ? req.query.locationId.trim() : "";
  const stationId = typeof req.query.stationId === "string" ? req.query.stationId.trim() : undefined;
  const all = liveDataService.getCuratedLocations();
  const loc = all.find((l) => l.id === locationId) ?? all[0];
  if (!loc) {
    fail(res, 404, "NOT_FOUND", "Location not found.");
    return;
  }
  const assessment = await liveDataService.assessLocation(loc, stationId || undefined);
  if (!assessment) {
    fail(res, 503, "UPSTREAM_UNAVAILABLE", "No live observation could be fetched right now.");
    return;
  }
  ok(
    res,
    {
      assessment,
      ingest: liveDataService.lastIngest,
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
});

app.get("/api/v1/compare", async (req, res) => {
  const raw = typeof req.query.locationIds === "string" ? req.query.locationIds : "";
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (ids.length === 0) {
    fail(res, 400, "VALIDATION_ERROR", "Provide 1 to 4 locationIds separated by commas.");
    return;
  }
  const curated = liveDataService.getCuratedLocations();
  const selected = ids
    .map((id) => curated.find((l) => l.id === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const assessments = (
    await Promise.all(selected.map((loc) => liveDataService.assessLocation(loc)))
  ).filter((x): x is NonNullable<typeof x> => Boolean(x));

  ok(res, { items: assessments, ingest: liveDataService.lastIngest }, 200, true);
});

const recommendSchema = z.object({
  locationIds: z.string().min(1),
  activity: z.enum(["cricket", "running", "walking", "cycling"]).default("cricket"),
});

app.get("/api/v1/recommend", async (req, res) => {
  const parsed = recommendSchema.safeParse(req.query);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Provide valid locationIds and activity.");
    return;
  }
  const ids = parsed.data.locationIds
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  const curated = liveDataService.getCuratedLocations();
  const selected = ids
    .map((id) => curated.find((l) => l.id === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const assessments = (
    await Promise.all(selected.map((loc) => liveDataService.assessLocation(loc)))
  ).filter((x): x is NonNullable<typeof x> => Boolean(x));

  const recommendation = runFrostEngine(
    assessments,
    parsed.data.activity as ActivityType
  );
  ok(res, { recommendation, ingest: liveDataService.lastIngest }, 200, true);
});

app.get("/api/v1/history", async (req, res) => {
  const stationId =
    typeof req.query.stationId === "string" ? req.query.stationId.trim() : undefined;
  const locationId =
    typeof req.query.locationId === "string" ? req.query.locationId.trim() : undefined;
  const history = await liveDataService.getHistoryForStationOrLocation(
    stationId,
    locationId
  );
  ok(res, history, 200, true);
});

app.post("/api/v1/refresh", async (_req, res) => {
  await liveDataService.ensureCpcbFresh(true);
  ok(res, { ingest: liveDataService.lastIngest });
});

// ---------------------------------------------------------------------------
// Auth Routes (mirroring Cognito User Pool email flow in local preview)
// ---------------------------------------------------------------------------
const registerSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(80),
});

app.post("/api/v1/auth/register", (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    fail(
      res,
      400,
      "VALIDATION_ERROR",
      "Valid email, display name (2+ chars), and password (8+ chars) are required."
    );
    return;
  }
  try {
    const user = appStore.registerUser(
      parsed.data.email,
      parsed.data.password,
      parsed.data.displayName
    );
    const token = signJwt({
      sub: user.sub,
      email: user.email,
      displayName: user.displayName,
    });
    ok(
      res,
      {
        token,
        user: {
          sub: user.sub,
          email: user.email,
          displayName: user.displayName,
          verified: user.verified,
        },
        authMode: "local_preview_jwt",
      },
      201
    );
  } catch (err) {
    if (err instanceof Error && err.message === "EMAIL_EXISTS") {
      fail(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
      return;
    }
    fail(res, 500, "INTERNAL_ERROR", "Unable to register account.");
  }
});

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

app.post("/api/v1/auth/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Valid email and password are required.");
    return;
  }
  const user = appStore.authenticateUser(parsed.data.email, parsed.data.password);
  if (!user) {
    fail(res, 401, "INVALID_CREDENTIALS", "Incorrect email or password.");
    return;
  }
  const token = signJwt({
    sub: user.sub,
    email: user.email,
    displayName: user.displayName,
  });
  ok(res, {
    token,
    user: {
      sub: user.sub,
      email: user.email,
      displayName: user.displayName,
      verified: user.verified,
    },
    authMode: "local_preview_jwt",
  });
});

app.get("/api/v1/auth/me", requireAuth, (req: AuthedRequest, res) => {
  ok(res, {
    sub: req.user!.sub,
    email: req.user!.email,
    displayName: req.user!.displayName,
  });
});

// ---------------------------------------------------------------------------
// Protected /me/* Routes (JWT required, sub derived exclusively from token)
// ---------------------------------------------------------------------------
app.get("/api/v1/me/locations", requireAuth, (req: AuthedRequest, res) => {
  ok(res, { locations: appStore.getLocations(req.user!.sub) });
});

const saveLocationSchema = z.object({
  locationId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  city: z.string().min(1).max(80),
  lat: z.number().min(6).max(38),
  lng: z.number().min(68).max(98),
  activity: z.enum(["cricket", "running", "walking", "cycling"]).default("cricket"),
});

app.put("/api/v1/me/locations", requireAuth, (req: AuthedRequest, res) => {
  const parsed = saveLocationSchema.safeParse(req.body);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Invalid location payload.");
    return;
  }
  const saved = appStore.upsertLocation(req.user!.sub, parsed.data);
  ok(res, { location: saved }, 201);
});

app.delete("/api/v1/me/locations", requireAuth, (req: AuthedRequest, res) => {
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!id) {
    fail(res, 400, "VALIDATION_ERROR", "Query parameter id is required.");
    return;
  }
  const removed = appStore.deleteLocation(req.user!.sub, id);
  if (!removed) {
    fail(res, 404, "NOT_FOUND", "Saved location not found.");
    return;
  }
  ok(res, { deleted: true });
});

app.get("/api/v1/me/alerts", requireAuth, (req: AuthedRequest, res) => {
  ok(res, {
    alerts: appStore.getAlerts(req.user!.sub),
    events: appStore.getEventsForUser(req.user!.sub),
  });
});

const createAlertSchema = z.object({
  locationId: z.string().min(1).max(120),
  thresholdAqi: z.coerce.number().int().min(50).max(500),
  staleHours: z.coerce.number().min(1).max(48).default(6),
  cooldownMin: z.coerce.number().int().min(15).max(1440).default(60),
  email: z.string().email().max(160).or(z.literal("")).default(""),
});

async function evaluateAndRecordAlert(rule: AlertRule): Promise<{
  triggered: boolean;
  event: AlertEvent | null;
  reason: string;
}> {
  const loc = liveDataService
    .getCuratedLocations()
    .find((l) => l.id === rule.locationId);
  if (!loc) {
    return { triggered: false, event: null, reason: "Configured location not found." };
  }
  const assessment = await liveDataService.assessLocation(loc);
  if (!assessment) {
    return { triggered: false, event: null, reason: "Upstream observation unavailable." };
  }
  const lastEvent = appStore.getLastEventForAlert(rule.id);
  const decision = evaluateAlertRule(rule, assessment, {
    lastAqi: lastEvent?.snapshot.aqi ?? null,
    snsConfigured: Boolean(process.env.ALERTS_TOPIC_ARN),
  });
  if (!decision.shouldTrigger || !decision.type) {
    return { triggered: false, event: null, reason: decision.reason };
  }
  const event = appStore.addAlertEvent({
    alertId: rule.id,
    type: decision.type,
    outcome: decision.outcome,
    message: decision.reason,
    snapshot: {
      aqi: assessment.observation.aqi,
      ageHours: assessment.observation.ageHours,
      airTrustScore: assessment.airTrust.score,
    },
  });
  appStore.updateAlert(rule.userId, rule.id, {
    lastSentAt: event.createdAt,
  });
  return { triggered: true, event, reason: decision.reason };
}

app.post("/api/v1/me/alerts", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Invalid alert configuration.");
    return;
  }
  const loc = liveDataService
    .getCuratedLocations()
    .find((l) => l.id === parsed.data.locationId);
  if (!loc) {
    fail(res, 404, "NOT_FOUND", "Location not found.");
    return;
  }
  const assessment = await liveDataService.assessLocation(loc);
  const rule = appStore.createAlert(req.user!.sub, {
    locationId: loc.id,
    locationName: loc.name,
    stationId: assessment?.station.id ?? "",
    thresholdAqi: parsed.data.thresholdAqi,
    staleHours: parsed.data.staleHours,
    cooldownMin: parsed.data.cooldownMin,
    email: parsed.data.email,
  });

  const evaluation = await evaluateAndRecordAlert(rule);
  ok(res, { alert: rule, evaluation }, 201);
});

app.post("/api/v1/me/alerts/evaluate", requireAuth, async (req: AuthedRequest, res) => {
  const userRules = appStore.getAlerts(req.user!.sub);
  let evaluated = 0;
  let triggered = 0;
  const newEvents: AlertEvent[] = [];

  for (const rule of userRules) {
    if (!rule.active) continue;
    evaluated += 1;
    const outcome = await evaluateAndRecordAlert(rule);
    if (outcome.triggered && outcome.event) {
      triggered += 1;
      newEvents.push(outcome.event);
    }
  }

  ok(res, {
    evaluated,
    triggered,
    newEvents,
    alerts: appStore.getAlerts(req.user!.sub),
    events: appStore.getEventsForUser(req.user!.sub),
  });
});

const patchAlertSchema = z.object({
  id: z.string().min(1),
  active: z.boolean().optional(),
  thresholdAqi: z.coerce.number().int().min(50).max(500).optional(),
  staleHours: z.coerce.number().min(1).max(48).optional(),
});

app.patch("/api/v1/me/alerts", requireAuth, (req: AuthedRequest, res) => {
  const parsed = patchAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    fail(res, 400, "VALIDATION_ERROR", "Invalid alert update.");
    return;
  }
  const updated = appStore.updateAlert(req.user!.sub, parsed.data.id, parsed.data);
  if (!updated) {
    fail(res, 404, "NOT_FOUND", "Alert rule not found.");
    return;
  }
  ok(res, { alert: updated });
});

app.delete("/api/v1/me/alerts", requireAuth, (req: AuthedRequest, res) => {
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!id) {
    fail(res, 400, "VALIDATION_ERROR", "Query parameter id is required.");
    return;
  }
  const deleted = appStore.deleteAlert(req.user!.sub, id);
  if (!deleted) {
    fail(res, 404, "NOT_FOUND", "Alert rule not found.");
    return;
  }
  ok(res, { deleted: true });
});

app.post("/api/v1/me/report", requireAuth, async (req: AuthedRequest, res) => {
  const locationId =
    typeof req.body?.locationId === "string" ? req.body.locationId.trim() : undefined;
  const stationId =
    typeof req.body?.stationId === "string" ? req.body.stationId.trim() : undefined;

  const hist = await liveDataService.getHistoryForStationOrLocation(
    stationId,
    locationId
  );
  const headers = [
    "timestamp_utc",
    "station_name",
    "source",
    "estimated_aqi",
    "pm2_5_ug_m3",
    "pm10_ug_m3",
    "no2_ug_m3",
    "airtrust_score",
    "stale",
  ];
  const rows = hist.points.map((pt) =>
    [
      pt.timestamp,
      hist.stationName,
      pt.source,
      pt.aqi,
      pt.pm25,
      pt.pm10,
      pt.no2,
      pt.airTrustScore,
      pt.stale,
    ]
      .map(csvCell)
      .join(",")
  );
  const csv = [headers.join(","), ...rows].join("\n");
  ok(res, {
    filename: `frostguard-${(locationId || stationId || "report").replace(/[^a-z0-9-]/gi, "_")}.csv`,
    sourceLabel: hist.sourceLabel,
    csv,
    deliveryMode: "direct_stream_preview",
  });
});

// Unknown API routes
app.all("/api/*", (_req, res) => {
  fail(res, 404, "NOT_FOUND", "API endpoint not found.");
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware or Static Production Build
// ---------------------------------------------------------------------------
async function startServer() {
  // Warm real-time CPCB cache non-blocking on boot
  liveDataService.ensureCpcbFresh().catch(() => {});

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  // Non-overlapping 30-minute background scheduler mirroring EventBridge INGEST_RATE
  const SCHEDULER_INTERVAL_MS = 30 * 60 * 1000;
  let schedulerRunning = false;
  const runScheduledCycle = async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      await liveDataService.ensureCpcbFresh(true);
      const activeAlerts = appStore.getAllActiveAlerts();
      for (const rule of activeAlerts) {
        await evaluateAndRecordAlert(rule);
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: "scheduled_cycle_error",
          error: err instanceof Error ? err.message : String(err),
        })
      );
    } finally {
      schedulerRunning = false;
    }
  };
  const timer = setInterval(runScheduledCycle, SCHEDULER_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FROSTGUARD AI server listening on http://localhost:${PORT}`);
  });
}

startServer();
