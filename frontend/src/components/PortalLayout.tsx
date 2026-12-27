import {
  Bell,
  Bot,
  FilePlus2,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sprout,
  Tractor,
  X,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { claimApi } from "@/services/claimApi";

export function PortalLayout() {
  const { user, language, setLanguage, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: "/app", end: true, icon: LayoutDashboard, label: language === "hi" ? "होम डैशबोर्ड" : "Dashboard" },
    { to: "/app/claims", end: true, icon: FileText, label: language === "hi" ? "मेरे दावे" : "My Claims" },
    { to: "/app/claims/new", end: true, icon: FilePlus2, label: language === "hi" ? "नया दावा दर्ज करें" : "Report Loss" },
    { to: "/app/farms", end: true, icon: Tractor, label: language === "hi" ? "खेत व पॉलिसी" : "Farms & Policies" },
    { to: "/app/assistant", end: true, icon: Bot, label: language === "hi" ? "AI सहायक (बोलें)" : "AI Assistant" },
    { to: "/app/tasks", end: true, icon: Bell, label: language === "hi" ? "कार्य व रिमाइंडर" : "Deadlines & Tasks" },
    { to: "/app/settings", end: true, icon: Settings, label: language === "hi" ? "प्रोफ़ाइल व सेटिंग्स" : "Profile & Settings" },
  ];

  const toggleLanguage = async () => {
    const next = language === "en" ? "hi" : "en";
    setLanguage(next);
    try {
      await claimApi.updateProfile({ preferred_language: next });
      await refreshUser();
    } catch {
      // Keep local preference even if offline
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
      isActive
        ? "bg-amber-400 text-slate-950 shadow-sm"
        : "text-emerald-50/85 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <div className="flex min-h-screen text-slate-900">
      {/* Rich Emerald Branded Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-gradient-to-b from-brand-900 via-[#0e4e30] to-[#08301d] text-white shadow-lg lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-sm">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-extrabold leading-tight tracking-tight text-white">
              ClaimSaathi
            </p>
            <p className="text-[11px] font-medium text-emerald-200/80">
              {language === "hi" ? "किसान बीमा साथी" : "Farmer Claim Copilot"}
            </p>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 space-y-1.5 p-3.5">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3.5">
          <div className="mb-2.5 rounded-xl bg-white/10 px-3.5 py-2.5">
            <p className="truncate text-xs font-bold text-white">
              {user?.profile?.full_name || user?.email}
            </p>
            <p className="truncate text-[11px] text-emerald-200/75">
              {user?.profile?.district ? `${user.profile.district}, ${user.profile.state || ""}` : user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold text-emerald-100/80 transition hover:bg-red-500/20 hover:text-red-200"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{language === "hi" ? "लॉग आउट" : "Sign Out"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 bg-gradient-to-b from-brand-900 to-[#08301d] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400 text-slate-950">
                  <Sprout className="h-4 w-4" />
                </div>
                <span className="font-extrabold tracking-tight">ClaimSaathi</span>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="space-y-1.5 p-3">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={navClass}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-red-200 hover:bg-red-500/20"
              >
                <LogOut className="h-4 w-4" />
                <span>{language === "hi" ? "लॉग आउट" : "Sign Out"}</span>
              </button>
            </nav>
          </div>
          <div className="flex-1 bg-slate-950/50 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-stone-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-stone-200 p-1.5 text-slate-700 hover:bg-stone-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {user?.is_demo ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                {language === "hi" ? "डेमो डेटा (परीक्षण)" : "Synthetic Demo Mode"}
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-600">
                {language === "hi" ? "सुरक्षित किसान पोर्टल" : "Farmer Workspace"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleLanguage()}
              className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1.5 text-xs font-bold text-brand-800 transition hover:bg-brand-100"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{language === "hi" ? "English" : "हिंदी में देखें"}</span>
            </button>
            <NavLink
              to="/app/system"
              className="hidden rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-stone-50 sm:inline-block"
            >
              {language === "hi" ? "API स्थिति" : "System"}
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-7">
          <Outlet />
        </main>

        <footer className="border-t border-stone-200/80 bg-white/80 px-6 py-3 text-center text-xs text-slate-500">
          {language === "hi" ? (
            <>
              ClaimSaathi केवल दावा तैयारी में सहायता करता है — यह बीमा कंपनी का स्थान नहीं लेता, अपने आप दावा जमा नहीं करता और न ही मंज़ूरी की गारंटी देता है। आधिकारिक PMFBY हेल्पलाइन:{" "}
              <strong>14447</strong>।
            </>
          ) : (
            <>
              ClaimSaathi assists with claim preparation only — it does not replace insurers, submit automatically, or guarantee approval. Official PMFBY Helpline:{" "}
              <strong>14447</strong>.
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
