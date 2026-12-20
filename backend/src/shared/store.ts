import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { ActivityType, AlertEvent, AlertRule, Observation } from "../core/types.js";
import { hashPassword, verifyPassword } from "./auth.js";

export interface UserRecord {
  sub: string;
  email: string;
  displayName: string;
  passwordHash: string;
  verified: boolean;
  createdAt: string;
}

export interface SavedLocation {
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

interface PersistedSnapshot {
  version: 1;
  users: UserRecord[];
  savedLocations: Record<string, SavedLocation[]>;
  alerts: Record<string, AlertRule[]>;
  alertEvents: Record<string, AlertEvent[]>;
  observations: Observation[];
}

const DB_PATH = path.resolve(process.cwd(), "data/runtime-db.json");

/**
 * Atomic file-backed persistence mirroring FrostguardTable (DynamoDB single-table)
 * access patterns for local preview/hackathon execution.
 * Passwords are stored strictly as salted scrypt hashes; zero plaintext credentials.
 * In AWS deployment, backend/src/shared/db.ts writes directly to DynamoDB FrostguardTable.
 */
class AppStore {
  private usersByEmail = new Map<string, UserRecord>();
  private usersBySub = new Map<string, UserRecord>();
  private savedLocations = new Map<string, SavedLocation[]>();
  private alerts = new Map<string, AlertRule[]>();
  private alertEvents = new Map<string, AlertEvent[]>();
  private observationLog: Observation[] = [];

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(DB_PATH)) return;
      const raw = fs.readFileSync(DB_PATH, "utf8");
      const snap = JSON.parse(raw) as Partial<PersistedSnapshot>;
      if (Array.isArray(snap.users)) {
        for (const u of snap.users) {
          this.usersByEmail.set(u.email, u);
          this.usersBySub.set(u.sub, u);
        }
      }
      if (snap.savedLocations && typeof snap.savedLocations === "object") {
        for (const [k, v] of Object.entries(snap.savedLocations)) {
          this.savedLocations.set(k, v);
        }
      }
      if (snap.alerts && typeof snap.alerts === "object") {
        for (const [k, v] of Object.entries(snap.alerts)) {
          this.alerts.set(k, v);
        }
      }
      if (snap.alertEvents && typeof snap.alertEvents === "object") {
        for (const [k, v] of Object.entries(snap.alertEvents)) {
          this.alertEvents.set(k, v);
        }
      }
      if (Array.isArray(snap.observations)) {
        this.observationLog = snap.observations.slice(-500);
      }
    } catch {
      // Start cleanly if runtime database file is unreadable or corrupt.
    }
  }

  private persist(): void {
    try {
      const dir = path.dirname(DB_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const snap: PersistedSnapshot = {
        version: 1,
        users: Array.from(this.usersBySub.values()),
        savedLocations: Object.fromEntries(this.savedLocations.entries()),
        alerts: Object.fromEntries(this.alerts.entries()),
        alertEvents: Object.fromEntries(this.alertEvents.entries()),
        observations: this.observationLog.slice(-500),
      };
      const tmp = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snap, null, 2), "utf8");
      fs.renameSync(tmp, DB_PATH);
    } catch (err) {
      console.warn(
        "Could not persist runtime store:",
        err instanceof Error ? err.message : err
      );
    }
  }

  public recordObservation(obs: Observation): void {
    this.recordObservations([obs]);
  }

  public recordObservations(items: Observation[]): void {
    let changed = false;
    for (const obs of items) {
      const exists = this.observationLog.some(
        (o) =>
          o.stationId === obs.stationId &&
          o.sourceTimestamp === obs.sourceTimestamp
      );
      if (exists) continue;
      this.observationLog.push(obs);
      changed = true;
    }
    if (!changed) return;
    if (this.observationLog.length > 500) {
      this.observationLog = this.observationLog.slice(-500);
    }
    this.persist();
  }

  public getStats(): {
    users: number;
    savedLocations: number;
    alertRules: number;
    alertEvents: number;
    persistedObservations: number;
  } {
    let savedLocations = 0;
    for (const l of this.savedLocations.values()) savedLocations += l.length;
    let alertRules = 0;
    for (const a of this.alerts.values()) alertRules += a.length;
    let alertEvents = 0;
    for (const e of this.alertEvents.values()) alertEvents += e.length;
    return {
      users: this.usersBySub.size,
      savedLocations,
      alertRules,
      alertEvents,
      persistedObservations: this.observationLog.length,
    };
  }

  public registerUser(email: string, password: string, displayName: string): UserRecord {
    const normalized = email.trim().toLowerCase();
    if (this.usersByEmail.has(normalized)) {
      throw new Error("EMAIL_EXISTS");
    }
    const sub = crypto.randomUUID();
    const record: UserRecord = {
      sub,
      email: normalized,
      displayName: displayName.trim(),
      passwordHash: hashPassword(password),
      verified: true,
      createdAt: new Date().toISOString(),
    };
    this.usersByEmail.set(normalized, record);
    this.usersBySub.set(sub, record);
    this.persist();
    return record;
  }

  public authenticateUser(email: string, password: string): UserRecord | null {
    const normalized = email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalized);
    if (!user) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    return user;
  }

  public getUserBySub(sub: string): UserRecord | null {
    return this.usersBySub.get(sub) ?? null;
  }

  public getLocations(sub: string): SavedLocation[] {
    return this.savedLocations.get(sub) ?? [];
  }

  public upsertLocation(
    sub: string,
    loc: Omit<SavedLocation, "id" | "userId" | "createdAt">
  ): SavedLocation {
    const list = this.savedLocations.get(sub) ?? [];
    const existing = list.find((l) => l.locationId === loc.locationId);
    if (existing) {
      existing.activity = loc.activity;
      existing.name = loc.name;
      this.persist();
      return existing;
    }
    const created: SavedLocation = {
      id: crypto.randomUUID(),
      userId: sub,
      locationId: loc.locationId,
      name: loc.name,
      city: loc.city,
      lat: loc.lat,
      lng: loc.lng,
      activity: loc.activity,
      createdAt: new Date().toISOString(),
    };
    list.push(created);
    this.savedLocations.set(sub, list);
    this.persist();
    return created;
  }

  public deleteLocation(sub: string, id: string): boolean {
    const list = this.savedLocations.get(sub) ?? [];
    const next = list.filter((l) => l.id !== id && l.locationId !== id);
    if (next.length === list.length) return false;
    this.savedLocations.set(sub, next);
    this.persist();
    return true;
  }

  public getAlerts(sub: string): AlertRule[] {
    return this.alerts.get(sub) ?? [];
  }

  public getAllActiveAlerts(): AlertRule[] {
    const out: AlertRule[] = [];
    for (const rules of this.alerts.values()) {
      for (const r of rules) {
        if (r.active) out.push(r);
      }
    }
    return out;
  }

  public createAlert(
    sub: string,
    input: {
      locationId: string;
      locationName: string;
      stationId: string;
      thresholdAqi: number;
      staleHours: number;
      cooldownMin: number;
      email: string;
    }
  ): AlertRule {
    const list = this.alerts.get(sub) ?? [];
    const rule: AlertRule = {
      id: crypto.randomUUID(),
      userId: sub,
      locationId: input.locationId,
      locationName: input.locationName,
      stationId: input.stationId,
      thresholdAqi: input.thresholdAqi,
      staleHours: input.staleHours,
      cooldownMin: input.cooldownMin,
      email: input.email.trim(),
      subscriptionStatus: input.email.trim() ? "Pending confirmation" : "In-app only",
      lastSentAt: null,
      active: true,
      createdAt: new Date().toISOString(),
    };
    list.unshift(rule);
    this.alerts.set(sub, list);
    this.persist();
    return rule;
  }

  public updateAlert(
    sub: string,
    alertId: string,
    patch: Partial<Pick<AlertRule, "active" | "thresholdAqi" | "staleHours" | "lastSentAt">>
  ): AlertRule | null {
    const list = this.alerts.get(sub) ?? [];
    const found = list.find((a) => a.id === alertId);
    if (!found) return null;
    if (typeof patch.active === "boolean") found.active = patch.active;
    if (typeof patch.thresholdAqi === "number") found.thresholdAqi = patch.thresholdAqi;
    if (typeof patch.staleHours === "number") found.staleHours = patch.staleHours;
    if (patch.lastSentAt !== undefined) found.lastSentAt = patch.lastSentAt;
    this.persist();
    return found;
  }

  public deleteAlert(sub: string, alertId: string): boolean {
    const list = this.alerts.get(sub) ?? [];
    const next = list.filter((a) => a.id !== alertId);
    if (next.length === list.length) return false;
    this.alerts.set(sub, next);
    this.alertEvents.delete(alertId);
    this.persist();
    return true;
  }

  public addAlertEvent(event: Omit<AlertEvent, "id" | "createdAt">): AlertEvent {
    const created: AlertEvent = {
      ...event,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    const list = this.alertEvents.get(event.alertId) ?? [];
    list.unshift(created);
    if (list.length > 30) list.pop();
    this.alertEvents.set(event.alertId, list);
    this.persist();
    return created;
  }

  public getLastEventForAlert(alertId: string): AlertEvent | null {
    return this.alertEvents.get(alertId)?.[0] ?? null;
  }

  public getEventsForUser(sub: string): AlertEvent[] {
    const userAlerts = this.getAlerts(sub);
    const out: AlertEvent[] = [];
    for (const a of userAlerts) {
      const evts = this.alertEvents.get(a.id) ?? [];
      out.push(...evts);
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export const appStore = new AppStore();
