import type { PollutantId } from "./types.js";

export const AIRTRUST_CONFIG = {
  weights: {
    freshness: 0.4,
    distance: 0.25,
    completeness: 0.2,
    consistency: 0.15,
  },
  freshness: {
    fullScoreHours: 1,
    zeroScoreHours: 24,
  },
  distance: {
    fullScoreKm: 2,
    zeroScoreKm: 25,
  },
  completenessWeights: {
    "PM2.5": 2,
    PM10: 2,
    NO2: 1,
    SO2: 1,
    CO: 1,
    OZONE: 1,
  } as Partial<Record<PollutantId, number>>,
  consistencyPenalties: {
    negativeValue: 40,
    implausibleValue: 30,
    aqiDiscrepancy: 20,
    aqiDiscrepancyThreshold: 100,
  },
  plausibleMax: {
    "PM2.5": 1000,
    PM10: 2000,
    NO2: 1000,
    SO2: 1000,
    CO: 100,
    OZONE: 1000,
    NH3: 2500,
  } as Record<PollutantId, number>,
  bands: {
    HIGH: 85,
    MODERATE: 65,
    LOW: 40,
    VERY_LOW: 0,
  },
  liveThresholdHours: 3,
  disclaimer:
    "AirTrust measures data reliability, not health safety. Always check the official AQI and public-health guidance.",
} as const;

export const INDIA_BOUNDS = {
  minLat: 6,
  maxLat: 38,
  minLng: 68,
  maxLng: 98,
} as const;

export const CPCB_RESOURCE_ID = "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
export const CPCB_PUBLIC_SAMPLE_KEY =
  "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b";
