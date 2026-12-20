import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formatIstTimestamp, getAirTrustBandMeta, getAqiMeta } from "../lib/format";
import type {
  ActivityType,
  CuratedLocation,
  FrostEngineResult,
  HistoryPoint,
} from "../types";

const ACTIVITIES: Array<{ id: ActivityType; label: string; intensity: string }> = [
  { id: "cricket", label: "Cricket", intensity: "Intensive" },
  { id: "running", label: "Running", intensity: "Intensive" },
  { id: "cycling", label: "Cycling", intensity: "Intensive" },
  { id: "walking", label: "Walking", intensity: "Moderate" },
];

export function PlannerPage() {
  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activity, setActivity] = useState<ActivityType>("cricket");
  const [result, setResult] = useState<FrostEngineResult | null>(null);
  const [windowData, setWindowData] = useState<{
    stationName: string;
    sourceLabel: string;
    cleanest: HistoryPoint;
    worst: HistoryPoint;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ locations: CuratedLocation[] }>("/api/v1/locations")
      .then((res) => {
        setLocations(res.locations);
        setSelectedIds(res.locations.slice(0, 4).map((l) => l.id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load locations."));
  }, []);

  useEffect(() => {
    if (selectedIds.length === 0) return;
    setLoading(true);
    setError(null);
    apiRequest<{ recommendation: FrostEngineResult }>(
      `/api/v1/recommend?locationIds=${encodeURIComponent(
        selectedIds.join(",")
      )}&activity=${encodeURIComponent(activity)}`
    )
      .then((res) => setResult(res.recommendation))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to run FrostEngine.")
      )
      .finally(() => setLoading(false));
  }, [selectedIds, activity]);

  useEffect(() => {
    const targetId = result?.chosen?.locationId ?? selectedIds[0];
    if (!targetId) {
      setWindowData(null);
      return;
    }
    apiRequest<{
      stationName: string;
      sourceLabel: string;
      points: HistoryPoint[];
    }>(`/api/v1/history?locationId=${encodeURIComponent(targetId)}`)
      .then((res) => {
        const valid = res.points.filter((p) => typeof p.aqi === "number");
        if (valid.length === 0) {
          setWindowData(null);
          return;
        }
        const sorted = [...valid].sort((a, b) => (a.aqi ?? 0) - (b.aqi ?? 0));
        setWindowData({
          stationName: res.stationName,
          sourceLabel: res.sourceLabel,
          cleanest: sorted[0],
          worst: sorted[sorted.length - 1],
        });
      })
      .catch(() => setWindowData(null));
  }, [result?.chosen?.locationId, selectedIds]);

  const toggleLoc = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : prev.length < 6
        ? [...prev, id]
        : prev
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
          FrostEngine Activity Planner
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Deterministic, rule-based comparison across candidate grounds. Low-trust or insufficient observations are automatically demoted.
        </p>
      </div>

      {/* Activity & Ground Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div>
          <p className="text-xs font-medium text-slate-600 mb-2">
            Activity type
          </p>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {ACTIVITIES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setActivity(a.id)}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activity === a.id
                    ? "bg-white text-[#101B35] shadow-sm"
                    : "text-slate-600 hover:text-[#101B35]"
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Cricket, running, and cycling apply one category stricter guidance than walking as an internal comparison adjustment (not a formal medical threshold).
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-600 mb-2">
            Candidate grounds ({selectedIds.length} selected)
          </p>
          <div className="flex flex-wrap gap-2">
            {locations.map((loc) => {
              const active = selectedIds.includes(loc.id);
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => toggleLoc(loc.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#101B35] border-[#101B35] text-white"
                      : "bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {loc.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && <div className="h-60 bg-slate-200 rounded-xl animate-pulse" />}

      {!loading && result && (
        <div className="space-y-6">
          {/* Result Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {result.hasReliableChoice ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <span className="text-[#101B35]">
                      Recommended ground for {result.activity}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                    <span className="text-amber-800">
                      Insufficient reliable evidence
                    </span>
                  </>
                )}
              </div>
              <span className="font-mono text-xs text-slate-600">
                {result.label}
              </span>
            </div>

            {result.hasReliableChoice && result.chosen ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-[#101B35]">
                      {result.chosen.name}
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      {result.chosen.station.name} ·{" "}
                      {formatIstTimestamp(result.observationTime)}
                    </p>
                  </div>
                  <div className="flex items-baseline gap-6 shrink-0">
                    <div>
                      <p className="text-xs text-slate-500">Est. AQI</p>
                      <p
                        className="font-mono text-3xl font-bold tabular-nums"
                        style={{
                          color: getAqiMeta(result.category).color,
                        }}
                      >
                        {result.aqi}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">AirTrust</p>
                      <p className="font-mono text-3xl font-bold tabular-nums text-[#101B35]">
                        {result.airTrust?.score}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-[#F8FAFC] border border-slate-100 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Activity guidance (adjusted category: {result.effectiveCategory})
                  </p>
                  <p className="text-sm text-[#101B35]">{result.guidance}</p>
                </div>
              </>
            ) : (
              <h2 className="text-xl font-bold text-[#101B35]">{result.reason}</h2>
            )}

            <div className="space-y-2 text-sm text-slate-700">
              <p>
                <span className="font-semibold text-[#101B35]">Why:</span>{" "}
                {result.reason}
              </p>
              <p
                className={`text-xs rounded-lg px-3 py-2 border ${
                  result.airTrust?.score !== null &&
                  result.airTrust?.score !== undefined &&
                  result.airTrust.score < 65
                    ? "bg-amber-50 border-amber-200 text-amber-950 font-medium"
                    : "bg-[#F8FAFC] border-slate-100 text-slate-600"
                }`}
              >
                <span className="font-semibold">Uncertainty:</span>{" "}
                {result.uncertainty}
              </p>
            </div>
          </div>

          {/* Observed Clear Air Window (past 24h real observations, no forecast) */}
          {windowData && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-sky-600 shrink-0" />
                  <h3 className="text-base font-semibold text-[#101B35]">
                    Observed Clear Air Window — {windowData.stationName}
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-500">
                  Past 24 hours observed · not a forecast
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="border border-emerald-100 bg-emerald-50/50 rounded-lg p-4">
                  <p className="text-xs font-medium text-emerald-800">
                    Cleanest observed hour
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#101B35] tabular-nums">
                    AQI {windowData.cleanest.aqi}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 font-mono">
                    {formatIstTimestamp(windowData.cleanest.timestamp)}
                  </p>
                </div>
                <div className="border border-slate-100 bg-[#F8FAFC] rounded-lg p-4">
                  <p className="text-xs font-medium text-slate-600">
                    Peak observed hour
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#101B35] tabular-nums">
                    AQI {windowData.worst.aqi}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 font-mono">
                    {formatIstTimestamp(windowData.worst.timestamp)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Source: {windowData.sourceLabel}. Reflects past observed hours only to help compare daily patterns—future air quality can change quickly.
              </p>
            </div>
          )}

          {/* Alternatives */}
          {result.alternatives.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-[#101B35] mb-4">
                Alternative grounds
              </h3>
              <div className="divide-y divide-slate-100">
                {result.alternatives.map((alt) => {
                  const aqiMeta = getAqiMeta(alt.assessment.observation.category);
                  const trustMeta = getAirTrustBandMeta(
                    alt.assessment.airTrust.band
                  );
                  return (
                    <div
                      key={alt.assessment.locationId}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-medium text-[#101B35]">
                          #{alt.rank} {alt.assessment.name}
                          {alt.weak && (
                            <span className="ml-2 text-xs font-semibold text-amber-700">
                              Weak data
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{alt.note}</p>
                      </div>
                      <div className="flex items-center gap-5 text-xs font-mono tabular-nums shrink-0">
                        <span style={{ color: aqiMeta.color }} className="font-bold">
                          AQI {alt.assessment.observation.aqi ?? "—"}
                        </span>
                        <span className={trustMeta.textClass}>
                          AirTrust{" "}
                          {alt.assessment.airTrust.score !== null
                            ? `${alt.assessment.airTrust.score}/100`
                            : "INSUFFICIENT"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
