import { describe, expect, it } from "vitest";
import { haversine } from "../src/core/distance.js";

describe("haversine distance", () => {
  it("returns 0 for identical coordinates", () => {
    expect(haversine(19.076, 72.8777, 19.076, 72.8777)).toBe(0);
  });

  it("computes Mumbai to Pune within expected tolerance (~118-122 km)", () => {
    const km = haversine(19.076, 72.8777, 18.5204, 73.8567);
    expect(km).toBeGreaterThan(115);
    expect(km).toBeLessThan(125);
  });

  it("computes Delhi to Kolkata within expected tolerance (~1300-1320 km)", () => {
    const km = haversine(28.6139, 77.209, 22.5726, 88.3639);
    expect(km).toBeGreaterThan(1280);
    expect(km).toBeLessThan(1330);
  });
});
