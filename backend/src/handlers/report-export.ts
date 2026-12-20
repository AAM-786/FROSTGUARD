import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { calculateAirTrust } from "../core/airtrust.js";
import { AIRTRUST_CONFIG } from "../core/config.js";
import { dynamoRepo } from "../shared/dynamodb-repo.js";
import { CURATED_LOCATIONS } from "../shared/locations.js";
import { fetchOpenMeteoObservation } from "../shared/upstream.js";

const s3 = new S3Client({});

export function csvEscape(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function json(statusCode: number, data: unknown, error: { code: string; message: string } | null): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
    },
    body: JSON.stringify({ data, error }),
  };
}

/**
 * AWS Lambda handler for POST /api/v1/me/report.
 * Queries real observations from DynamoDB (or Open-Meteo 24h archive), builds a
 * formula-safe CSV, writes to the private S3 reports bucket (AES256, 1-day TTL),
 * and returns a 5-minute pre-signed download URL scoped to the Cognito JWT sub.
 */
export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const ctx = event.requestContext as APIGatewayProxyEventV2["requestContext"] & {
    authorizer?: { jwt?: { claims?: { sub?: string } } };
  };
  const sub = ctx.authorizer?.jwt?.claims?.sub;
  if (!sub) {
    return json(401, null, {
      code: "UNAUTHORIZED",
      message: "Valid Cognito JWT required.",
    });
  }

  const bucket = (process.env.REPORTS_BUCKET ?? "").trim();
  if (!bucket) {
    return json(503, null, {
      code: "REPORTS_BUCKET_MISSING",
      message: "S3 reports bucket is not configured.",
    });
  }

  let body: { locationId?: string; stationId?: string } = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body;
      body = JSON.parse(raw) as { locationId?: string; stationId?: string };
    } catch {
      return json(400, null, {
        code: "VALIDATION_ERROR",
        message: "Invalid JSON body.",
      });
    }
  }

  const stationId = (body.stationId ?? "").trim();
  const locationId = (body.locationId ?? "").trim();
  const loc =
    CURATED_LOCATIONS.find((l) => l.id === locationId) ?? CURATED_LOCATIONS[0];

  let stationName = loc.name;
  let sourceLabel = "Open-Meteo CAMS 24-hour real hourly archive";
  let rows: Array<Array<unknown>> = [];

  if (stationId) {
    const obsList = await dynamoRepo.getStationObservations(stationId, 48);
    if (obsList.length >= 3) {
      stationName = obsList[obsList.length - 1].stationName;
      sourceLabel = "DynamoDB polled observation history";
      rows = obsList.map((o) => {
        const trust = calculateAirTrust({
          observation: o,
          targetLat: o.lat ?? 0,
          targetLng: o.lng ?? 0,
          targetName: o.stationName,
        });
        return [
          o.sourceTimestamp ?? o.fetchedAt,
          stationName,
          o.source ?? "open_meteo_cams",
          o.aqi,
          o.pollutants["PM2.5"] ?? null,
          o.pollutants.PM10 ?? null,
          o.pollutants.NO2 ?? null,
          trust.score,
          (trust.ageHours ?? 99) > AIRTRUST_CONFIG.liveThresholdHours,
        ];
      });
    }
  }

  if (rows.length === 0) {
    const cams = await fetchOpenMeteoObservation(
      loc.lat,
      loc.lng,
      loc.name,
      loc.city,
      loc.state
    );
    if (cams) {
      rows = cams.history.map((pt) => [
        pt.timestamp,
        loc.name,
        pt.source,
        pt.aqi,
        pt.pm25,
        pt.pm10,
        pt.no2,
        pt.airTrustScore,
        pt.stale,
      ]);
    }
  }

  const headers = [
    "timestamp_utc",
    "station_name",
    "source",
    "estimated_aqi",
    "pm2_5_ug_m3",
    "pm10_ug_m3",
    "no2_ug_m3",
    "airtrust_score",
    "stale",
  ];
  const csv = [
    headers.join(","),
    ...rows.map((row) => row.map(csvEscape).join(",")),
  ].join("\n");

  const safeTarget = (locationId || stationId || "report").replace(
    /[^a-z0-9-]/gi,
    "_"
  );
  const filename = `frostguard-${safeTarget}.csv`;
  const objectKey = `reports/${sub.replace(/[^a-z0-9-]/gi, "")}/${Date.now()}-${filename}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: csv,
      ContentType: "text/csv; charset=utf-8",
      ServerSideEncryption: "AES256",
    })
  );

  const downloadUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    }),
    { expiresIn: 300 }
  );

  return json(
    200,
    {
      filename,
      sourceLabel,
      downloadUrl,
      expiresInSeconds: 300,
      deliveryMode: "s3_presigned",
    },
    null
  );
}
