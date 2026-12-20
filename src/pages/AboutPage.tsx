export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div>
        <h1 className="text-3xl font-bold text-[#101B35]">
          Methodology, Honesty & AWS Architecture
        </h1>
        <p className="mt-2 text-base text-slate-600 max-w-2xl">
          FROSTGUARD AI separates air-quality magnitude (AQI) from observation reliability (AirTrust) so outdoor teams never mistake stale or distant data for safe conditions.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-xl font-semibold text-[#101B35]">
          AirTrust Formula & Factor Weights
        </h2>
        <p className="font-mono text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 text-[#101B35]">
          AirTrust = round(0.40 × Freshness + 0.25 × Distance + 0.20 × Completeness + 0.15 × Consistency)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-slate-700">
          <div>
            <p className="font-semibold text-[#101B35]">Freshness (40%)</p>
            <p className="text-slate-600">
              100 when ≤ 1 hr old, linear drop from 1 hr to 24 hrs, 0 when ≥ 24 hrs old.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#101B35]">Distance (25%)</p>
            <p className="text-slate-600">
              100 when ≤ 2 km from the selected ground, linear drop to 25 km, 0 when ≥ 25 km away.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#101B35]">Completeness (20%)</p>
            <p className="text-slate-600">
              Weighted share of reported pollutants (PM2.5=2, PM10=2, NO₂=1, SO₂=1, CO=1, O₃=1).
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#101B35]">Consistency (15%)</p>
            <p className="text-slate-600">
              Starts at 100; subtracts penalties for negative values (−40), implausible highs (−30), or AQI vs. PM discrepancy &gt;100 (−20).
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
          Mandatory disclaimer: AirTrust measures data reliability, not health safety. If timestamp, coordinates, or both PM2.5 and PM10 are missing, AirTrust returns INSUFFICIENT_DATA rather than inventing a score.
        </p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-xl font-semibold text-[#101B35]">
          Verified Data Sources & Limitations
        </h2>
        <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
          <li>
            <strong>Open-Meteo Air Quality API (zero-key default):</strong> free real-time CAMS global atmospheric model observations and past-24-hour archive for any Indian coordinate. Carbon monoxide is converted from <span className="font-mono text-xs">µg/m³</span> to <span className="font-mono text-xs">mg/m³</span> before applying CPCB breakpoints.
          </li>
          <li>
            <strong>Optional WAQI / AQICN (<span className="font-mono text-xs">WAQI_API_TOKEN</span>):</strong> fastest free token upgrade to retrieve real-time physical ground stations across Indian metros.
          </li>
          <li>
            <strong>CPCB / data.gov.in (<span className="font-mono text-xs">DATA_GOV_IN_API_KEY</span>):</strong> resource <span className="font-mono text-xs">3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69</span> publishes pollutant averages as 0–500 CPCB sub-indices in IST without an official summary AQI field.
          </li>
          <li>
            <strong>Estimated AQI disclosure:</strong> values derived from pollutant concentrations or sub-indices are explicitly labeled; source snapshots may not satisfy CPCB 24-hour or 8-hour averaging periods.
          </li>
          <li>
            <strong>No forecasting:</strong> FrostEngine performs current-conditions comparison only and makes no future safety claims.
          </li>
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-xl font-semibold text-[#101B35]">
          AWS Serverless Architecture (SAM Blueprint)
        </h2>
        <p className="text-sm text-slate-600">
          All infrastructure-as-code templates (<span className="font-mono text-xs">template.yaml</span>, <span className="font-mono text-xs">amplify.yml</span>, <span className="font-mono text-xs">customHttp.yml</span>) and Lambda handlers (<span className="font-mono text-xs">backend/src/handlers/*</span>) are included for deployment to <span className="font-mono text-xs">ap-south-1</span>.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-700">
          <div className="border border-slate-100 rounded-lg p-3 bg-[#F8FAFC]">
            <p className="font-semibold text-[#101B35]">EventBridge + Lambda</p>
            <p className="mt-1">30-minute ingestion polling data.gov.in with retry/jitter and SSM SecureString key.</p>
          </div>
          <div className="border border-slate-100 rounded-lg p-3 bg-[#F8FAFC]">
            <p className="font-semibold text-[#101B35]">DynamoDB Single Table</p>
            <p className="mt-1">FrostguardTable with PK/SK, GSI1 by city, conditional puts, and 30-day TTL.</p>
          </div>
          <div className="border border-slate-100 rounded-lg p-3 bg-[#F8FAFC]">
            <p className="font-semibold text-[#101B35]">API Gateway + Cognito</p>
            <p className="mt-1">HTTP API with JWT authorizer protecting /me/* routes, plus SNS alerts & private S3 CSV bucket.</p>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Environment note: AWS CLI / SAM CLI credentials were not present in this sandbox container, so this live preview runs against the identical TypeScript core engines on Node/Express. Deployment commands are documented in <span className="font-mono">README.md</span>.
        </p>
      </section>
    </div>
  );
}
