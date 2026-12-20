import crypto from "crypto";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { calculateAirTrust } from "../core/airtrust.js";
import { evaluateAlertRule } from "../core/alert-logic.js";
import { getAqiCategory } from "../core/aqi.js";
import { haversine } from "../core/distance.js";
import type { AlertEvent, LocationAssessment, Observation } from "../core/types.js";
import { dynamoRepo } from "../shared/dynamodb-repo.js";
import { CURATED_LOCATIONS } from "../shared/locations.js";

const sns = new SNSClient({});

function nearestStation(
  stations: Observation[],
  lat: number,
  lng: number,
  radiusKm = 150
): Observation | null {
  let best: { obs: Observation; dist: number } | null = null;
  for (const obs of stations) {
    if (obs.lat === null || obs.lng === null) continue;
    const dist = haversine(lat, lng, obs.lat, obs.lng);
    if (dist <= radiusKm && (!best || dist < best.dist)) {
      best = { obs, dist };
    }
  }
  return best?.obs ?? null;
}

/**
 * Scheduled AWS Lambda handler (every 30 minutes) evaluating all active FrostAlert rules
 * stored in DynamoDB FrostguardTable. Publishes to Amazon SNS only when ALERTS_TOPIC_ARN
 * is configured and the rule subscriptionStatus is Confirmed.
 */
export async function handler(): Promise<{ statusCode: number; body: string }> {
  const topicArn = (process.env.ALERTS_TOPIC_ARN ?? "").trim();
  const [activeRules, stations] = await Promise.all([
    dynamoRepo.getAllActiveAlerts(),
    dynamoRepo.getAllLatestStations(),
  ]);

  let evaluated = 0;
  let triggered = 0;
  let sent = 0;
  let skipped = 0;

  for (const rule of activeRules) {
    evaluated += 1;
    const loc = CURATED_LOCATIONS.find((l) => l.id === rule.locationId);
    if (!loc) {
      skipped += 1;
      continue;
    }
    const obs =
      (rule.stationId
        ? stations.find((s) => s.stationId === rule.stationId)
        : undefined) ?? nearestStation(stations, loc.lat, loc.lng);
    if (!obs) {
      skipped += 1;
      continue;
    }

    const airTrust = calculateAirTrust({
      observation: obs,
      targetLat: loc.lat,
      targetLng: loc.lng,
      targetName: loc.name,
    });

    const assessment: LocationAssessment = {
      locationId: loc.id,
      name: loc.name,
      city: loc.city,
      state: loc.state,
      lat: loc.lat,
      lng: loc.lng,
      station: {
        id: obs.stationId,
        name: obs.stationName,
        city: obs.city,
        distanceKm: airTrust.distanceKm,
        source: obs.source ?? "open_meteo_cams",
        sourceLabel: obs.sourceLabel ?? "Open-Meteo CAMS",
      },
      observation: {
        aqi: obs.aqi,
        aqiBasis: obs.aqiBasis,
        category: obs.aqi !== null ? getAqiCategory(obs.aqi) : null,
        dominantPollutant: obs.dominantPollutant,
        reportedAt: obs.sourceTimestamp,
        fetchedAt: obs.fetchedAt,
        ageHours: airTrust.ageHours,
        pollutants: obs.pollutants,
      },
      airTrust,
    };

    const recent = await dynamoRepo.getEventsForAlert(rule.id, 1);
    const decision = evaluateAlertRule(rule, assessment, {
      lastAqi: recent[0]?.snapshot.aqi ?? null,
      snsConfigured: Boolean(topicArn),
    });

    if (!decision.shouldTrigger || !decision.type) {
      skipped += 1;
      continue;
    }

    triggered += 1;
    let finalOutcome: AlertEvent["outcome"] = "SKIPPED";
    let finalMessage = decision.reason;

    if (decision.outcome === "SENT" && topicArn) {
      try {
        await sns.send(
          new PublishCommand({
            TopicArn: topicArn,
            Subject: `FROSTGUARD AI Alert — ${loc.name}`,
            Message: `${decision.reason}\n\nLocation: ${loc.name} (${loc.city})\nAQI: ${
              obs.aqi ?? "Unavailable"
            }\nAirTrust Reliability: ${airTrust.score ?? "N/A"}/100 (${airTrust.band})\nDisclaimer: AirTrust measures data reliability, not air safety.`,
          })
        );
        finalOutcome = "SENT";
        sent += 1;
      } catch (err) {
        finalOutcome = "FAILED";
        finalMessage = `${decision.reason} SNS publish failed: ${
          err instanceof Error ? err.message : "unknown error"
        }`;
      }
    } else {
      skipped += 1;
    }

    const evt: AlertEvent = {
      id: crypto.randomUUID(),
      alertId: rule.id,
      type: decision.type,
      outcome: finalOutcome,
      message: finalMessage,
      snapshot: {
        aqi: assessment.observation.aqi,
        ageHours: assessment.observation.ageHours,
        airTrustScore: assessment.airTrust.score,
      },
      createdAt: new Date().toISOString(),
    };
    await dynamoRepo.putAlertEvent(evt);
    await dynamoRepo.updateAlertLastSent(rule.userId, rule.id, evt.createdAt);
  }

  const summary = { evaluated, triggered, sent, skipped };
  console.log(JSON.stringify({ event: "alert_evaluation_complete", ...summary }));
  return { statusCode: 200, body: JSON.stringify(summary) };
}
