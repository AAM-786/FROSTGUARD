import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatAgeLabel, getAirTrustBandMeta, getAqiMeta } from "../lib/format";
import type { CuratedLocation, LocationAssessment } from "../types";

export function ComparePage() {
  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [items, setItems] = useState<LocationAssessment[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ locations: CuratedLocation[] }>("/api/v1/locations")
      .then((res) => {
        setLocations(res.locations);
        setSelectedIds(res.locations.slice(0, 3).map((l) => l.id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load locations."));
  }, []);

  useEffect(() => {
    if (selectedIds.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    apiRequest<{ items: LocationAssessment[] }>(
      `/api/v1/compare?locationIds=${encodeURIComponent(selectedIds.join(","))}`
    )
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : "Comparison failed."))
      .finally(() => setLoading(false));
  }, [selectedIds]);

  const toggleLocation = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
          Compare Locations
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Select two to four grounds to compare current AQI alongside station distance, observation age, and AirTrust confidence.
        </p>
      </div>

      {/* Interactive selection controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <p className="text-xs font-medium text-slate-600 mb-3">
          Select up to 4 grounds ({selectedIds.length}/4 selected)
        </p>
        <div className="flex flex-wrap gap-2">
          {locations.map((loc) => {
            const active = selectedIds.includes(loc.id);
            const disabled = !active && selectedIds.length >= 4;
            return (
              <button
                key={loc.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleLocation(loc.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? "bg-[#101B35] border-[#101B35] text-white"
                    : "bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                }`}
              >
                {loc.name}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && (
        <div className="h-56 bg-slate-200 rounded-xl animate-pulse" />
      )}

      {/* Desktop comparison table */}
      {!loading && items.length > 0 && (
        <>
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Reference Station</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3">Observation Age</th>
                  <th className="px-4 py-3 text-right">Est. AQI</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">AirTrust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const aqiMeta = getAqiMeta(item.observation.category);
                  const trustMeta = getAirTrustBandMeta(item.airTrust.band);
                  const isWeak =
                    item.airTrust.score === null || item.airTrust.score < 40;
                  return (
                    <tr
                      key={item.locationId}
                      className={isWeak ? "bg-amber-50/50" : "hover:bg-slate-50"}
                    >
                      <td className="px-4 py-3.5 font-medium text-[#101B35]">
                        {item.name}
                        <div className="text-xs font-normal text-slate-500">
                          {item.city}, {item.state}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        <div>{item.station.name}</div>
                        <div className="text-xs text-slate-500">
                          {item.station.source === "cpcb_api"
                            ? "CPCB station"
                            : "Open-Meteo CAMS grid"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700">
                        {item.station.distanceKm !== null
                          ? `${item.station.distanceKm.toFixed(1)} km`
                          : "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-600">
                        {formatAgeLabel(item.observation.ageHours)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right font-mono text-lg font-bold tabular-nums"
                        style={{ color: aqiMeta.color }}
                      >
                        {item.observation.aqi ?? "—"}
                      </td>
                      <td className={`px-4 py-3.5 font-medium ${aqiMeta.textClass}`}>
                        {item.observation.category ?? "Unavailable"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="font-mono font-bold tabular-nums text-[#101B35]">
                          {item.airTrust.score !== null
                            ? `${item.airTrust.score}/100`
                            : "INSUFFICIENT"}
                        </div>
                        <div className={`text-xs ${trustMeta.textClass}`}>
                          {item.airTrust.band.replace("_", " ")}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="md:hidden space-y-4">
            {items.map((item) => {
              const aqiMeta = getAqiMeta(item.observation.category);
              const trustMeta = getAirTrustBandMeta(item.airTrust.band);
              return (
                <div
                  key={item.locationId}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-[#101B35]">{item.name}</h2>
                      <p className="text-xs text-slate-500">{item.station.name}</p>
                    </div>
                    <span
                      className="font-mono text-2xl font-bold tabular-nums"
                      style={{ color: aqiMeta.color }}
                    >
                      {item.observation.aqi ?? "—"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                    <div>
                      Category:{" "}
                      <span className={`font-semibold ${aqiMeta.textClass}`}>
                        {item.observation.category ?? "Unavailable"}
                      </span>
                    </div>
                    <div>
                      AirTrust:{" "}
                      <span className={`font-mono font-semibold ${trustMeta.textClass}`}>
                        {item.airTrust.score !== null
                          ? `${item.airTrust.score}/100`
                          : "INSUFFICIENT"}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums">
                      Distance:{" "}
                      {item.station.distanceKm !== null
                        ? `${item.station.distanceKm.toFixed(1)} km`
                        : "—"}
                    </div>
                    <div className="font-mono tabular-nums">
                      {formatAgeLabel(item.observation.ageHours)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-500">
            Estimated AQI from reported pollutant averages (CPCB breakpoints). AirTrust measures data reliability, not health safety.{" "}
            <Link
              to="/planner"
              className="text-sky-700 font-medium underline underline-offset-4"
            >
              Get FrostEngine recommendation
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
