import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  normalizeCpcbRecords,
  parseIstTimestampToUtc,
  validateIndiaCoords,
} from "../src/core/normalize.js";

describe("CPCB data normalization", () => {
  it("converts IST DD-MM-YYYY HH:mm:ss timestamps to UTC ISO", () => {
    const utc = parseIstTimestampToUtc("20-12-2026 09:00:00");
    expect(utc).toBe("2026-12-20T03:30:00.000Z");
    expect(parseIstTimestampToUtc("invalid")).toBeNull();
    expect(parseIstTimestampToUtc("NA")).toBeNull();
  });

  it("validates India coordinate bounds", () => {
    expect(validateIndiaCoords("16.5151", "80.5186")).toEqual({
      lat: 16.5151,
      lng: 80.5186,
    });
    expect(validateIndiaCoords("51.5074", "-0.1278")).toBeNull();
    expect(validateIndiaCoords("NA", "80.0")).toBeNull();
  });

  it("groups station records, preserves NA as null, and counts skipped rows", () => {
    const result = normalizeCpcbRecords([
      {
        state: "Delhi",
        city: "Delhi",
        station: "ITO, Delhi - CPCB",
        last_update: "20-12-2026 09:00:00",
        latitude: "28.6286",
        longitude: "77.2410",
        pollutant_id: "PM2.5",
        min_value: "100",
        max_value: "200",
        avg_value: "NA",
      },
      {
        state: "Delhi",
        city: "Delhi",
        station: "ITO, Delhi - CPCB",
        last_update: "20-12-2026 09:00:00",
        latitude: "28.6286",
        longitude: "77.2410",
        pollutant_id: "PM10",
        min_value: "150",
        max_value: "240",
        avg_value: "190",
      },
      {
        state: "Delhi",
        city: "Delhi",
        station: "Bad Row",
        pollutant_id: "UNKNOWN",
      },
    ]);

    expect(result.observations).toHaveLength(1);
    expect(result.skippedCount).toBe(1);
    // Must store null instead of substituting min/max
    expect(result.observations[0].pollutants["PM2.5"]).toBeNull();
    expect(result.observations[0].pollutants.PM10).toBe(190);
    expect(result.observations[0].aqiBasis).toBe("estimated");
    expect(result.observations[0].sourceTimestamp).toBe("2026-12-20T03:30:00.000Z");
  });

  it("parses real saved data.gov.in fixture cleanly", () => {
    const fixturePath = path.resolve(process.cwd(), "data/fixtures/cpcb-sample.json");
    const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const result = normalizeCpcbRecords(raw.records);
    expect(result.observations.length).toBeGreaterThan(0);
    expect(result.skippedCount).toBe(0);
    const first = result.observations[0];
    expect(first.stationId).toBeTruthy();
    expect(first.lat).not.toBeNull();
    expect(first.lng).not.toBeNull();
    expect(first.sourceTimestamp).toMatch(/Z$/);
  });
});
