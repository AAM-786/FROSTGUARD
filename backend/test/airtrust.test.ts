import { describe, expect, it } from "vitest";
import { calculateAirTrust } from "../src/core/airtrust.js";
import { AIRTRUST_CONFIG } from "../src/core/config.js";
import type { Observation } from "../src/core/types.js";

const BASE_NOW = new Date("2026-12-20T06:00:00.000Z");

function makeObs(overrides: Partial<Observation> = {}): Observation {
  return {
    stationId: "test-station",
    stationName: "Test Station",
    city: "Delhi",
    state: "Delhi",
    lat: 28.6139,
    lng: 77.209,
    sourceTimestamp: "2026-12-20T05:30:00.000Z", // 0.5h old
    fetchedAt: BASE_NOW.toISOString(),
    pollutants: {
      "PM2.5": 80,
      PM10: 150,
      NO2: 40,
      SO2: 15,
      CO: 1.2,
      OZONE: 30,
    },
    aqi: 167,
    aqiBasis: "estimated",
    source: "cpcb_api",
    ...overrides,
  };
}

describe("AirTrust engine", () => {
  it("weights sum to 1", () => {
    const sum =
      AIRTRUST_CONFIG.weights.freshness +
      AIRTRUST_CONFIG.weights.distance +
      AIRTRUST_CONFIG.weights.completeness +
      AIRTRUST_CONFIG.weights.consistency;
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
  });

  it("scores a fresh, close, complete observation as HIGH", () => {
    const res = calculateAirTrust({
      observation: makeObs(),
      targetLat: 28.615,
      targetLng: 77.21,
      targetName: "Test Ground",
      now: BASE_NOW,
    });
    expect(res.score).toBe(100);
    expect(res.band).toBe("HIGH");
  });

  it("degrades freshness correctly at 23h and 25h", () => {
    const at23 = calculateAirTrust({
      observation: makeObs({
        sourceTimestamp: new Date(BASE_NOW.getTime() - 23 * 3600_000).toISOString(),
      }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    const at25 = calculateAirTrust({
      observation: makeObs({
        sourceTimestamp: new Date(BASE_NOW.getTime() - 25 * 3600_000).toISOString(),
      }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(at23.factors.freshness.value).toBeGreaterThan(0);
    expect(at23.factors.freshness.value).toBeLessThan(10);
    expect(at25.factors.freshness.value).toBe(0);
  });

  it("degrades distance correctly at 1km, 10km, and 30km", () => {
    // ~1 km north: +0.009 deg lat; ~10 km: +0.09; ~30 km: +0.27
    const d1 = calculateAirTrust({
      observation: makeObs(),
      targetLat: 28.6139 + 0.009,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    const d10 = calculateAirTrust({
      observation: makeObs(),
      targetLat: 28.6139 + 0.09,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    const d30 = calculateAirTrust({
      observation: makeObs(),
      targetLat: 28.6139 + 0.27,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(d1.factors.distance.value).toBe(100);
    expect(d10.factors.distance.value).toBeGreaterThan(50);
    expect(d10.factors.distance.value).toBeLessThan(80);
    expect(d30.factors.distance.value).toBe(0);
  });

  it("scores completeness based on weighted pollutant availability", () => {
    const partial = calculateAirTrust({
      observation: makeObs({
        pollutants: { "PM2.5": 80, PM10: null, NO2: null, SO2: null, CO: null, OZONE: null },
      }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(partial.factors.completeness.value).toBe(25); // 2/8 weight
  });

  it("returns INSUFFICIENT_DATA for invalid timestamp, missing coords, or missing PM", () => {
    const badTs = calculateAirTrust({
      observation: makeObs({ sourceTimestamp: null }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(badTs.score).toBeNull();
    expect(badTs.band).toBe("INSUFFICIENT_DATA");

    const badCoords = calculateAirTrust({
      observation: makeObs({ lat: null, lng: null }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(badCoords.band).toBe("INSUFFICIENT_DATA");

    const noPm = calculateAirTrust({
      observation: makeObs({ pollutants: { NO2: 40, SO2: 10 } }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(noPm.band).toBe("INSUFFICIENT_DATA");
  });

  it("penalizes negative values and AQI discrepancy", () => {
    const bad = calculateAirTrust({
      observation: makeObs({
        pollutants: { "PM2.5": -10, PM10: 50, NO2: 20, SO2: 10, CO: 0.5, OZONE: 20 },
        aqi: 350, // Differs from PM sub-index (50) by >100
      }),
      targetLat: 28.6139,
      targetLng: 77.209,
      now: BASE_NOW,
    });
    expect(bad.factors.consistency.value).toBe(40); // 100 - 40 - 20
  });
});
