import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type {
  ActivityType,
  AlertEvent,
  AlertRule,
  Observation,
} from "../core/types.js";
import { keys, TABLE_NAME, ttlPlusDays } from "./db.js";

export interface DynamoSavedLocation {
  id: string;
  userId: string;
  locationId: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  activity: ActivityType;
  createdAt: string;
}

export interface IngestStatusRecord {
  fetched: number;
  stations: number;
  skipped: number;
  errors: number;
  durationMs: number;
  completedAt: string;
  cpcbMode: "personal_key" | "public_demo_slice";
  activeProvider: "waqi_live" | "cpcb_personal" | "open_meteo_primary";
  hasWaqiToken: boolean;
  hasOpenAqKey: boolean;
  hasDataGovKey: boolean;
  lastError: string | null;
}

let cachedDocClient: DynamoDBDocumentClient | null = null;

function getDocClient(): DynamoDBDocumentClient {
  if (!cachedDocClient) {
    const raw = new DynamoDBClient({});
    cachedDocClient = DynamoDBDocumentClient.from(raw, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return cachedDocClient;
}

export const dynamoRepo = {
  tableName: TABLE_NAME,

  async saveStationObservation(obs: Observation): Promise<void> {
    const ddb = getDocClient();
    const metaKey = keys.stationMeta(obs.stationId);
    const latestKey = keys.stationLatest(obs.stationId);
    const gsi = keys.cityGsi(obs.city, obs.stationId);

    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          ...metaKey,
          ...gsi,
          entityType: "STATION_META",
          stationId: obs.stationId,
          stationName: obs.stationName,
          city: obs.city,
          state: obs.state,
          lat: obs.lat,
          lng: obs.lng,
          source: obs.source,
          sourceLabel: obs.sourceLabel,
          updatedAt: obs.fetchedAt,
        },
      })
    );

    try {
      await ddb.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: {
            ...latestKey,
            GSI1PK: "LATEST_STATIONS",
            GSI1SK: `${obs.city.toUpperCase()}#${obs.stationId}`,
            entityType: "STATION_LATEST",
            ...obs,
          },
          ...(obs.sourceTimestamp
            ? {
                ConditionExpression:
                  "attribute_not_exists(sourceTimestamp) OR sourceTimestamp <= :incomingTs",
                ExpressionAttributeValues: {
                  ":incomingTs": obs.sourceTimestamp,
                },
              }
            : {}),
        })
      );
    } catch (err) {
      const name =
        err && typeof err === "object" && "name" in err
          ? String((err as { name?: unknown }).name)
          : "";
      if (name !== "ConditionalCheckFailedException") throw err;
    }

    if (obs.sourceTimestamp) {
      const obsKey = keys.stationObs(obs.stationId, obs.sourceTimestamp);
      try {
        await ddb.send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item: {
              ...obsKey,
              entityType: "STATION_OBS",
              ...obs,
              ttl: ttlPlusDays(30),
            },
            ConditionExpression:
              "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          })
        );
      } catch (err) {
        const name =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (name !== "ConditionalCheckFailedException") throw err;
      }
    }
  },

  async saveIngestStatus(status: IngestStatusRecord): Promise<void> {
    const ddb = getDocClient();
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          PK: "INGEST",
          SK: "STATUS",
          entityType: "INGEST_STATUS",
          ...status,
        },
      })
    );
  },

  async getIngestStatus(): Promise<IngestStatusRecord | null> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: "INGEST", SK: "STATUS" },
      })
    );
    if (!res.Item) return null;
    const {
      PK: _pk,
      SK: _sk,
      entityType: _et,
      ...rest
    } = res.Item as Record<string, unknown>;
    return rest as unknown as IngestStatusRecord;
  },

  async getAllLatestStations(cityFilter?: string): Promise<Observation[]> {
    const ddb = getDocClient();
    const q = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "LATEST_STATIONS" },
      })
    );
    const items = (q.Items ?? []) as Array<Record<string, unknown>>;
    const normalized = items.map((item) => {
      const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, entityType: _e, ...obs } = item;
      return obs as unknown as Observation;
    });
    const filter = (cityFilter ?? "").trim().toLowerCase();
    const filtered = filter
      ? normalized.filter(
          (s) =>
            s.city.toLowerCase().includes(filter) ||
            s.state.toLowerCase().includes(filter) ||
            s.stationName.toLowerCase().includes(filter)
        )
      : normalized;
    return filtered.sort(
      (a, b) =>
        a.city.localeCompare(b.city) || a.stationName.localeCompare(b.stationName)
    );
  },

  async getLatestStation(stationId: string): Promise<Observation | null> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: keys.stationLatest(stationId),
      })
    );
    if (!res.Item) return null;
    const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, entityType: _e, ...obs } =
      res.Item as Record<string, unknown>;
    return obs as unknown as Observation;
  },

  async getStationObservations(stationId: string, limit = 48): Promise<Observation[]> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: {
          ":pk": `STATION#${stationId}`,
          ":prefix": "OBS#",
        },
        ScanIndexForward: false,
        Limit: limit,
      })
    );
    const items = (res.Items ?? []) as Array<Record<string, unknown>>;
    return items
      .map((item) => {
        const { PK: _pk, SK: _sk, entityType: _e, ttl: _t, ...obs } = item;
        return obs as unknown as Observation;
      })
      .reverse();
  },

  async getUserLocations(sub: string): Promise<DynamoSavedLocation[]> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: {
          ":pk": `USER#${sub}`,
          ":prefix": "LOC#",
        },
      })
    );
    return (res.Items ?? []).map((item) => {
      const { PK: _pk, SK: _sk, entityType: _e, ...loc } =
        item as Record<string, unknown>;
      return loc as unknown as DynamoSavedLocation;
    });
  },

  async putUserLocation(loc: DynamoSavedLocation): Promise<DynamoSavedLocation> {
    const ddb = getDocClient();
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          ...keys.userLocation(loc.userId, loc.locationId),
          entityType: "USER_LOCATION",
          ...loc,
        },
      })
    );
    return loc;
  },

  async deleteUserLocation(sub: string, idOrLocationId: string): Promise<boolean> {
    const list = await this.getUserLocations(sub);
    const match = list.find(
      (l) => l.id === idOrLocationId || l.locationId === idOrLocationId
    );
    if (!match) return false;
    const ddb = getDocClient();
    await ddb.send(
      new DeleteCommand({
        TableName: TABLE_NAME,
        Key: keys.userLocation(sub, match.locationId),
      })
    );
    return true;
  },

  async getUserAlerts(sub: string): Promise<AlertRule[]> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: {
          ":pk": `USER#${sub}`,
          ":prefix": "ALERT#",
        },
      })
    );
    return (res.Items ?? [])
      .map((item) => {
        const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, entityType: _e, ...rule } =
          item as Record<string, unknown>;
        return rule as unknown as AlertRule;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getAllActiveAlerts(): Promise<AlertRule[]> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "ACTIVE_ALERTS" },
      })
    );
    return (res.Items ?? []).map((item) => {
      const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, entityType: _e, ...rule } =
        item as Record<string, unknown>;
      return rule as unknown as AlertRule;
    });
  },

  async putAlertRule(rule: AlertRule): Promise<AlertRule> {
    const ddb = getDocClient();
    const item: Record<string, unknown> = {
      ...keys.userAlert(rule.userId, rule.id),
      entityType: "ALERT_RULE",
      ...rule,
    };
    if (rule.active) {
      item.GSI1PK = "ACTIVE_ALERTS";
      item.GSI1SK = `${rule.userId}#${rule.id}`;
    }
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: item,
      })
    );
    return rule;
  },

  async updateAlertRule(
    sub: string,
    alertId: string,
    patch: Partial<
      Pick<AlertRule, "active" | "thresholdAqi" | "staleHours" | "lastSentAt">
    >
  ): Promise<AlertRule | null> {
    const ddb = getDocClient();
    const existingRes = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: keys.userAlert(sub, alertId),
      })
    );
    if (!existingRes.Item) return null;

    const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, entityType: _e, ...raw } =
      existingRes.Item as Record<string, unknown>;
    const current = raw as unknown as AlertRule;
    const updated: AlertRule = {
      ...current,
      ...(typeof patch.active === "boolean" ? { active: patch.active } : {}),
      ...(typeof patch.thresholdAqi === "number"
        ? { thresholdAqi: patch.thresholdAqi }
        : {}),
      ...(typeof patch.staleHours === "number"
        ? { staleHours: patch.staleHours }
        : {}),
      ...(patch.lastSentAt !== undefined ? { lastSentAt: patch.lastSentAt } : {}),
    };
    return this.putAlertRule(updated);
  },

  async updateAlertLastSent(
    sub: string,
    alertId: string,
    lastSentAt: string
  ): Promise<void> {
    const ddb = getDocClient();
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: keys.userAlert(sub, alertId),
        UpdateExpression: "SET lastSentAt = :ts",
        ExpressionAttributeValues: { ":ts": lastSentAt },
      })
    );
  },

  async deleteAlertRule(sub: string, alertId: string): Promise<boolean> {
    const ddb = getDocClient();
    const existing = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: keys.userAlert(sub, alertId),
      })
    );
    if (!existing.Item) return false;
    await ddb.send(
      new DeleteCommand({
        TableName: TABLE_NAME,
        Key: keys.userAlert(sub, alertId),
      })
    );
    return true;
  },

  async putAlertEvent(event: AlertEvent): Promise<AlertEvent> {
    const ddb = getDocClient();
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          ...keys.alertEvent(event.alertId, event.createdAt),
          entityType: "ALERT_EVENT",
          ...event,
          ttl: ttlPlusDays(30),
        },
      })
    );
    return event;
  },

  async getEventsForAlert(alertId: string, limit = 15): Promise<AlertEvent[]> {
    const ddb = getDocClient();
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: {
          ":pk": `ALERT#${alertId}`,
          ":prefix": "EVT#",
        },
        ScanIndexForward: false,
        Limit: limit,
      })
    );
    return (res.Items ?? []).map((item) => {
      const { PK: _pk, SK: _sk, entityType: _e, ttl: _t, ...evt } =
        item as Record<string, unknown>;
      return evt as unknown as AlertEvent;
    });
  },

  async getEventsForUser(sub: string): Promise<AlertEvent[]> {
    const rules = await this.getUserAlerts(sub);
    const lists = await Promise.all(
      rules.map((r) => this.getEventsForAlert(r.id, 10))
    );
    return lists
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  },

  async countEntitiesQuick(): Promise<{
    latestStations: number;
    activeAlerts: number;
  }> {
    const ddb = getDocClient();
    const [stations, alerts] = await Promise.all([
      ddb.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          IndexName: "GSI1",
          KeyConditionExpression: "GSI1PK = :pk",
          ExpressionAttributeValues: { ":pk": "LATEST_STATIONS" },
          Select: "COUNT",
        })
      ),
      ddb.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          IndexName: "GSI1",
          KeyConditionExpression: "GSI1PK = :pk",
          ExpressionAttributeValues: { ":pk": "ACTIVE_ALERTS" },
          Select: "COUNT",
        })
      ),
    ]);
    return {
      latestStations: stations.Count ?? 0,
      activeAlerts: alerts.Count ?? 0,
    };
  },

  async scanCheckHealth(): Promise<boolean> {
    const ddb = getDocClient();
    await ddb.send(new ScanCommand({ TableName: TABLE_NAME, Limit: 1 }));
    return true;
  },
};
