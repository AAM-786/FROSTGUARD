import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { CPCB_RESOURCE_ID } from "../core/config.js";
import { normalizeCpcbRecords, type RawCpcbRecord } from "../core/normalize.js";
import type { Observation } from "../core/types.js";
import { dynamoRepo, type IngestStatusRecord } from "../shared/dynamodb-repo.js";
import { CURATED_LOCATIONS } from "../shared/locations.js";
import {
  fetchOpenMeteoObservation,
  fetchWaqiObservation,
  fetchWithTimeout,
} from "../shared/upstream.js";

const ssm = new SSMClient({});

async function readOptionalSsmSecret(paramName?: string): Promise<string> {
  const name = (paramName ?? "").trim();
  if (!name) return "";
  try {
    const res = await ssm.send(
      new GetParameterCommand({
        Name: name,
        WithDecryption: true,
      })
    );
    return (res.Parameter?.Value ?? "").trim();
  } catch {
    // Missing parameter is valid (for example, zero-key Open-Meteo fallback).
    return "";
  }
}

export async function runIngestionPass(): Promise<IngestStatusRecord> {
  const started = Date.now();
  const [dataGovKey, waqiToken, openAqKey] = await Promise.all([
    readOptionalSsmSecret(process.env.DATA_GOV_API_KEY_PARAM),
    readOptionalSsmSecret(process.env.WAQI_API_TOKEN_PARAM),
    readOptionalSsmSecret(process.env.OPENAQ_API_KEY_PARAM),
  ]);

  const hasDataGovKey = Boolean(dataGovKey);
  const hasWaqiToken = Boolean(waqiToken && waqiToken.toLowerCase() !== "demo");
  const hasOpenAqKey = Boolean(openAqKey);

  let fetched = 0;
  let skipped = 0;
  let errors = 0;
  let lastError: string | null = null;
  const writtenById = new Map<string, Observation>();

  // 1. Real CPCB ground feed when DATA_GOV_IN_API_KEY is stored in SSM and WAQI is not overriding.
  if (hasDataGovKey && !hasWaqiToken) {
    try {
      const url = `https://api.data.gov.in/resource/${CPCB_RESOURCE_ID}?api-key=${encodeURIComponent(
        dataGovKey
      )}&format=json&limit=1000&offset=0`;
      const res = await fetchWithTimeout(url);
      const payload = (await res.json()) as { records?: RawCpcbRecord[] };
      const rawRecords = Array.isArray(payload.records) ? payload.records : [];
      fetched += rawRecords.length;
      const normalized = normalizeCpcbRecords(rawRecords, new Date().toISOString());
      skipped += normalized.skippedCount;
      errors += normalized.errors.length;
      for (const obs of normalized.observations) {
        await dynamoRepo.saveStationObservation(obs);
        writtenById.set(obs.stationId, obs);
      }
    } catch (err) {
      errors += 1;
      lastError =
        err instanceof Error
          ? err.message
          : "CPCB upstream request failed; falling back to Open-Meteo CAMS.";
    }
  }

  // 2. Ensure every curated Indian ground has a fresh real WAQI or Open-Meteo CAMS observation in DynamoDB.
  for (const loc of CURATED_LOCATIONS) {
    let obs: Observation | null = null;
    if (hasWaqiToken) {
      obs = await fetchWaqiObservation(
        loc.lat,
        loc.lng,
        loc.city,
        loc.state,
        waqiToken
      );
    }
    if (!obs) {
      const cams = await fetchOpenMeteoObservation(
        loc.lat,
        loc.lng,
        loc.name,
        loc.city,
        loc.state
      );
      if (cams) obs = cams.observation;
    }
    if (obs) {
      await dynamoRepo.saveStationObservation(obs);
      writtenById.set(obs.stationId, obs);
      fetched += 1;
    } else {
      skipped += 1;
    }
  }

  const status: IngestStatusRecord = {
    fetched,
    stations: writtenById.size,
    skipped,
    errors,
    durationMs: Date.now() - started,
    completedAt: new Date().toISOString(),
    cpcbMode: hasDataGovKey || hasWaqiToken ? "personal_key" : "public_demo_slice",
    activeProvider: hasWaqiToken
      ? "waqi_live"
      : hasDataGovKey && !lastError
      ? "cpcb_personal"
      : "open_meteo_primary",
    hasWaqiToken,
    hasOpenAqKey,
    hasDataGovKey,
    lastError,
  };

  await dynamoRepo.saveIngestStatus(status);
  console.log(JSON.stringify({ event: "aws_ingest_complete", ...status }));
  return status;
}

/**
 * AWS Lambda handler invoked every 30 minutes by EventBridge Scheduler.
 * Reads optional API keys from SSM Parameter Store SecureString and persists
 * normalized observations + TTL records directly into DynamoDB FrostguardTable.
 */
export async function handler(): Promise<{ statusCode: number; body: string }> {
  const status = await runIngestionPass();
  return {
    statusCode: status.stations > 0 ? 200 : 503,
    body: JSON.stringify(status),
  };
}
