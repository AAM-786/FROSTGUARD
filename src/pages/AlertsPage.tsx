import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ToastContext";
import { apiRequest } from "../lib/api";
import { formatIstTimestamp } from "../lib/format";
import type { AlertEvent, AlertRule, CuratedLocation } from "../types";

export function AlertsPage() {
  const { isAuthenticated, user } = useAuth();
  const { pushToast } = useToast();

  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const [locationId, setLocationId] = useState("");
  const [thresholdAqi, setThresholdAqi] = useState(200);
  const [staleHours, setStaleHours] = useState(6);
  const [email, setEmail] = useState(user?.email ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    apiRequest<{ locations: CuratedLocation[] }>("/api/v1/locations")
      .then((res) => {
        setLocations(res.locations);
        if (res.locations.length > 0) setLocationId(res.locations[0].id);
      })
      .catch(() => {});
  }, []);

  const loadAlerts = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ alerts: AlertRule[]; events: AlertEvent[] }>(
        "/api/v1/me/alerts"
      );
      setAlerts(res.alerts);
      setEvents(res.events);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not load alerts.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, pushToast]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!locationId) return;
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/me/alerts", {
        method: "POST",
        body: JSON.stringify({
          locationId,
          thresholdAqi,
          staleHours,
          cooldownMin: 60,
          email,
        }),
      });
      pushToast("Alert rule created and evaluated against current observation.", "success");
      await loadAlerts();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not create alert.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (rule: AlertRule) => {
    try {
      const res = await apiRequest<{ alert: AlertRule }>("/api/v1/me/alerts", {
        method: "PATCH",
        body: JSON.stringify({ id: rule.id, active: !rule.active }),
      });
      setAlerts((prev) => prev.map((a) => (a.id === rule.id ? res.alert : a)));
      pushToast(
        res.alert.active ? "Alert rule resumed." : "Alert rule paused.",
        "info"
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update alert status.",
        "error"
      );
    }
  };

  const handleEvaluateNow = async () => {
    setEvaluating(true);
    try {
      const res = await apiRequest<{
        evaluated: number;
        triggered: number;
        alerts: AlertRule[];
        events: AlertEvent[];
      }>("/api/v1/me/alerts/evaluate", { method: "POST" });
      setAlerts(res.alerts);
      setEvents(res.events);
      pushToast(
        `Evaluated ${res.evaluated} active rule${res.evaluated === 1 ? "" : "s"} — ${res.triggered} triggered.`,
        res.triggered > 0 ? "success" : "info"
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not evaluate alert rules.",
        "error"
      );
    } finally {
      setEvaluating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/v1/me/alerts?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      setEvents((prev) => prev.filter((e) => e.alertId !== id));
      pushToast("Alert rule deleted.", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Delete failed.",
        "error"
      );
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
          FrostAlert Threshold Rules
        </h1>
        <p className="text-sm text-slate-600">
          Sign in to configure AQI and stale-observation alerts for your saved grounds.
        </p>
        <div className="pt-2">
          <Link
            to="/login"
            className="inline-flex px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800"
          >
            Sign in to manage alerts
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
          FrostAlert Rules
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Receive in-app event logs when AQI exceeds your threshold or observations turn stale. Email delivery requires confirming an Amazon SNS subscription after AWS deployment.
        </p>
      </div>

      {/* Create alert form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-5 gap-4 items-end"
      >
        <div className="md:col-span-2">
          <label
            htmlFor="alert-loc"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Ground / Location
          </label>
          <select
            id="alert-loc"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.city})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="alert-aqi"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            AQI threshold
          </label>
          <input
            id="alert-aqi"
            type="number"
            min={50}
            max={500}
            value={thresholdAqi}
            onChange={(e) => setThresholdAqi(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-mono tabular-nums"
          />
        </div>

        <div>
          <label
            htmlFor="alert-stale"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Stale limit (hrs)
          </label>
          <input
            id="alert-stale"
            type="number"
            min={1}
            max={48}
            value={staleHours}
            onChange={(e) => setStaleHours(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-mono tabular-nums"
          />
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="alert-email"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Alert email (SNS subscription — stays Pending confirmation until confirmed in AWS)
          </label>
          <input
            id="alert-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Create rule"}
        </button>
      </form>

      {/* Active Rules */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#101B35]">
            Configured rules
          </h2>
          {alerts.length > 0 && (
            <button
              type="button"
              onClick={handleEvaluateNow}
              disabled={evaluating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#101B35] hover:bg-slate-100 disabled:opacity-50 self-start sm:self-auto"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${evaluating ? "animate-spin" : ""}`}
              />
              {evaluating ? "Evaluating..." : "Evaluate rules now"}
            </button>
          )}
        </div>
        {loading && <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />}
        {!loading && alerts.length === 0 && (
          <p className="text-sm text-slate-500">
            No alert rules configured yet. Create one above to monitor a ground.
          </p>
        )}
        <div className="divide-y divide-slate-100">
          {alerts.map((rule) => (
            <div
              key={rule.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <p className="font-medium text-[#101B35]">
                  {rule.locationName}
                  {!rule.active && (
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      (Paused)
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  AQI ≥ {rule.thresholdAqi} · Stale ≥ {rule.staleHours}h · Cooldown{" "}
                  {rule.cooldownMin}m
                </p>
                <p className="text-xs text-slate-500">
                  Delivery: {rule.subscriptionStatus}
                  {rule.email ? ` (${rule.email})` : ""}
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleActive(rule)}
                  aria-label={
                    rule.active
                      ? `Pause alert for ${rule.locationName}`
                      : `Resume alert for ${rule.locationName}`
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#101B35] hover:text-sky-700"
                >
                  {rule.active ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(rule.id)}
                  aria-label={`Delete alert for ${rule.locationName}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Events */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#101B35]">
          Recent evaluation events
        </h2>
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">
            No events triggered yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {events.map((evt) => (
              <div key={evt.id} className="py-3 text-sm space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="font-semibold text-[#101B35]">{evt.type}</span>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">{evt.outcome}</span>
                  <span>·</span>
                  <span className="text-slate-500">
                    {formatIstTimestamp(evt.createdAt)}
                  </span>
                </div>
                <p className="text-slate-700">{evt.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
