interface DataModeBadgeProps {
  ageHours: number | null;
  source?: "cpcb_api" | "waqi_api" | "open_meteo_cams";
}

/**
 * Honest data freshness indicator derived strictly from the source observation timestamp.
 * Never infers LIVE from HTTP fetch time.
 */
export function DataModeBadge({ ageHours, source }: DataModeBadgeProps) {
  let mode: "LIVE" | "STALE" | "UNKNOWN" = "UNKNOWN";
  if (ageHours !== null && Number.isFinite(ageHours)) {
    mode = ageHours < 3 ? "LIVE" : "STALE";
  }

  const label =
    mode === "LIVE"
      ? source === "open_meteo_cams"
        ? "LIVE · Open-Meteo CAMS"
        : source === "waqi_api"
        ? "LIVE · WAQI station"
        : "LIVE · CPCB station"
      : mode === "STALE"
      ? `STALE · ${ageHours!.toFixed(1)}h old`
      : "NO TIMESTAMP";

  const colorClass =
    mode === "LIVE"
      ? "text-emerald-700"
      : mode === "STALE"
      ? "text-amber-700"
      : "text-slate-600";

  return (
    <span className={`font-mono text-xs font-semibold tracking-tight ${colorClass}`}>
      {mode === "LIVE" ? "● " : mode === "STALE" ? "▲ " : "○ "}
      {label}
    </span>
  );
}
