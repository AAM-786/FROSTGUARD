import { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, MapPin, RefreshCw, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { AirTrustGauge } from "../components/AirTrustGauge";
import { DataModeBadge } from "../components/DataModeBadge";
import { useToast } from "../components/ToastContext";
import { apiRequest } from "../lib/api";
import { formatAgeLabel, getAqiMeta } from "../lib/format";
import type {
  CuratedLocation,
  IngestSummary,
  LocationAssessment,
  Observation,
  PollutantId,
  SavedLocation,
} from "../types";

const POLLUTANT_LIST: Array<{ id: PollutantId; label: string; unit: string }> = [
  { id: "PM2.5", label: "PM2.5", unit: "µg/m³" },
  { id: "PM10", label: "PM10", unit: "µg/m³" },
  { id: "NO2", label: "NO₂", unit: "µg/m³" },
  { id: "SO2", label: "SO₂", unit: "µg/m³" },
  { id: "CO", label: "CO", unit: "mg/m³" },
  { id: "OZONE", label: "Ozone (O₃)", unit: "µg/m³" },
  { id: "NH3", label: "NH₃", unit: "µg/m³" },
];

export function DashboardPage() {
  const { isAuthenticated } = useAuth();
  const { pushToast } = useToast();

  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [stations, setStations] = useState<Observation[]>([]);
  const [ingest, setIngest] = useState<IngestSummary | null>(null);
  const [selectedLocId, setSelectedLocId] = useState<string>("");
  const [selectedStationId, setSelectedStationId] = useState<string>("");
  const [cityFilter, setCityFilter] = useState<string>("");
  const [assessment, setAssessment] = useState<LocationAssessment | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);

  const loadBootstrap = useCallback(async () => {
    try {
      setError(null);
      const [locRes, stRes] = await Promise.all([
        apiRequest<{ locations: CuratedLocation[]; ingest: IngestSummary }>(
          "/api/v1/locations"
        ),
        apiRequest<{ stations: Observation[]; ingest: IngestSummary }>(
          "/api/v1/stations"
        ),
      ]);
      setLocations(locRes.locations);
      setStations(stRes.stations);
      setIngest(stRes.ingest);
      if (locRes.locations.length > 0 && !selectedLocId) {
        setSelectedLocId(locRes.locations[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load live locations.");
      setLoading(false);
    }
  }, [selectedLocId]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!isAuthenticated) {
      setSavedLocations([]);
      return;
    }
    apiRequest<{ locations: SavedLocation[] }>("/api/v1/me/locations")
      .then((res) => setSavedLocations(res.locations))
      .catch(() => {});
  }, [isAuthenticated]);

  const loadAssessment = useCallback(async (locId: string, stId?: string) => {
    if (!locId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ locationId: locId });
      if (stId) qs.set("stationId", stId);
      const res = await apiRequest<{
        assessment: LocationAssessment;
        ingest: IngestSummary;
      }>(`/api/v1/assess?${qs.toString()}`);
      setAssessment(res.assessment);
      setIngest(res.ingest);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch live reading.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLocId) {
      loadAssessment(selectedLocId, selectedStationId || undefined);
    }
  }, [selectedLocId, selectedStationId, loadAssessment]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await apiRequest("/api/v1/refresh", { method: "POST" });
      await loadBootstrap();
      if (selectedLocId) {
        await loadAssessment(selectedLocId, selectedStationId || undefined);
      }
      pushToast("Live air-quality cache refreshed from upstream APIs.", "success");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Refresh failed.",
        "error"
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveLocation = async () => {
    if (!assessment) return;
    if (!isAuthenticated) {
      pushToast("Sign in to save favourite grounds to your profile.", "info");
      return;
    }
    try {
      const res = await apiRequest<{ location: SavedLocation }>("/api/v1/me/locations", {
        method: "PUT",
        body: JSON.stringify({
          locationId: assessment.locationId,
          name: assessment.name,
          city: assessment.city,
          lat: assessment.lat,
          lng: assessment.lng,
          activity: "cricket",
        }),
      });
      setSavedLocations((prev) => {
        const idx = prev.findIndex((l) => l.locationId === res.location.locationId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = res.location;
          return next;
        }
        return [res.location, ...prev];
      });
      pushToast(`Saved ${assessment.name}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save location.", "error");
    }
  };

  const handleRemoveSavedLocation = async (id: string, name: string) => {
    try {
      await apiRequest(`/api/v1/me/locations?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setSavedLocations((prev) => prev.filter((l) => l.id !== id));
      pushToast(`Removed ${name} from saved grounds.`, "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not remove ground.", "error");
    }
  };

  const filteredLocations = useMemo(() => {
    const q = cityFilter.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(
      (l) =>
        l.city.toLowerCase().includes(q) ||
        l.state.toLowerCase().includes(q) ||
        l.name.toLowerCase().includes(q)
    );
  }, [locations, cityFilter]);

  const aqiMeta = getAqiMeta(assessment?.observation.category ?? null);
  const isSaved = assessment
    ? savedLocations.some((l) => l.locationId === assessment.locationId)
    : false;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
              Live AQI & AirTrust
            </h1>
            {assessment && (
              <DataModeBadge
                ageHours={assessment.observation.ageHours}
                source={assessment.station.source}
              />
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Select a cricket ground or monitoring station to inspect real-time pollutant averages and data reliability.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSaveLocation}
            disabled={!assessment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#101B35] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            {isSaved ? (
              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
            {isSaved ? "Saved" : "Save ground"}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing..." : "Refresh live"}
          </button>
        </div>
      </div>

      {/* Active provider status */}
      {ingest && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950">
          {ingest.lastError
            ? ingest.lastError
            : ingest.activeProvider === "waqi_live"
            ? "Active provider: WAQI / AQICN real-time physical ground stations (with Open-Meteo CAMS fallback)."
            : ingest.activeProvider === "cpcb_personal"
            ? `Active provider: CPCB / data.gov.in nationwide feed (${ingest.stations} stations).`
            : "Active provider: Open-Meteo Air Quality API (zero-key live CAMS feed across all curated Indian grounds). Optionally add WAQI_API_TOKEN or a valid DATA_GOV_IN_API_KEY in server secrets to upgrade to physical ground monitors."}
        </div>
      )}

      {/* Saved grounds quick-switch strip */}
      {isAuthenticated && savedLocations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-xs font-semibold text-[#101B35] shrink-0">
            Saved grounds
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {savedLocations.map((saved) => {
              const active = saved.locationId === selectedLocId;
              return (
                <div
                  key={saved.id}
                  className={`inline-flex items-center rounded-md border text-xs transition-colors ${
                    active
                      ? "border-[#101B35] bg-[#101B35] text-white"
                      : "border-slate-200 bg-[#F8FAFC] text-[#101B35] hover:bg-slate-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLocId(saved.locationId);
                      setSelectedStationId("");
                    }}
                    className="px-2.5 py-1 font-medium whitespace-nowrap"
                  >
                    {saved.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSavedLocation(saved.id, saved.name)}
                    aria-label={`Remove saved ground ${saved.name}`}
                    className={`pr-2 pl-0.5 py-1 ${
                      active
                        ? "text-slate-300 hover:text-white"
                        : "text-slate-400 hover:text-red-700"
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Location selector bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="city-search"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Filter by city or ground
          </label>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="city-search"
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="e.g. Guntur, Delhi, Mumbai"
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-9 pr-3 py-2 text-sm text-[#101B35] focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="ground-select"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Curated ground / area
          </label>
          <select
            id="ground-select"
            value={selectedLocId}
            onChange={(e) => {
              setSelectedLocId(e.target.value);
              setSelectedStationId("");
            }}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#101B35] focus:bg-white"
          >
            {filteredLocations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name} ({loc.city})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="station-override"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Override monitoring station (optional)
          </label>
          <select
            id="station-override"
            value={selectedStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#101B35] focus:bg-white"
          >
            <option value="">Nearest available automatically</option>
            {stations.map((st) => (
              <option key={st.stationId} value={st.stationId}>
                {st.stationName} ({st.city})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-5 h-72 bg-slate-200 rounded-xl" />
          <div className="lg:col-span-7 h-72 bg-slate-200 rounded-xl" />
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div className="bg-white border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-red-900">
              Unable to load live observation
            </h2>
            <p className="mt-1 text-sm text-red-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => loadAssessment(selectedLocId, selectedStationId || undefined)}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#101B35] text-white hover:bg-slate-800 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Populated view */}
      {!loading && !error && assessment && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Primary AQI Reading Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{assessment.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{assessment.city}</span>
                </div>

                <div className="mt-4 flex items-baseline gap-4">
                  <span
                    className="font-mono text-6xl font-bold tabular-nums leading-none"
                    style={{ color: aqiMeta.color }}
                  >
                    {assessment.observation.aqi ?? "—"}
                  </span>
                  <div>
                    <p className={`text-base font-bold ${aqiMeta.textClass}`}>
                      {assessment.observation.category ?? "Unavailable"}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {assessment.observation.aqiBasis === "official"
                        ? "Official station AQI"
                        : "Estimated AQI from reported pollutant averages (CPCB breakpoints)"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                <p>
                  <span className="font-medium text-[#101B35]">Reference:</span>{" "}
                  {assessment.station.name}
                  {assessment.station.distanceKm !== null
                    ? ` (${assessment.station.distanceKm.toFixed(1)} km away)`
                    : ""}
                </p>
                <p>
                  <span className="font-medium text-[#101B35]">Timestamp:</span>{" "}
                  <span className="font-mono tabular-nums">
                    {formatAgeLabel(
                      assessment.observation.ageHours,
                      assessment.observation.reportedAt
                    )}
                  </span>
                </p>
                <p>
                  <span className="font-medium text-[#101B35]">Source:</span>{" "}
                  {assessment.station.sourceLabel}
                </p>
                {assessment.observation.dominantPollutant && (
                  <p>
                    <span className="font-medium text-[#101B35]">Dominant pollutant:</span>{" "}
                    <span className="font-mono">{assessment.observation.dominantPollutant}</span>
                  </p>
                )}
              </div>
            </div>

            {/* AirTrust Reliability Gauge */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <AirTrustGauge airTrust={assessment.airTrust} defaultExpanded />
            </div>
          </div>

          {/* Pollutant Grid */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
              <h2 className="text-lg font-semibold text-[#101B35]">
                Reported pollutant averages
              </h2>
              <p className="text-xs text-slate-500">
                CPCB averaging periods (24-hr for PM/NO₂/SO₂/NH₃, 8-hr for CO/O₃) may not match hourly source snapshots.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
              {POLLUTANT_LIST.map((p) => {
                const val = assessment.observation.pollutants[p.id];
                const isAvailable = typeof val === "number" && Number.isFinite(val);
                return (
                  <div
                    key={p.id}
                    className="border border-slate-100 rounded-lg p-3.5 bg-[#F8FAFC]"
                  >
                    <p className="text-xs font-medium text-slate-500">{p.label}</p>
                    {isAvailable ? (
                      <>
                        <p className="mt-1.5 font-mono text-2xl font-bold text-[#101B35] tabular-nums">
                          {val}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {assessment.station.source === "cpcb_api"
                            ? "CPCB sub-index"
                            : p.unit}
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-xs text-slate-400">Not available</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quick next actions */}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link
              to="/compare"
              className="font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4"
            >
              Compare this ground with others
            </Link>
            <Link
              to="/planner"
              className="font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4"
            >
              Run FrostEngine activity guidance
            </Link>
            <Link
              to={`/history?locationId=${encodeURIComponent(assessment.locationId)}`}
              className="font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4"
            >
              View 24-hour trend
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
