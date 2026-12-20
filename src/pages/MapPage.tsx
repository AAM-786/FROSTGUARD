import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { LocateFixed } from "lucide-react";
import { useToast } from "../components/ToastContext";
import { apiRequest } from "../lib/api";
import { formatAgeLabel, getAqiMeta } from "../lib/format";
import type { CuratedLocation, Observation } from "../types";

export function MapPage() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const { pushToast } = useToast();
  const [stations, setStations] = useState<Observation[]>([]);
  const [locations, setLocations] = useState<CuratedLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ stations: Observation[] }>("/api/v1/stations"),
      apiRequest<{ locations: CuratedLocation[] }>("/api/v1/locations"),
    ])
      .then(async ([stRes, locRes]) => {
        setLocations(locRes.locations);
        // Fetch live readings for all curated grounds so the map covers all India immediately.
        const extraIds = locRes.locations.map((l) => l.id);
        const batches: string[][] = [];
        for (let i = 0; i < extraIds.length; i += 4) {
          batches.push(extraIds.slice(i, i + 4));
        }
        const batchRes = await Promise.all(
          batches.map((ids) =>
            apiRequest<{ items: Array<{ station: { id: string; name: string; city: string; source: Observation["source"]; sourceLabel: string }; state: string; lat: number; lng: number; observation: { aqi: number | null; aqiBasis: Observation["aqiBasis"]; reportedAt: string | null; fetchedAt: string; pollutants: Observation["pollutants"] } }> }>(
              `/api/v1/compare?locationIds=${encodeURIComponent(ids.join(","))}`
            ).catch(() => ({ items: [] }))
          )
        );
        const extraStations: Observation[] = batchRes.flatMap((b) =>
          b.items.map((item) => ({
            stationId: item.station.id,
            stationName: item.station.name,
            city: item.station.city,
            state: item.state,
            lat: item.lat,
            lng: item.lng,
            sourceTimestamp: item.observation.reportedAt,
            fetchedAt: item.observation.fetchedAt,
            pollutants: item.observation.pollutants,
            aqi: item.observation.aqi,
            aqiBasis: item.observation.aqiBasis,
            source: item.station.source,
            sourceLabel: item.station.sourceLabel,
          }))
        );
        const merged = new Map<string, Observation>();
        for (const s of [...stRes.stations, ...extraStations]) {
          merged.set(s.stationId, s);
        }
        setStations(Array.from(merged.values()));
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load map data.")
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      scrollWheelZoom: true,
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    // Curated grounds (hollow midnight navy ring markers)
    locations.forEach((loc) => {
      const marker = L.circleMarker([loc.lat, loc.lng], {
        radius: 6,
        color: "#101B35",
        weight: 2,
        fillColor: "#63B8FF",
        fillOpacity: 0.5,
      });
      marker.bindPopup(
        `<strong>${escapeHtml(loc.name)}</strong><br/>${escapeHtml(loc.city)}, ${escapeHtml(
          loc.state
        )}<br/><em>Curated ground / area</em>`
      );
      marker.addTo(layer);
    });

    // Live CPCB monitoring stations colored by AQI category (grey when stale/missing)
    const nowMs = Date.now();
    stations.forEach((st) => {
      if (st.lat === null || st.lng === null) return;
      const ageHours = st.sourceTimestamp
        ? Math.max(0, (nowMs - Date.parse(st.sourceTimestamp)) / 3_600_000)
        : null;
      const stale = ageHours === null || ageHours >= 3;
      const cat =
        st.aqi === null
          ? null
          : st.aqi <= 50
          ? "Good"
          : st.aqi <= 100
          ? "Satisfactory"
          : st.aqi <= 200
          ? "Moderate"
          : st.aqi <= 300
          ? "Poor"
          : st.aqi <= 400
          ? "Very Poor"
          : "Severe";
      const fill = stale || !cat ? "#64748B" : getAqiMeta(cat).color;

      const marker = L.circleMarker([st.lat, st.lng], {
        radius: 9,
        color: "#FFFFFF",
        weight: 2,
        fillColor: fill,
        fillOpacity: 0.92,
      });
      marker.bindPopup(
        `<strong>${escapeHtml(st.stationName)}</strong><br/>Est. AQI: <b>${
          st.aqi ?? "—"
        }</b> (${escapeHtml(cat ?? "Unavailable")})<br/>${escapeHtml(
          formatAgeLabel(ageHours, st.sourceTimestamp)
        )}<br/><small>Source: ${escapeHtml(
          st.sourceLabel ?? "Open-Meteo Air Quality API"
        )}</small>`
      );
      marker.addTo(layer);
    });
  }, [stations, locations]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      pushToast("Geolocation is not supported in this browser.", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        mapInstanceRef.current?.setView([latitude, longitude], 10);
        pushToast("Centered map on your current coordinates.", "success");
      },
      () => {
        pushToast("Location permission was declined.", "info");
      }
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
            Monitoring Stations Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live CPCB stations colored by estimated AQI category (grey marks stale or incomplete stations). Curated grounds appear in winter blue.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLocateMe}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#101B35] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          Use my location
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && (
          <div className="px-4 py-2 text-xs text-slate-500 border-b border-slate-100">
            Loading live station markers...
          </div>
        )}
        <div
          ref={mapContainerRef}
          className="h-[500px] w-full"
          aria-label="Interactive Leaflet map of Indian monitoring stations"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
        <span><strong className="text-emerald-700">●</strong> Good (0–50)</span>
        <span><strong className="text-amber-600">●</strong> Satisfactory (51–100)</span>
        <span><strong className="text-orange-600">●</strong> Moderate (101–200)</span>
        <span><strong className="text-red-600">●</strong> Poor (201–300)</span>
        <span><strong className="text-purple-700">●</strong> Very Poor (301–400)</span>
        <span><strong className="text-slate-500">●</strong> Stale / missing</span>
        <span><strong className="text-sky-500">●</strong> Curated ground</span>
      </div>
    </div>
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
