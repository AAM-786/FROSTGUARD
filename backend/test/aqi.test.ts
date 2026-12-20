import { describe, expect, it } from "vitest";
import {
  calculateSubIndex,
  estimateCpcbAqi,
  getAqiCategory,
} from "../src/core/aqi.js";

describe("CPCB AQI calculation", () => {
  it("maps category boundaries accurately", () => {
    expect(getAqiCategory(0)).toBe("Good");
    expect(getAqiCategory(50)).toBe("Good");
    expect(getAqiCategory(51)).toBe("Satisfactory");
    expect(getAqiCategory(100)).toBe("Satisfactory");
    expect(getAqiCategory(101)).toBe("Moderate");
    expect(getAqiCategory(200)).toBe("Moderate");
    expect(getAqiCategory(201)).toBe("Poor");
    expect(getAqiCategory(300)).toBe("Poor");
    expect(getAqiCategory(301)).toBe("Very Poor");
    expect(getAqiCategory(400)).toBe("Very Poor");
    expect(getAqiCategory(401)).toBe("Severe");
    expect(getAqiCategory(500)).toBe("Severe");
  });

  it("interpolates PM2.5 band edges cleanly", () => {
    expect(calculateSubIndex("PM2.5", 0)).toBe(0);
    expect(calculateSubIndex("PM2.5", 30)).toBe(50);
    expect(calculateSubIndex("PM2.5", 60)).toBe(100);
    expect(calculateSubIndex("PM2.5", 90)).toBe(200);
    expect(calculateSubIndex("PM2.5", 120)).toBe(300);
    expect(calculateSubIndex("PM2.5", 250)).toBe(400);
    expect(calculateSubIndex("PM2.5", 500)).toBe(500);
  });

  it("handles PM10, NO2, SO2, CO, OZONE band edges", () => {
    expect(calculateSubIndex("PM10", 50)).toBe(50);
    expect(calculateSubIndex("PM10", 100)).toBe(100);
    expect(calculateSubIndex("PM10", 250)).toBe(200);
    expect(calculateSubIndex("NO2", 40)).toBe(50);
    expect(calculateSubIndex("SO2", 80)).toBe(100);
    expect(calculateSubIndex("CO", 1.0)).toBe(50);
    expect(calculateSubIndex("CO", 2.0)).toBe(100);
    expect(calculateSubIndex("OZONE", 100)).toBe(100);
  });

  it("rejects negative and missing pollutant values", () => {
    expect(calculateSubIndex("PM2.5", -5)).toBeNull();
    expect(calculateSubIndex("PM2.5", null)).toBeNull();
    expect(calculateSubIndex("PM2.5", undefined)).toBeNull();
    expect(calculateSubIndex("PM2.5", Number.NaN)).toBeNull();
  });

  it("returns null when both PM2.5 and PM10 are missing", () => {
    const res = estimateCpcbAqi({ NO2: 50, SO2: 20, CO: 0.8 });
    expect(res.aqi).toBeNull();
    expect(res.category).toBeNull();
  });

  it("selects maximum sub-index and dominant pollutant", () => {
    const res = estimateCpcbAqi({ "PM2.5": 90, PM10: 95, NO2: 30 });
    expect(res.aqi).toBe(200);
    expect(res.category).toBe("Moderate");
    expect(res.dominantPollutant).toBe("PM2.5");
  });

  it("caps extreme out-of-range concentrations at 500", () => {
    const res = estimateCpcbAqi({ "PM2.5": 950, PM10: 1500 });
    expect(res.aqi).toBe(500);
    expect(res.category).toBe("Severe");
  });
});
