import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  Compass,
  GitCompareArrows,
  LogOut,
  Map as MapIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";

export function Layout({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const navLinks = [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/compare", label: "Compare" },
    { to: "/planner", label: "Planner" },
    { to: "/history", label: "History" },
    { to: "/map", label: "Map" },
  ];

  const mobileTabs = [
    { to: "/dashboard", label: "Live", Icon: Activity },
    { to: "/compare", label: "Compare", Icon: GitCompareArrows },
    { to: "/planner", label: "Planner", Icon: Compass },
    { to: "/history", label: "History", Icon: BarChart3 },
    { to: "/map", label: "Map", Icon: MapIcon },
    { to: "/alerts", label: "Alerts", Icon: Bell },
  ];

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#101B35]">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-lg font-extrabold tracking-tight text-[#101B35] whitespace-nowrap shrink-0"
          >
            FROSTGUARD AI
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                    isActive
                      ? "text-[#101B35] border-b-2 border-[#101B35]"
                      : "hover:text-[#101B35]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {isAuthenticated && user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-[#101B35] hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            ) : (
              <Link
                to="/login"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#101B35] text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-20 md:pb-12">{children}</main>

      <footer className="border-t border-slate-200 bg-white pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center justify-between gap-6 text-xs text-slate-600">
          <div className="space-y-1 max-w-xl">
            <p className="font-semibold text-[#101B35]">FROSTGUARD AI</p>
            <p>
              Data sources: Central Pollution Control Board (CPCB) via Open Government Data Platform India (data.gov.in) and Open-Meteo CAMS atmospheric model when a city falls outside the active API key slice.
            </p>
            <p className="text-slate-500">
              AirTrust measures data reliability, not health safety. Not clinically or medically certified.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 shrink-0 font-medium">
            <Link to="/alerts" className="hover:text-[#101B35] whitespace-nowrap">
              Alerts
            </Link>
            <Link to="/about" className="hover:text-[#101B35] whitespace-nowrap">
              Methodology & AWS
            </Link>
            {location.pathname !== "/dashboard" && (
              <Link to="/dashboard" className="hover:text-[#101B35] whitespace-nowrap">
                Live Dashboard
              </Link>
            )}
          </div>
        </div>
      </footer>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-6 h-14"
      >
        {mobileTabs.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive ? "text-[#101B35]" : "text-slate-500 hover:text-[#101B35]"
              }`
            }
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
