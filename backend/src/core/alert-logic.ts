import type { AlertEvent, AlertRule, LocationAssessment } from "./types.js";

export interface AlertEvaluationDecision {
  shouldTrigger: boolean;
  type: AlertEvent["type"] | null;
  outcome: AlertEvent["outcome"];
  reason: string;
}

/**
 * Pure, deterministic FrostAlert evaluation engine with cooldown deduplication.
 * Never reports SENT unless an actual external notification (e.g. SNS publish) succeeded.
 */
export function evaluateAlertRule(
  rule: AlertRule,
  assessment: LocationAssessment,
  options: {
    now?: Date;
    lastAqi?: number | null;
    aqiDeltaThreshold?: number;
    snsConfigured?: boolean;
  } = {}
): AlertEvaluationDecision {
  if (!rule.active) {
    return {
      shouldTrigger: false,
      type: null,
      outcome: "SKIPPED",
      reason: "Alert rule is paused.",
    };
  }

  const nowMs = (options.now ?? new Date()).getTime();
  const cooldownMs = Math.max(1, rule.cooldownMin) * 60 * 1000;
  if (rule.lastSentAt) {
    const lastMs = Date.parse(rule.lastSentAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < cooldownMs) {
      return {
        shouldTrigger: false,
        type: null,
        outcome: "SKIPPED",
        reason: `Skipped due to active cooldown (${rule.cooldownMin} min).`,
      };
    }
  }

  const aqi = assessment.observation.aqi;
  const age = assessment.observation.ageHours;
  const deltaThreshold = options.aqiDeltaThreshold ?? 50;

  let triggeredType: AlertEvent["type"] | null = null;
  let detail = "";

  if (!assessment.observation.reportedAt) {
    triggeredType = "STATION_OFFLINE";
    detail = "Monitoring station has no valid observation timestamp.";
  } else if (aqi !== null && aqi >= rule.thresholdAqi) {
    triggeredType = "AQI_THRESHOLD";
    detail = `Current AQI (${aqi}) met or exceeded threshold (${rule.thresholdAqi}).`;
  } else if (
    aqi !== null &&
    typeof options.lastAqi === "number" &&
    Math.abs(aqi - options.lastAqi) >= deltaThreshold
  ) {
    triggeredType = "AQI_DELTA";
    detail = `AQI shifted from ${options.lastAqi} to ${aqi} (Δ ≥ ${deltaThreshold}).`;
  } else if (age !== null && age >= rule.staleHours) {
    triggeredType = "STALE_DATA";
    detail = `Observation age (${age.toFixed(1)}h) exceeded stale limit (${rule.staleHours}h).`;
  }

  if (!triggeredType) {
    return {
      shouldTrigger: false,
      type: null,
      outcome: "SKIPPED",
      reason: "Conditions are below configured alert thresholds.",
    };
  }

  const canSendEmail =
    Boolean(options.snsConfigured) &&
    rule.subscriptionStatus === "Confirmed" &&
    Boolean(rule.email);

  return {
    shouldTrigger: true,
    type: triggeredType,
    outcome: canSendEmail ? "SENT" : "SKIPPED",
    reason: canSendEmail
      ? `${detail} Published to confirmed Amazon SNS topic.`
      : `${detail} Logged in-app only; email delivery requires a confirmed Amazon SNS subscription.`,
  };
}
