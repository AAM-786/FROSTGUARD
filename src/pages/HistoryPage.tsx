import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ToastContext";
import { apiRequest } from "../lib/api";
import { formatShortIstTime } from "../lib/format";
import type { CuratedLocation, HistoryPoint } from "../types";

export function HistoryPage() {
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { pushToast } = useToast();

  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [locationId, setLocationId] = useState<string>(
    searchParams.get("locationId") ?? ""
  );
  const [stationName, setStationName] = useState<string>("");
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ locations: CuratedLocation[] }>("/api/v1/locations")
      .then((res) => {
        setLocations(res.locations);
        if (!locationId && res.locations.length > 0) {
          setLocationId(res.locations[0].id);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load locations.")
      );
  }, [locationId]);

  useEffect(() => {
    if (!locationId) return;
    setLoading(true);
    setError(null);
    apiRequest<{
      sourceLabel: string;
      stationName: string;
      points: HistoryPoint[];
    }>(`/api/v1/history?locationId=${encodeURIComponent(locationId)}`)
      .then((res) => {
        setStationName(res.stationName);
        setSourceLabel(res.sourceLabel);
        setPoints(res.points);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load history.")
      )
      .finally(() => setLoading(false));
  }, [locationId]);

  const handleExportCsv = async () => {
    if (!isAuthenticated) {
      pushToast("Sign in to export CSV reports.", "info");
      return;
    }
    setExporting(true);
    try {
      const res = await apiRequest<{
        filename: string;
        csv?: string;
        downloadUrl?: string;
        sourceLabel: string;
      }>("/api/v1/me/report", {
        method: "POST",
        body: JSON.stringify({ locationId }),
      });
      if (res.downloadUrl) {
        const a = document.createElement("a");
        a.href = res.downloadUrl;
        a.download = res.filename;
        a.rel = "noopener noreferrer";
        a.click();
        pushToast(`Downloaded ${res.filename} via S3 pre-signed URL.`, "success");
      } else if (res.csv !== undefined) {
        const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename;
        a.click();
        URL.revokeObjectURL(url);
        pushToast(`Downloaded ${res.filename}.`, "success");
      } else {
        throw new Error("Report response contained neither CSV data nor download URL.");
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Export failed.",
        "error"
      );
    } finally {
      setExporting(false);
    }
  };

  const chartData = points.map((pt) => ({
    ...pt,
    timeLabel: formatShortIstTime(pt.timestamp),
  }));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
            Historical Observations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Observed past-24-hour trends in Asia/Kolkata time. Historical archive only, not a forecast.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting || points.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#101B35] text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? "Exporting..." : "Export CSV"}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="w-full sm:max-w-sm">
          <label
            htmlFor="history-location"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Select ground
          </label>
          <select
            id="history-location"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#101B35]"
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.city})
              </option>
            ))}
          </select>
        </div>
        {sourceLabel && (
          <div className="text-xs text-slate-600">
            <p className="font-medium text-[#101B35]">{stationName}</p>
            <p>Source: {sourceLabel}</p>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && <div className="h-72 bg-slate-200 rounded-xl animate-pulse" />}

      {!loading && chartData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#101B35] mb-4">
              Estimated AQI (CPCB breakpoints)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="aqi"
                    name="Est. AQI"
                    stroke="#EA580C"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#101B35] mb-4">
              PM2.5 & PM10 (µg/m³)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="pm25"
                    name="PM2.5"
                    stroke="#DC2626"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pm10"
                    name="PM10"
                    stroke="#101B35"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 lg:col-span-2">
            <h2 className="text-sm font-semibold text-[#101B35] mb-1">
              AirTrust score over time (relative to current time)
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Older timestamps naturally score lower on freshness (40% weight), illustrating how stale readings lose data reliability.
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="airTrustScore"
                    name="AirTrust"
                    stroke="#0284C7"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
