import type { AqiCategory, PollutantId } from "./types.js";

export interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

/**
 * Official CPCB National Air Quality Index (India, 2014) breakpoints.
 * Units: ug/m3 for PM2.5, PM10, NO2, SO2, OZONE, NH3; mg/m3 for CO.
 * Verified against CPCB National AQI documentation:
 * - PM2.5 (24-hr): 0-30, 31-60, 61-90, 91-120, 121-250, 251+
 * - PM10  (24-hr): 0-50, 51-100, 101-250, 251-350, 351-430, 431+
 * - NO2   (24-hr): 0-40, 41-80, 81-180, 181-280, 281-400, 401+
 * - SO2   (24-hr): 0-40, 41-80, 81-380, 381-800, 801-1600, 1601+
 * - CO    (8-hr):  0-1.0, 1.1-2.0, 2.1-10, 10.1-17, 17.1-34, 34.1+
 * - O3    (8-hr):  0-50, 51-100, 101-168, 169-208, 209-748, 749+
 * - NH3   (24-hr): 0-200, 201-400, 401-800, 801-1200, 1201-1800, 1801+
 *
 * Continuous upper bounds are used for linear interpolation to avoid gaps
 * between integer values (e.g., 30.5 ug/m3 PM2.5).
 */
export const CPCB_BREAKPOINTS: Record<PollutantId, Breakpoint[]> = {
  "PM2.5": [
    { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
    { cLow: 30, cHigh: 60, iLow: 51, iHigh: 100 },
    { cLow: 60, cHigh: 90, iLow: 101, iHigh: 200 },
    { cLow: 90, cHigh: 120, iLow: 201, iHigh: 300 },
    { cLow: 120, cHigh: 250, iLow: 301, iHigh: 400 },
    { cLow: 250, cHigh: 380, iLow: 401, iHigh: 500 },
  ],
  PM10: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
    { cLow: 100, cHigh: 250, iLow: 101, iHigh: 200 },
    { cLow: 250, cHigh: 350, iLow: 201, iHigh: 300 },
    { cLow: 350, cHigh: 430, iLow: 301, iHigh: 400 },
    { cLow: 430, cHigh: 510, iLow: 401, iHigh: 500 },
  ],
  NO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
    { cLow: 80, cHigh: 180, iLow: 101, iHigh: 200 },
    { cLow: 180, cHigh: 280, iLow: 201, iHigh: 300 },
    { cLow: 280, cHigh: 400, iLow: 301, iHigh: 400 },
    { cLow: 400, cHigh: 520, iLow: 401, iHigh: 500 },
  ],
  SO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
    { cLow: 80, cHigh: 380, iLow: 101, iHigh: 200 },
    { cLow: 380, cHigh: 800, iLow: 201, iHigh: 300 },
    { cLow: 800, cHigh: 1600, iLow: 301, iHigh: 400 },
    { cLow: 1600, cHigh: 2400, iLow: 401, iHigh: 500 },
  ],
  CO: [
    { cLow: 0, cHigh: 1.0, iLow: 0, iHigh: 50 },
    { cLow: 1.0, cHigh: 2.0, iLow: 51, iHigh: 100 },
    { cLow: 2.0, cHigh: 10.0, iLow: 101, iHigh: 200 },
    { cLow: 10.0, cHigh: 17.0, iLow: 201, iHigh: 300 },
    { cLow: 17.0, cHigh: 34.0, iLow: 301, iHigh: 400 },
    { cLow: 34.0, cHigh: 51.0, iLow: 401, iHigh: 500 },
  ],
  OZONE: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
    { cLow: 100, cHigh: 168, iLow: 101, iHigh: 200 },
    { cLow: 168, cHigh: 208, iLow: 201, iHigh: 300 },
    { cLow: 208, cHigh: 748, iLow: 301, iHigh: 400 },
    { cLow: 748, cHigh: 1000, iLow: 401, iHigh: 500 },
  ],
  NH3: [
    { cLow: 0, cHigh: 200, iLow: 0, iHigh: 50 },
    { cLow: 200, cHigh: 400, iLow: 51, iHigh: 100 },
    { cLow: 400, cHigh: 800, iLow: 101, iHigh: 200 },
    { cLow: 800, cHigh: 1200, iLow: 201, iHigh: 300 },
    { cLow: 1200, cHigh: 1800, iLow: 301, iHigh: 400 },
    { cLow: 1800, cHigh: 2400, iLow: 401, iHigh: 500 },
  ],
};

