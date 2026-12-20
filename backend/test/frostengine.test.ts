import { describe, expect, it } from "vitest";
import { applyActivityStrictness, runFrostEngine } from "../src/core/frostengine.js";
import type { LocationAssessment } from "../src/core/types.js";

function makeAssessment(
  id: string,
  name: string,
  aqi: number | null,
  score: number | null,
  band: LocationAssessment["airTrust"]["band"]
): LocationAssessment {
  return {
    locationId: id,
    name,
    city: "Delhi",
    state: "Delhi",
    lat: 28.6,
    lng: 77.2,
    station: {
      id: `st-${id}`,
      name: `Station ${id}`,
      city: "Delhi",
      distanceKm: 2,
      source: "cpcb_api",
      sourceLabel: "CPCB",
    },
    observation: {
      aqi,
      aqiBasis: aqi !== null ? "estimated" : null,
      category: aqi !== null ? (aqi <= 100 ? "Satisfactory" : aqi <= 200 ? "Moderate" : "Poor") : null,
      reportedAt: "2026-12-20T05:00:00.000Z",
      fetchedAt: "2026-12-20T05:30:00.000Z",
      ageHours: 0.5,
      pollutants: { "PM2.5": 60 },
    },
    airTrust: {
      score,
      band,
      factors: {
        freshness: { value: score ?? 0, weight: 0.4, detail: "" },
        distance: { value: score ?? 0, weight: 0.25, detail: "" },
        completeness: { value: score ?? 0, weight: 0.2, detail: "" },
        consistency: { value: score ?? 0, weight: 0.15, detail: "" },
      },
      reasons: [],
      disclaimer: "AirTrust measures data reliability, not health safety.",
      ageHours: 0.5,
      distanceKm: 2,
    },
  };
}

describe("FrostEngine deterministic recommendations", () => {
  it("demotes low-trust locations even when they report a lower AQI", () => {
    const lowTrust = makeAssessment("a", "Weak Ground", 80, 25, "VERY_LOW");
    const reliable = makeAssessment("b", "Reliable Ground", 140, 88, "HIGH");
    const res = runFrostEngine([lowTrust, reliable], "cricket");
    expect(res.hasReliableChoice).toBe(true);
    expect(res.chosen?.locationId).toBe("b");
    expect(res.alternatives[0].weak).toBe(true);
    expect(res.label).toBe("Current-conditions comparison, not a forecast.");
  });

  it("refuses to recommend when all locations are weak", () => {
    const w1 = makeAssessment("a", "Weak 1", 90, 20, "VERY_LOW");
    const w2 = makeAssessment("b", "Missing 2", null, null, "INSUFFICIENT_DATA");
    const res = runFrostEngine([w1, w2], "running");
    expect(res.hasReliableChoice).toBe(false);
    expect(res.chosen).toBeNull();
    expect(res.reason).toBe("No location has reliable enough data right now.");
  });

  it("applies one category stricter guidance for intensive activities", () => {
    expect(applyActivityStrictness("Moderate", "walking")).toBe("Moderate");
    expect(applyActivityStrictness("Moderate", "cricket")).toBe("Poor");
    expect(applyActivityStrictness("Moderate", "running")).toBe("Poor");
    expect(applyActivityStrictness("Moderate", "cycling")).toBe("Poor");
  });
});
