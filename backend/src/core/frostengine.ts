import type {
  ActivityType,
  AqiCategory,
  FrostEngineResult,
  LocationAssessment,
} from "./types.js";

const CATEGORY_ORDER: AqiCategory[] = [
  "Good",
  "Satisfactory",
  "Moderate",
  "Poor",
  "Very Poor",
  "Severe",
];

const INTENSIVE_ACTIVITIES: ActivityType[] = ["cricket", "running", "cycling"];

function getGuidanceForCategory(category: AqiCategory | null): string {
  switch (category) {
    case "Good":
    case "Satisfactory":
      return "Generally suitable for normal outdoor activity; sensitive individuals should monitor symptoms.";
    case "Moderate":
      return "Sensitive individuals should reduce prolonged heavy exertion; shorter sessions may be appropriate for most people.";
    case "Poor":
      return "Avoid prolonged or intense outdoor exercise; consider indoor alternatives.";
    case "Very Poor":
    case "Severe":
      return "Avoid outdoor exercise and follow official public-health guidance.";
    default:
      return "Check official public-health guidance before outdoor exertion.";
  }
}

export function applyActivityStrictness(
  category: AqiCategory | null,
  activity: ActivityType
): AqiCategory | null {
  if (!category) return null;
  if (!INTENSIVE_ACTIVITIES.includes(activity)) return category;
  const idx = CATEGORY_ORDER.indexOf(category);
  if (idx === -1) return category;
  return CATEGORY_ORDER[Math.min(CATEGORY_ORDER.length - 1, idx + 1)];
}

export function isWeakAssessment(assessment: LocationAssessment): boolean {
  if (assessment.airTrust.band === "INSUFFICIENT_DATA") return true;
  if (assessment.airTrust.score === null) return true;
  if (assessment.airTrust.score < 40) return true;
  if (assessment.observation.aqi === null) return true;
  return false;
}

/**
 * Deterministic, explainable recommendation engine.
 * Never claims ML, never forecasts future conditions, and never trusts weak data blindly.
 */