export function getAqiCategory(aqi: number): AqiCategory {
  const rounded = Math.round(aqi);
  if (rounded <= 50) return "Good";
  if (rounded <= 100) return "Satisfactory";
  if (rounded <= 200) return "Moderate";
  if (rounded <= 300) return "Poor";
  if (rounded <= 400) return "Very Poor";
  return "Severe";
}

export function getAqiColor(category: AqiCategory | null): string {
  switch (category) {
    case "Good":
      return "#16A34A";
    case "Satisfactory":
      return "#CA8A04";
    case "Moderate":
      return "#EA580C";
    case "Poor":
      return "#DC2626";
    case "Very Poor":
      return "#7E22CE";
    case "Severe":
      return "#7F1D1D";
    default:
      return "#64748B";
  }
}

export function calculateSubIndex(
  pollutant: PollutantId,
  value: number | null | undefined
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return null;
  }

  const bands = CPCB_BREAKPOINTS[pollutant];
  if (!bands || bands.length === 0) return null;

  for (const bp of bands) {
    if (value <= bp.cHigh) {
      const sub =
        ((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (value - bp.cLow) +
        bp.iLow;
      return Math.round(Math.min(500, Math.max(0, sub)));
    }
  }

  // Concentrations above the highest Severe breakpoint are capped at 500 on the 0-500 scale.
  return 500;
}

export interface EstimatedAqiResult {
  aqi: number | null;
  category: AqiCategory | null;
  dominantPollutant?: PollutantId;
  subIndices: Partial<Record<PollutantId, number>>;
}

/**
 * Estimates CPCB-style AQI from reported pollutant averages.
 * Requires PM2.5 or PM10 at minimum. Always label result as estimated.
 */
export function estimateCpcbAqi(
  pollutants: Partial<Record<PollutantId, number | null>>
): EstimatedAqiResult {
  const pm25 = pollutants["PM2.5"];
  const pm10 = pollutants.PM10;
  const hasParticulate =
    (typeof pm25 === "number" && Number.isFinite(pm25) && pm25 >= 0) ||
    (typeof pm10 === "number" && Number.isFinite(pm10) && pm10 >= 0);

  if (!hasParticulate) {
    return { aqi: null, category: null, subIndices: {} };
  }

  const subIndices: Partial<Record<PollutantId, number>> = {};
  let maxSub = -1;
  let dominant: PollutantId | undefined;

  (Object.keys(CPCB_BREAKPOINTS) as PollutantId[]).forEach((pid) => {
    const val = pollutants[pid];
    const sub = calculateSubIndex(pid, val);
    if (sub !== null) {
      subIndices[pid] = sub;
      if (sub > maxSub) {
        maxSub = sub;
        dominant = pid;
      }
    }
  });

  if (maxSub < 0) {
    return { aqi: null, category: null, subIndices };
  }

  return {
    aqi: maxSub,
    category: getAqiCategory(maxSub),
    dominantPollutant: dominant,
    subIndices,
  };
}

export function getPmOnlySubIndex(
  pollutants: Partial<Record<PollutantId, number | null>>
): number | null {
  const pm25Sub = calculateSubIndex("PM2.5", pollutants["PM2.5"]);
  const pm10Sub = calculateSubIndex("PM10", pollutants.PM10);
  if (pm25Sub === null && pm10Sub === null) return null;
  if (pm25Sub === null) return pm10Sub;
  if (pm10Sub === null) return pm25Sub;
  return Math.max(pm25Sub, pm10Sub);
}
