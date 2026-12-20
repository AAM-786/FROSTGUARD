import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, Scale, Compass } from "lucide-react";

export function LandingPage() {
  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-slate-600 tracking-wide">
              WinterHacks 2026 · Environmental Intelligence
            </p>
            <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight text-[#101B35] leading-[1.1]">
              Know the air.
              <br />
              Trust the data.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Before calling morning cricket practice or heading out for a winter run, a single AQI number is not enough. The reading may be from a station 20 km away or several hours old. FROSTGUARD AI pairs real-time observations with a transparent AirTrust data-reliability score.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#101B35] text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Open Live Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/planner"
                className="inline-flex items-center px-5 py-3 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-[#101B35] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Compare Grounds
              </Link>
            </div>
            <p className="mt-6 text-xs text-slate-500">
              AirTrust measures data reliability, not health safety. Current-conditions comparison, not a forecast.
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden bg-[#101B35]">
              <img
                src="/src/assets/images/hero_cricket_winter_mist_1797741122704.jpg"
                alt="Campus cricket ground in India at winter dawn under cool morning mist"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101B35]/80 via-[#101B35]/20 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                <p className="font-mono text-xs text-[#69E4E7]">
                  Real-time India monitoring · Asia/Kolkata
                </p>
                <p className="mt-1 text-base font-semibold">
                  Check station distance, observation age, and pollutant completeness before trusting any AQI reading.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#101B35]">
            Built around honest evidence
          </h2>
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <ShieldCheck className="h-5 w-5 text-sky-600" />
              <h3 className="text-lg font-semibold text-[#101B35]">
                01. AirTrust Reliability Score
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Deterministic 0–100 score weighting freshness (40%), station distance (25%), pollutant completeness (20%), and consistency checks (15%). Returns INSUFFICIENT_DATA whenever mandatory evidence is missing.
              </p>
            </div>
            <div className="space-y-3">
              <Scale className="h-5 w-5 text-sky-600" />
              <h3 className="text-lg font-semibold text-[#101B35]">
                02. Multi-Ground Comparison
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Compare two to four cricket grounds or campus areas side by side with exact station distances, CPCB-estimated AQI categories, observation ages, and clear warnings for stale or weak readings.
              </p>
            </div>
            <div className="space-y-3">
              <Compass className="h-5 w-5 text-sky-600" />
              <h3 className="text-lg font-semibold text-[#101B35]">
                03. FrostEngine Guidance
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Explainable rule-based recommendations tailored for cricket, running, cycling, and walking. Low-trust stations are demoted automatically instead of misleading outdoor decisions.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Formula summary */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-[#101B35] text-white rounded-xl p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs text-[#69E4E7]">Transparent formula</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold">
              AirTrust = round(0.40 × Freshness + 0.25 × Distance + 0.20 × Completeness + 0.15 × Consistency)
            </h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Every API reading distinguishes official ground stations (CPCB / data.gov.in) from fallback grid observations (Open-Meteo CAMS), and labels CPCB-breakpoint AQI estimates clearly.
            </p>
          </div>
          <Link
            to="/about"
            className="px-5 py-3 text-sm font-semibold rounded-lg bg-[#63B8FF] text-[#101B35] hover:bg-[#69E4E7] transition-colors whitespace-nowrap shrink-0 self-start lg:self-center"
          >
            Inspect Architecture
          </Link>
        </div>
      </section>
    </div>
  );
}
