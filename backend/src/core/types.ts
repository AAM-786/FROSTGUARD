export type PollutantId =
  | "PM2.5"
  | "PM10"
  | "NO2"
  | "SO2"
  | "CO"
  | "OZONE"
  | "NH3";

export type AqiCategory =
  | "Good"
  | "Satisfactory"
  | "Moderate"
  | "Poor"
  | "Very Poor"
  | "Severe";

export type AirTrustBand =
  | "HIGH"
  | "MODERATE"
  | "LOW"
  | "VERY_LOW"
  | "INSUFFICIENT_DATA";

export type ActivityType = "cricket" | "running" | "walking" | "cycling";

export type DataSourceType = "cpcb_api" | "waqi_api" | "open_meteo_cams";

export interface Observation {
  stationId: string;
  stationName: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  /** UTC ISO timestamp or null if parsing failed. */
  sourceTimestamp: string | null;
  fetchedAt: string;
  pollutants: Partial<Record<PollutantId, number | null>>;
  pollutantMin?: Partial<Record<PollutantId, number | null>>;
  pollutantMax?: Partial<Record<PollutantId, number | null>>;
  aqi: number | null;
  aqiBasis: "official" | "estimated" | null;
  dominantPollutant?: PollutantId;
  source?: DataSourceType;
  sourceLabel?: string;
}

export interface Factor {
  value: number;
  weight: number;
  detail: string;
}

export interface AirTrustResult {
  score: number | null;
  band: AirTrustBand;
  factors: {
    freshness: Factor;
    distance: Factor;
    completeness: Factor;
    consistency: Factor;
  };
  reasons: string[];
  disclaimer: string;
  ageHours: number | null;
  distanceKm: number | null;
}

export interface CuratedLocation {
  id: string;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  type: "cricket_ground" | "campus_ground" | "park" | "station_area";
  description: string;
  defaultActivity: ActivityType;
}

export interface LocationAssessment {
  locationId: string;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  station: {
    id: string;
    name: string;
    city: string;
    distanceKm: number | null;
    source: DataSourceType;
    sourceLabel: string;
  };
  observation: {
    aqi: number | null;
    aqiBasis: "official" | "estimated" | null;
    category: AqiCategory | null;
    dominantPollutant?: PollutantId;
    reportedAt: string | null;
    fetchedAt: string;
    ageHours: number | null;
    pollutants: Partial<Record<PollutantId, number | null>>;
  };
  airTrust: AirTrustResult;
}

export interface FrostEngineResult {
  chosen: LocationAssessment | null;
  aqi: number | null;
  category: AqiCategory | null;
  effectiveCategory: AqiCategory | null;
  airTrust: AirTrustResult | null;
  activity: ActivityType;
  guidance: string;
  reason: string;
  uncertainty: string;
  alternatives: Array<{
    assessment: LocationAssessment;
    rank: number;
    weak: boolean;
    note: string;
  }>;
  observationTime: string | null;
  hasReliableChoice: boolean;
  label: "Current-conditions comparison, not a forecast.";
}

export interface AlertRule {
  id: string;
  userId: string;
  locationId: string;
  locationName: string;
  stationId: string;
  thresholdAqi: number;
  staleHours: number;
  cooldownMin: number;
  email: string;
  subscriptionStatus: "Pending confirmation" | "Confirmed" | "In-app only";
  lastSentAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface AlertEvent {
  id: string;
  alertId: string;
  type: "AQI_THRESHOLD" | "AQI_DELTA" | "STALE_DATA" | "STATION_OFFLINE";
  outcome: "SENT" | "FAILED" | "SKIPPED";
  message: string;
  snapshot: {
    aqi: number | null;
    ageHours: number | null;
    airTrustScore: number | null;
  };
  createdAt: string;
}
