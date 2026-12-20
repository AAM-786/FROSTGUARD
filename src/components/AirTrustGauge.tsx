import { useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck, AlertTriangle } from "lucide-react";
import { getAirTrustBandMeta } from "../lib/format";
import type { AirTrustResult } from "../types";

interface AirTrustGaugeProps {
  airTrust: AirTrustResult;
  defaultExpanded?: boolean;
}

export function AirTrustGauge({
  airTrust,
  defaultExpanded = false,
}: AirTrustGaugeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const meta = getAirTrustBandMeta(airTrust.band);
  const isInsufficient = airTrust.band === "INSUFFICIENT_DATA" || airTrust.score === null;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const pct = isInsufficient ? 0 : Math.min(100, Math.max(0, airTrust.score!));
  const dashOffset = circumference * (1 - pct / 100);

  const factorRows = [
    { key: "Freshness", weightLabel: "40%", factor: airTrust.factors.freshness },
    { key: "Distance", weightLabel: "25%", factor: airTrust.factors.distance },
    { key: "Completeness", weightLabel: "20%", factor: airTrust.factors.completeness },
    { key: "Consistency", weightLabel: "15%", factor: airTrust.factors.consistency },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-6">
        <div className="relative h-32 w-32 shrink-0 mx-auto sm:mx-0">
          <svg
            viewBox="0 0 128 128"
            className="h-32 w-32 -rotate-90"
            role="img"
            aria-label={
              isInsufficient
                ? "AirTrust score unavailable: insufficient data"
                : `AirTrust reliability score ${airTrust.score} out of 100`
            }
          >
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="10"
            />
            {!isInsufficient && (
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke={meta.stroke}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            {isInsufficient ? (
              <span className="font-mono text-xs font-semibold text-slate-500 px-2 leading-tight">
                INSUFFICIENT
                <br />
                DATA
              </span>
            ) : (
              <>
                <span className="font-mono text-3xl font-bold text-[#101B35] tabular-nums leading-none">
                  {airTrust.score}
                </span>
                <span className="font-mono text-xs text-slate-500 mt-1">/ 100</span>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            {isInsufficient ? (
              <AlertTriangle className="h-4 w-4 text-slate-500 shrink-0" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" />
            )}
            <span>AirTrust Data Reliability</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
          </div>

          <h3 className="mt-1.5 text-lg font-semibold text-[#101B35]">
            {isInsufficient
              ? "Not enough evidence to score reliability"
              : `${airTrust.band.replace("_", " ")} confidence observation`}
          </h3>

          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {airTrust.reasons.slice(0, 3).map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap shrink-0"
          >
            {expanded ? "Hide factor breakdown" : "Show factor breakdown"}
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {factorRows.map((row) => (
            <div key={row.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-[#101B35]">
                  {row.key}{" "}
                  <span className="text-xs font-normal text-slate-500">
                    ({row.weightLabel} weight)
                  </span>
                </span>
                <span className="font-mono text-sm font-semibold text-[#101B35] tabular-nums">
                  {isInsufficient ? "—" : `${row.factor.value}/100`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: isInsufficient ? "0%" : `${row.factor.value}%`,
                    backgroundColor:
                      row.factor.value >= 75
                        ? "#0284C7"
                        : row.factor.value >= 40
                        ? "#D97706"
                        : "#DC2626",
                  }}
                />
              </div>
              <p className="text-xs text-slate-600">{row.factor.detail}</p>
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
        {airTrust.disclaimer}
      </p>
    </div>
  );
}
