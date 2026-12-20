import type { AirTrustBand, AqiCategory } from "../types";

export function formatIstTimestamp(utcIso: string | null | undefined): string {
  if (!utcIso) return "Timestamp unavailable";
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return "Invalid timestamp";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date) + " IST";
}

export function formatShortIstTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatAgeLabel(ageHours: number | null, utcIso?: string | null): string {
  if (ageHours === null || !Number.isFinite(ageHours)) {
    return "Observation age unknown";
  }
  const ageText =
    ageHours < 1
      ? `${Math.max(1, Math.round(ageHours * 60))} min ago`
      : ageHours < 2
      ? `${ageHours.toFixed(1)} hr ago`
      : `${ageHours.toFixed(1)} hrs ago`;
  return utcIso ? `Reported ${ageText} (${formatIstTimestamp(utcIso)})` : `Reported ${ageText}`;
}

export function getAqiMeta(category: AqiCategory | null): {
  color: string;
  textClass: string;
  softBgClass: string;
  borderClass: string;
  label: string;
} {
  switch (category) {
    case "Good":
      return {
        color: "#16A34A",
        textClass: "text-emerald-700",
        softBgClass: "bg-emerald-50",
        borderClass: "border-emerald-200",
        label: "Good (0–50)",
      };
    case "Satisfactory":
      return {
        color: "#CA8A04",
        textClass: "text-amber-700",
        softBgClass: "bg-amber-50",
        borderClass: "border-amber-200",
        label: "Satisfactory (51–100)",
      };
    case "Moderate":
      return {
        color: "#EA580C",
        textClass: "text-orange-700",
        softBgClass: "bg-orange-50",
        borderClass: "border-orange-200",
        label: "Moderate (101–200)",
      };
    case "Poor":
      return {
        color: "#DC2626",
        textClass: "text-red-700",
        softBgClass: "bg-red-50",
        borderClass: "border-red-200",
        label: "Poor (201–300)",
      };
    case "Very Poor":
      return {
        color: "#7E22CE",
        textClass: "text-purple-700",
        softBgClass: "bg-purple-50",
        borderClass: "border-purple-200",
        label: "Very Poor (301–400)",
      };
    case "Severe":
      return {
        color: "#7F1D1D",
        textClass: "text-rose-900",
        softBgClass: "bg-rose-50",
        borderClass: "border-rose-300",
        label: "Severe (401–500)",
      };
    default:
      return {
        color: "#64748B",
        textClass: "text-slate-600",
        softBgClass: "bg-slate-100",
        borderClass: "border-slate-200",
        label: "Unavailable",
      };
  }
}

export function getAirTrustBandMeta(band: AirTrustBand): {
  stroke: string;
  textClass: string;
  label: string;
} {
  switch (band) {
    case "HIGH":
      return { stroke: "#0284C7", textClass: "text-sky-700", label: "High reliability" };
    case "MODERATE":
      return { stroke: "#0D9488", textClass: "text-teal-700", label: "Moderate reliability" };
    case "LOW":
      return { stroke: "#D97706", textClass: "text-amber-700", label: "Low reliability" };
    case "VERY_LOW":
      return { stroke: "#DC2626", textClass: "text-red-700", label: "Very low reliability" };
    case "INSUFFICIENT_DATA":
    default:
      return {
        stroke: "#94A3B8",
        textClass: "text-slate-600",
        label: "Insufficient data",
      };
  }
}