export function runFrostEngine(
  locations: LocationAssessment[],
  activity: ActivityType
): FrostEngineResult {
  const LABEL = "Current-conditions comparison, not a forecast." as const;

  if (locations.length === 0) {
    return {
      chosen: null,
      aqi: null,
      category: null,
      effectiveCategory: null,
      airTrust: null,
      activity,
      guidance: "Select at least two locations to compare current conditions.",
      reason: "No locations were provided for comparison.",
      uncertainty: "No observations available.",
      alternatives: [],
      observationTime: null,
      hasReliableChoice: false,
      label: LABEL,
    };
  }

  const evaluated = locations.map((assessment) => ({
    assessment,
    weak: isWeakAssessment(assessment),
  }));

  // Rank trustworthy locations by lowest AQI first, tie-break by highest AirTrust score.
  // Weak locations always rank below trustworthy ones.
  evaluated.sort((a, b) => {
    if (a.weak !== b.weak) return a.weak ? 1 : -1;
    const aqiA = a.assessment.observation.aqi ?? Number.POSITIVE_INFINITY;
    const aqiB = b.assessment.observation.aqi ?? Number.POSITIVE_INFINITY;
    if (aqiA !== aqiB) return aqiA - aqiB;
    const scoreA = a.assessment.airTrust.score ?? -1;
    const scoreB = b.assessment.airTrust.score ?? -1;
    return scoreB - scoreA;
  });

  const trustworthy = evaluated.filter((e) => !e.weak);

  if (trustworthy.length === 0) {
    return {
      chosen: null,
      aqi: null,
      category: null,
      effectiveCategory: null,
      airTrust: null,
      activity,
      guidance:
        "Check official local advisories directly before scheduling outdoor activity.",
      reason: "No location has reliable enough data right now.",
      uncertainty:
        "Every selected location has either an AirTrust score below 40 or insufficient mandatory data (missing timestamp, coordinates, or PM readings). Readings are listed below with warnings instead of making an unsupported recommendation.",
      alternatives: evaluated.map((e, idx) => ({
        assessment: e.assessment,
        rank: idx + 1,
        weak: true,
        note:
          e.assessment.airTrust.band === "INSUFFICIENT_DATA"
            ? "Flagged: insufficient mandatory data for AirTrust."
            : `Flagged: low AirTrust score (${e.assessment.airTrust.score}/100).`,
      })),
      observationTime: evaluated[0]?.assessment.observation.reportedAt ?? null,
      hasReliableChoice: false,
      label: LABEL,
    };
  }

  const winner = trustworthy[0].assessment;
  const effectiveCategory = applyActivityStrictness(
    winner.observation.category,
    activity
  );
  const guidance = getGuidanceForCategory(effectiveCategory);
  const isIntensive = INTENSIVE_ACTIVITIES.includes(activity);

  const agePart =
    winner.observation.ageHours !== null
      ? `${winner.observation.ageHours.toFixed(1)}h old`
      : "age unknown";
  const distPart =
    winner.station.distanceKm !== null
      ? `${winner.station.distanceKm.toFixed(1)} km away`
      : "distance unknown";

  const reason = `${winner.name} has the lowest current AQI (${winner.observation.aqi}, ${winner.observation.category}) among locations with reliable data (AirTrust ${winner.airTrust.score}/100, ${winner.airTrust.band}). Its source observation is ${agePart} from a reference ${distPart}.${
    isIntensive
      ? ` Because ${activity} is treated as a higher-intensity activity than walking, guidance is adjusted one category stricter (${winner.observation.category} → ${effectiveCategory}). This is an internal comparison rule, not a medical threshold.`
      : ""
  }`;

  const uncertaintyParts: string[] = [];
  if (winner.airTrust.score !== null && winner.airTrust.score < 65) {
    const highAlt = trustworthy.find(
      (e) =>
        e.assessment.locationId !== winner.locationId &&
        e.assessment.airTrust.score !== null &&
        e.assessment.airTrust.score >= 65
    )?.assessment;
    uncertaintyParts.push(
      `Caution: ${winner.name} relies on a LOW-confidence observation (AirTrust ${winner.airTrust.score}/100${
        winner.station.distanceKm !== null
          ? `, ${winner.station.distanceKm.toFixed(1)} km away`
          : ""
      }).${
        highAlt
          ? ` For higher data confidence, review ${highAlt.name} (AirTrust ${highAlt.airTrust.score}/100, AQI ${highAlt.observation.aqi}).`
          : ""
      }`
    );
  }
  if (winner.observation.aqiBasis === "estimated") {
    uncertaintyParts.push(
      "AQI is estimated from reported pollutant averages using CPCB breakpoints; averaging periods may not match official 24-hour/8-hour windows."
    );
  }
  if (winner.station.source === "open_meteo_cams") {
    uncertaintyParts.push(
      "Reading originates from the Open-Meteo CAMS atmospheric model grid rather than a ground-level CPCB station."
    );
  }
  if (
    winner.observation.ageHours !== null &&
    winner.observation.ageHours >= 2
  ) {
    uncertaintyParts.push(
      `Observation is already ${winner.observation.ageHours.toFixed(
        1
      )} hours old; winter air quality can shift rapidly with inversion layers.`
    );
  }
  if (uncertaintyParts.length === 0) {
    uncertaintyParts.push(
      "Conditions represent a snapshot at the reported timestamp and can change quickly without warning."
    );
  }

  return {
    chosen: winner,
    aqi: winner.observation.aqi,
    category: winner.observation.category,
    effectiveCategory,
    airTrust: winner.airTrust,
    activity,
    guidance,
    reason,
    uncertainty: uncertaintyParts.join(" "),
    alternatives: evaluated.slice(1).map((e, idx) => ({
      assessment: e.assessment,
      rank: idx + 2,
      weak: e.weak,
      note: e.weak
        ? e.assessment.airTrust.band === "INSUFFICIENT_DATA"
          ? "Demoted: insufficient data for AirTrust."
          : `Demoted: weak AirTrust score (${e.assessment.airTrust.score}/100).`
        : `AQI ${e.assessment.observation.aqi} (${e.assessment.observation.category}) · AirTrust ${e.assessment.airTrust.score}/100`,
    })),
    observationTime: winner.observation.reportedAt,
    hasReliableChoice: true,
    label: LABEL,
  };
}
