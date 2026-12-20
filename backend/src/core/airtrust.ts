import { getPmOnlySubIndex } from "./aqi.js";
import { AIRTRUST_CONFIG } from "./config.js";
import { haversine } from "./distance.js";
import type { AirTrustBand, AirTrustResult, Observation, PollutantId } from "./types.js";

function clamp(n: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, n));
}

function getBand(score: number): AirTrustBand {
  if (score >= AIRTRUST_CONFIG.bands.HIGH) return "HIGH";
  if (score >= AIRTRUST_CONFIG.bands.MODERATE) return "MODERATE";
  if (score >= AIRTRUST_CONFIG.bands.LOW) return "LOW";
  return "VERY_LOW";
}

export interface CalculateAirTrustInput {
  observation: Observation;
  targetLat: number;
  targetLng: number;
  targetName?: string;
  now?: Date;
}

/**
 * Pure, deterministic AirTrust data-reliability calculation (0-100).
 * Measures DATA RELIABILITY, NOT health safety.
 */
export function calculateAirTrust(input: CalculateAirTrustInput): AirTrustResult {
  const { observation, targetLat, targetLng, targetName = "selected location" } = input;
  const nowMs = (input.now ?? new Date()).getTime();

  const insufficientReasons: string[] = [];

  // Mandatory check 1: valid source timestamp
  const parsedTs = observation.sourceTimestamp
    ? Date.parse(observation.sourceTimestamp)
    : Number.NaN;
  const hasValidTs = Number.isFinite(parsedTs);
  if (!hasValidTs) {
    insufficientReasons.push("Source observation timestamp is missing or invalid.");
  }

  // Mandatory check 2: valid station coordinates
  const hasCoords =
    typeof observation.lat === "number" &&
    Number.isFinite(observation.lat) &&
    typeof observation.lng === "number" &&
    Number.isFinite(observation.lng);
  if (!hasCoords) {
    insufficientReasons.push("Monitoring station coordinates are missing or invalid.");
  }

  // Mandatory check 3: PM2.5 or PM10 must be reported
  const hasPm25 =
    typeof observation.pollutants["PM2.5"] === "number" &&
    Number.isFinite(observation.pollutants["PM2.5"]);
  const hasPm10 =
    typeof observation.pollutants.PM10 === "number" &&
    Number.isFinite(observation.pollutants.PM10);
  if (!hasPm25 && !hasPm10) {
    insufficientReasons.push("Neither PM2.5 nor PM10 is reported for this observation.");
  }

  const distanceKm = hasCoords
    ? Math.round(haversine(targetLat, targetLng, observation.lat!, observation.lng!) * 10) / 10
    : null;

  const ageHours = hasValidTs
    ? Math.max(0, Math.round(((nowMs - parsedTs) / (1000 * 60 * 60)) * 10) / 10)
    : null;

  if (insufficientReasons.length > 0) {
    return {
      score: null,
      band: "INSUFFICIENT_DATA",
      factors: {
        freshness: {
          value: 0,
          weight: AIRTRUST_CONFIG.weights.freshness,
          detail: hasValidTs
            ? `Reading is ${ageHours!.toFixed(1)} hours old.`
            : "Observation timestamp is missing.",
        },
        distance: {
          value: 0,
          weight: AIRTRUST_CONFIG.weights.distance,
          detail: hasCoords
            ? `Station is ${distanceKm!.toFixed(1)} km from ${targetName}.`
            : "Station coordinates are missing.",
        },
        completeness: {
          value: 0,
          weight: AIRTRUST_CONFIG.weights.completeness,
          detail:
            !hasPm25 && !hasPm10
              ? "Required particulate readings (PM2.5 or PM10) are unavailable."
              : "Incomplete mandatory inputs.",
        },
        consistency: {
          value: 0,
          weight: AIRTRUST_CONFIG.weights.consistency,
          detail: "Consistency check skipped due to insufficient mandatory data.",
        },
      },
      reasons: insufficientReasons,
      disclaimer: AIRTRUST_CONFIG.disclaimer,
      ageHours,
      distanceKm,
    };
  }

  const reasons: string[] = [];

  // Factor 1: Freshness (40%)
  const exactAgeHours = Math.max(0, (nowMs - parsedTs) / (1000 * 60 * 60));
  const { fullScoreHours, zeroScoreHours } = AIRTRUST_CONFIG.freshness;
  let freshnessVal: number;
  if (exactAgeHours <= fullScoreHours) {
    freshnessVal = 100;
  } else if (exactAgeHours >= zeroScoreHours) {
    freshnessVal = 0;
  } else {
    freshnessVal =
      100 * (1 - (exactAgeHours - fullScoreHours) / (zeroScoreHours - fullScoreHours));
  }
  freshnessVal = Math.round(clamp(freshnessVal));
  const freshnessDetail =
    exactAgeHours < 1
      ? `Reading is ${Math.max(1, Math.round(exactAgeHours * 60))} minutes old.`
      : `Reading is ${ageHours!.toFixed(1)} hours old.`;
  if (exactAgeHours > AIRTRUST_CONFIG.liveThresholdHours) {
    reasons.push(`Observation is ${ageHours!.toFixed(1)} hours old (stale beyond 3 hours).`);
  }

  // Factor 2: Distance (25%)
  const exactDistKm = haversine(targetLat, targetLng, observation.lat!, observation.lng!);
  const { fullScoreKm, zeroScoreKm } = AIRTRUST_CONFIG.distance;
  let distanceVal: number;
  if (exactDistKm <= fullScoreKm) {
    distanceVal = 100;
  } else if (exactDistKm >= zeroScoreKm) {
    distanceVal = 0;
  } else {
    distanceVal = 100 * (1 - (exactDistKm - fullScoreKm) / (zeroScoreKm - fullScoreKm));
  }
  distanceVal = Math.round(clamp(distanceVal));
  const distanceDetail = `Station is ${distanceKm!.toFixed(1)} km from ${targetName}.`;
  if (exactDistKm > 10) {
    reasons.push(`Station is ${distanceKm!.toFixed(1)} km away from ${targetName}.`);
  }

  // Factor 3: Completeness (20%)
  const cWeights = AIRTRUST_CONFIG.completenessWeights;
  let totalWeight = 0;
  let reportedWeight = 0;
  let totalCount = 0;
  let reportedCount = 0;
  (Object.keys(cWeights) as PollutantId[]).forEach((pid) => {
    const w = cWeights[pid] ?? 0;
    totalWeight += w;
    totalCount += 1;
    const val = observation.pollutants[pid];
    if (typeof val === "number" && Number.isFinite(val)) {
      reportedWeight += w;
      reportedCount += 1;
    }
  });
  const completenessVal = Math.round(
    clamp(totalWeight > 0 ? (reportedWeight / totalWeight) * 100 : 0)
  );
  const completenessDetail = `${reportedCount} of ${totalCount} weighted pollutants are reported (${reportedWeight}/${totalWeight} weight).`;
  if (reportedCount < totalCount) {
    const missing = (Object.keys(cWeights) as PollutantId[]).filter(
      (pid) => typeof observation.pollutants[pid] !== "number"
    );
    reasons.push(`Missing pollutant values: ${missing.join(", ")}.`);
  }

  // Factor 4: Consistency (15%)
  let consistencyVal = 100;
  const issues: string[] = [];

  let hasNegative = false;
  let hasImplausible = false;
  (Object.keys(observation.pollutants) as PollutantId[]).forEach((pid) => {
    const val = observation.pollutants[pid];
    if (typeof val !== "number" || !Number.isFinite(val)) return;
    if (val < 0) hasNegative = true;
    const pMax = AIRTRUST_CONFIG.plausibleMax[pid];
    if (pMax !== undefined && val > pMax) hasImplausible = true;
  });

  if (hasNegative) {
    consistencyVal -= AIRTRUST_CONFIG.consistencyPenalties.negativeValue;
    issues.push("Negative pollutant value detected.");
  }
  if (hasImplausible) {
    consistencyVal -= AIRTRUST_CONFIG.consistencyPenalties.implausibleValue;
    issues.push("Pollutant reading exceeds plausible maximum.");
  }

  const pmSub =
    observation.source === "cpcb_api"
      ? (() => {
          const p25 = observation.pollutants["PM2.5"];
          const p10 = observation.pollutants.PM10;
          const vals = [p25, p10].filter(
            (v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0
          );
          return vals.length > 0 ? Math.max(...vals) : null;
        })()
      : getPmOnlySubIndex(observation.pollutants);
  if (
    observation.aqi !== null &&
    pmSub !== null &&
    Math.abs(observation.aqi - pmSub) >
      AIRTRUST_CONFIG.consistencyPenalties.aqiDiscrepancyThreshold
  ) {
    consistencyVal -= AIRTRUST_CONFIG.consistencyPenalties.aqiDiscrepancy;
    issues.push(
      `Reported/estimated AQI (${observation.aqi}) differs from PM-based sub-index (${pmSub}) by more than 100.`
    );
  }

  consistencyVal = Math.round(clamp(consistencyVal));
  const consistencyDetail =
    issues.length === 0 ? "No data-quality issues were found." : issues.join(" ");
  if (issues.length > 0) {
    reasons.push(...issues);
  }

  if (observation.source === "open_meteo_cams") {
    reasons.push(
      "Uses Open-Meteo CAMS atmospheric model grid for this coordinate because no personal data.gov.in key covers this city."
    );
  }

  if (reasons.length === 0) {
    reasons.push("Recent, nearby, and complete observation with no anomalies detected.");
  }

  const score = Math.round(
    AIRTRUST_CONFIG.weights.freshness * freshnessVal +
      AIRTRUST_CONFIG.weights.distance * distanceVal +
      AIRTRUST_CONFIG.weights.completeness * completenessVal +
      AIRTRUST_CONFIG.weights.consistency * consistencyVal
  );

  return {
    score: clamp(score),
    band: getBand(clamp(score)),
    factors: {
      freshness: {
        value: freshnessVal,
        weight: AIRTRUST_CONFIG.weights.freshness,
        detail: freshnessDetail,
      },
      distance: {
        value: distanceVal,
        weight: AIRTRUST_CONFIG.weights.distance,
        detail: distanceDetail,
      },
      completeness: {
        value: completenessVal,
        weight: AIRTRUST_CONFIG.weights.completeness,
        detail: completenessDetail,
      },
      consistency: {
        value: consistencyVal,
        weight: AIRTRUST_CONFIG.weights.consistency,
        detail: consistencyDetail,
      },
    },
    reasons,
    disclaimer: AIRTRUST_CONFIG.disclaimer,
    ageHours,
    distanceKm,
  };
}
