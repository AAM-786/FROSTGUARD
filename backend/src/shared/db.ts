/**
 * DynamoDB single-table key helpers matching Part E of the FROSTGUARD AI specification.
 * Used by AWS Lambda handlers deployed via template.yaml.
 */
export const TABLE_NAME = process.env.TABLE_NAME ?? "FrostguardTable";

export const keys = {
  stationMeta: (stationId: string) => ({
    PK: `STATION#${stationId}`,
    SK: "META",
  }),
  stationObs: (stationId: string, utcIso: string) => ({
    PK: `STATION#${stationId}`,
    SK: `OBS#${utcIso}`,
  }),
  stationLatest: (stationId: string) => ({
    PK: `STATION#${stationId}`,
    SK: "LATEST",
  }),
  cityGsi: (city: string, stationId: string) => ({
    GSI1PK: `CITY#${city.toUpperCase()}`,
    GSI1SK: `STATION#${stationId}`,
  }),
  userProfile: (sub: string) => ({
    PK: `USER#${sub}`,
    SK: "PROFILE",
  }),
  userLocation: (sub: string, id: string) => ({
    PK: `USER#${sub}`,
    SK: `LOC#${id}`,
  }),
  userAlert: (sub: string, id: string) => ({
    PK: `USER#${sub}`,
    SK: `ALERT#${id}`,
  }),
  alertEvent: (alertId: string, utcIso: string) => ({
    PK: `ALERT#${alertId}`,
    SK: `EVT#${utcIso}`,
  }),
};

export function ttlPlusDays(days = 30, fromMs = Date.now()): number {
  return Math.floor(fromMs / 1000) + days * 24 * 60 * 60;
}
