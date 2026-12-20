import { describe, expect, it } from "vitest";
import { evaluateAlertRule } from "../src/core/alert-logic.js";
import type { AlertRule, LocationAssessment } from "../src/core/types.js";

const NOW = new Date("2026-12-20T06:00:00.000Z");

function makeRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: "alert-1",
    userId: "user-1",
    locationId: "delhi-iit-cricket",
    locationName: "IIT Delhi Cricket Ground",
    stationId: "st-1",
    thresholdAqi: 200,
    staleHours: 6,
    cooldownMin: 60,
    email: "captain@example.com",
    subscriptionStatus: "Pending confirmation",
    lastSentAt: null,
    active: true,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeAssessment(
  aqi: number | null,
  ageHours: number | null,
  reportedAt: string | null = NOW.toISOString()
): LocationAssessment {
  return {
    locationId: "delhi-iit-cricket",
    name: "IIT Delhi Cricket Ground",
    city: "Delhi",
    state: "Delhi",
    lat: 28.545,
    lng: 77.1926,
    station: {
      id: "st-1",
      name: "Test Station",
      city: "Delhi",
      distanceKm: 1.9,
      source: "waqi_api",
      sourceLabel: "WAQI",
    },
    observation: {
      aqi,
      aqiBasis: aqi !== null ? "official" : null,
      category: aqi !== null ? "Poor" : null,
      reportedAt,
      fetchedAt: NOW.toISOString(),
      ageHours,
      pollutants: { "PM2.5": 95 },
    },
    airTrust: {
      score: 90,
      band: "HIGH",
      factors: {
        freshness: { value: 90, weight: 0.4, detail: "" },
        distance: { value: 95, weight: 0.25, detail: "" },
        completeness: { value: 85, weight: 0.2, detail: "" },
        consistency: { value: 100, weight: 0.15, detail: "" },
      },
      reasons: [],
      disclaimer: "AirTrust measures data reliability, not health safety.",
      ageHours,
      distanceKm: 1.9,
    },
  };
}

describe("FrostAlert evaluator", () => {
  it("triggers AQI_THRESHOLD but returns SKIPPED until SNS is confirmed", () => {
    const res = evaluateAlertRule(makeRule(), makeAssessment(240, 1), {
      now: NOW,
      snsConfigured: true,
    });
    expect(res.shouldTrigger).toBe(true);
    expect(res.type).toBe("AQI_THRESHOLD");
    expect(res.outcome).toBe("SKIPPED");
  });

  it("reports SENT only when SNS is configured and subscription is Confirmed", () => {
    const res = evaluateAlertRule(
      makeRule({ subscriptionStatus: "Confirmed" }),
      makeAssessment(250, 1),
      { now: NOW, snsConfigured: true }
    );
    expect(res.shouldTrigger).toBe(true);
    expect(res.outcome).toBe("SENT");
  });

  it("enforces cooldown deduplication", () => {
    const res = evaluateAlertRule(
      makeRule({
        lastSentAt: new Date(NOW.getTime() - 15 * 60_000).toISOString(),
      }),
      makeAssessment(280, 1),
      { now: NOW }
    );
    expect(res.shouldTrigger).toBe(false);
    expect(res.outcome).toBe("SKIPPED");
  });

  it("triggers STALE_DATA and AQI_DELTA accurately", () => {
    const stale = evaluateAlertRule(makeRule(), makeAssessment(120, 8), {
      now: NOW,
    });
    expect(stale.type).toBe("STALE_DATA");

    const delta = evaluateAlertRule(makeRule(), makeAssessment(180, 1), {
      now: NOW,
      lastAqi: 100,
    });
    expect(delta.type).toBe("AQI_DELTA");
  });

  it("triggers STATION_OFFLINE when reportedAt is missing", () => {
    const off = evaluateAlertRule(makeRule(), makeAssessment(null, null, null), {
      now: NOW,
    });
    expect(off.type).toBe("STATION_OFFLINE");
  });
});
