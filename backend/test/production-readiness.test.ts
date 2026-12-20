import { describe, expect, it } from "vitest";
import { InMemoryCognitoStorage, isCognitoConfigured } from "../../src/auth/cognito.js";
import { csvEscape } from "../src/handlers/report-export.js";
import { keys, ttlPlusDays } from "../src/shared/db.js";
import { CURATED_LOCATIONS } from "../src/shared/locations.js";

describe("Cognito in-memory storage, DynamoDB keys, and CSV security", () => {
  it("stores and clears Cognito tokens strictly in memory", async () => {
    const store = new InMemoryCognitoStorage();
    expect(await store.getItem("k")).toBeNull();
    await store.setItem("CognitoIdentityServiceProvider.client.idToken", "header.payload.sig");
    expect(await store.getItem("CognitoIdentityServiceProvider.client.idToken")).toBe(
      "header.payload.sig"
    );
    await store.removeItem("CognitoIdentityServiceProvider.client.idToken");
    expect(await store.getItem("CognitoIdentityServiceProvider.client.idToken")).toBeNull();
    await store.setItem("a", "1");
    await store.setItem("b", "2");
    store.clear();
    expect(await store.getItem("a")).toBeNull();
    expect(await store.getItem("b")).toBeNull();
  });

  it("reports Cognito unconfigured when VITE_USER_POOL_ID/CLIENT_ID are absent", () => {
    expect(isCognitoConfigured()).toBe(false);
  });

  it("neutralizes spreadsheet formula injection in report-export csvEscape", () => {
    expect(csvEscape("=cmd|'/C calc'!A0")).toBe("\"'=cmd|'/C calc'!A0\"");
    expect(csvEscape("+1+2")).toBe("\"'+1+2\"");
    expect(csvEscape("-10")).toBe("\"'-10\"");
    expect(csvEscape("@SUM(A1)")).toBe("\"'@SUM(A1)\"");
    expect(csvEscape("Shivaji Park, \"Dadar\"")).toBe("\"Shivaji Park, \"\"Dadar\"\"\"");
    expect(csvEscape(null)).toBe("\"\"");
  });

  it("generates consistent DynamoDB single-table keys and 30-day TTL", () => {
    expect(keys.stationLatest("st-1")).toEqual({ PK: "STATION#st-1", SK: "LATEST" });
    expect(keys.stationObs("st-1", "2026-12-20T06:00:00Z")).toEqual({
      PK: "STATION#st-1",
      SK: "OBS#2026-12-20T06:00:00Z",
    });
    expect(keys.userLocation("sub-1", "mumbai-shivaji-park")).toEqual({
      PK: "USER#sub-1",
      SK: "LOC#mumbai-shivaji-park",
    });
    expect(keys.userAlert("sub-1", "a1")).toEqual({
      PK: "USER#sub-1",
      SK: "ALERT#a1",
    });
    expect(keys.alertEvent("a1", "2026-12-20T06:00:00Z")).toEqual({
      PK: "ALERT#a1",
      SK: "EVT#2026-12-20T06:00:00Z",
    });
    const baseMs = Date.parse("2026-12-20T00:00:00Z");
    expect(ttlPlusDays(30, baseMs) - Math.floor(baseMs / 1000)).toBe(30 * 86400);
  });

  it("bundles all 12 curated Indian grounds statically for Lambda", () => {
    expect(CURATED_LOCATIONS.length).toBe(12);
    for (const loc of CURATED_LOCATIONS) {
      expect(loc.lat).toBeGreaterThanOrEqual(6);
      expect(loc.lat).toBeLessThanOrEqual(38);
      expect(loc.lng).toBeGreaterThanOrEqual(68);
      expect(loc.lng).toBeLessThanOrEqual(98);
    }
  });
});
