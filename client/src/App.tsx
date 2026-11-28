import React, { useCallback, useEffect, useState } from "react";
import {
  Beaker,
  Boxes,
  CheckCircle2,
  DatabaseBackup,
  ExternalLink,
  FlaskConical,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  Scale,
  ShoppingBag,
  Sparkles,
  Sun,
  Thermometer,
  X,
} from "lucide-react";
import { api, type SessionInfo } from "./api";
import { useTheme } from "./hooks/useTheme";
import type { BootstrapData, NavTab } from "./types";
import { AiQuickLog } from "./components/AiQuickLog";
import { DashboardView } from "./components/DashboardView";
import { CulturesAndStrainsView, RecipesView } from "./components/LabAndRecipes";
import {
  EnvironmentView,
  HarvestsView,
  PackagingView,
  ProductionBatchesView,
  SalesView,
} from "./components/ProductionAndOps";

const NAV_ITEMS: Array<{ key: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "ai", label: "AI Quick-Log", icon: Sparkles },
  { key: "cultures", label: "Cultures & Lab", icon: FlaskConical },
  { key: "recipes", label: "Recipes & Scaler", icon: Beaker },
  { key: "batches", label: "Production", icon: Boxes },
  { key: "environment", label: "Climate", icon: Thermometer },
  { key: "harvests", label: "Harvests", icon: Scale },
  { key: "packaging", label: "Packaging", icon: Package },
  { key: "sales", label: "Sales", icon: ShoppingBag },
];

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<NavTab>("dashboard");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  const loadAll = useCallback(async () => {
    try {
      const sess = await api.getSession();
      setSession(sess);
      if (sess.authenticated) {
        const boot = await api.bootstrap();
        setData(boot);
      } else {
        setData(null);
      }
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      await api.login(password);
      setPassword("");
      await loadAll();
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setData(null);
    await loadAll();
  };

  const handleDataChanged = async (msg: string) => {
    const boot = await api.bootstrap();
    setData(boot);
    showToast(msg);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbf8f2] dark:bg-[#0d1411] text-[#1f3a2e] dark:text-[#e8eee6]">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-[#c8892f]" /> Loading Mushroom Farm OS…
        </div>
      </div>
    );
  }

  // Fail-closed login gate
  if (!session?.authenticated || !data) {
    return (
      <div className="relative min-h-screen bg-gradient-to-br from-[#15281f] via-[#1f3a2e] to-[#274a3a] dark:from-[#080e0b] dark:via-[#0d1612] dark:to-[#13221b] flex items-center justify-center p-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="fixed top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e2b46b] backdrop-blur border border-white/10 transition"
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="w-full max-w-md bg-[#fbf8f2] dark:bg-[#141f1a] rounded-2xl shadow-2xl p-7 space-y-5 border border-[#e3d9c6] dark:border-[#26382f]">
          <div className="text-center space-y-1.5">
            <img src="/mushrooms/app/icon.svg" alt="Field to Forest" className="w-14 h-14 mx-auto rounded-2xl shadow" />
            <div className="text-xs font-semibold uppercase tracking-widest text-[#c8892f] dark:text-[#e2a94c]">Field to Forest Farm</div>
            <h1 className="text-2xl font-bold text-[#1f3a2e] dark:text-[#eef3ec]">Mushroom Farm OS</h1>
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Private operations lab · Cultures, Spawn, Substrates, Harvests &amp; Sales</p>
          </div>

          {!session?.authEnabled && !session?.localhostDev ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/70 p-4 text-xs text-amber-950 dark:text-amber-200 space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <Lock className="w-4 h-4" /> Admin Password Secret Required
              </div>
              <p>For security, this Worker fails closed until you set your farm password:</p>
              <pre className="bg-[#1f3a2e] text-[#fbf8f2] p-2.5 rounded-lg overflow-x-auto font-mono-code text-[11px]">
                npx wrangler secret put ADMIN_PASSWORD
              </pre>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1f3a2e] dark:text-[#c7d9cc] mb-1">Farm Administrator Password</label>
                <input
                  type="password"
                  required
                  autoFocus
                  className="ftf-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </div>
              {authError ? <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 rounded-lg p-2.5">{authError}</div> : null}
              <button type="submit" disabled={signingIn} className="ftf-btn ftf-btn-primary w-full py-2.5">
                {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                Sign In to Mushroom Lab
              </button>
            </form>
          )}

          <div className="text-center pt-1">
            <a href="https://fieldtoforestfarm.com.au/mushrooms" className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] hover:text-[#1f3a2e] dark:hover:text-[#eef3ec]">
              ← Back to Field to Forest Farm
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#fbf8f2] dark:bg-[#0d1411]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col bg-[#1f3a2e] dark:bg-[#111c17] text-[#fbf8f2] border-r border-transparent dark:border-[#22342b] shrink-0 sticky top-0 h-screen">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img src="/mushrooms/app/icon.svg" alt="" className="w-9 h-9 rounded-xl" />
            <div>
              <div className="font-display font-semibold text-base leading-tight">Mushroom OS</div>
              <div className="text-[11px] text-[#b9cbbd]">Field to Forest Farm</div>
            </div>
          </div>
        </div>

        <div className="p-3">
          <button
            onClick={() => setAiModalOpen(true)}
            className="w-full ftf-btn ftf-btn-ochre justify-center py-2.5 shadow-sm"
          >
            <Sparkles className="w-4 h-4" /> AI Quick-Log
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                tab === key
                  ? "bg-[#fbf8f2] text-[#1f3a2e] dark:bg-[#2f684e] dark:text-white font-semibold shadow-sm"
                  : "text-[#d7e2d9] hover:bg-white/10"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5 text-xs">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#e2b46b] hover:bg-white/10 transition"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {isDark ? "Light Mode" : "Dark Mode"}
          </button>
          <a
            href={api.jsonBackupUrl()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#d7e2d9] hover:bg-white/10"
          >
            <DatabaseBackup className="w-4 h-4" /> Download D1 JSON Backup
          </a>
          <a
            href="https://fieldtoforestfarm.com.au/admin"
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#d7e2d9] hover:bg-white/10"
          >
            <ExternalLink className="w-4 h-4" /> Site CMS (/admin)
          </a>
          {session.authEnabled ? (
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#e7b4b4] hover:bg-white/10"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-[#1f3a2e] dark:bg-[#111c17] text-[#fbf8f2] border-b border-transparent dark:border-[#22342b] px-4 py-3 flex items-center justify-between shadow">
        <div className="flex items-center gap-2.5">
          <img src="/mushrooms/app/icon.svg" alt="" className="w-7 h-7 rounded-lg" />
          <span className="font-display font-semibold">Mushroom OS</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setAiModalOpen(true)} className="ftf-btn ftf-btn-ochre !py-1.5 !px-3 !text-xs">
            <Sparkles className="w-3.5 h-3.5" /> AI Log
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-lg bg-white/10 text-[#e2b46b]"
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button onClick={() => setMobileMenu((v) => !v)} className="p-1.5 rounded-lg bg-white/10">
            {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {mobileMenu ? (
        <div className="md:hidden fixed inset-0 top-14 z-40 bg-[#1f3a2e] dark:bg-[#111c17] text-[#fbf8f2] p-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setMobileMenu(false);
              }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium ${
                tab === key ? "bg-[#fbf8f2] text-[#1f3a2e] dark:bg-[#2f684e] dark:text-white" : "text-[#d7e2d9]"
              }`}
            >
              <Icon className="w-5 h-5" /> {label}
            </button>
          ))}
          <div className="pt-4 border-t border-white/15 space-y-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center gap-2 px-4 py-2 text-sm text-[#e2b46b]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              {isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            </button>
            <a href={api.jsonBackupUrl()} className="flex items-center gap-2 px-4 py-2 text-sm text-[#d7e2d9]">
              <DatabaseBackup className="w-4 h-4" /> Download Full Backup (JSON)
            </a>
            {session.authEnabled ? (
              <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-2 text-sm text-red-200">
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-7 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
        {tab === "dashboard" ? (
          <DashboardView data={data} isDark={isDark} onNavigate={setTab} onOpenAi={() => setAiModalOpen(true)} />
        ) : null}
        {tab === "ai" ? <AiQuickLog data={data} onCommitted={handleDataChanged} /> : null}
        {tab === "cultures" ? <CulturesAndStrainsView data={data} onChanged={handleDataChanged} /> : null}
        {tab === "recipes" ? <RecipesView data={data} onChanged={handleDataChanged} /> : null}
        {tab === "batches" ? <ProductionBatchesView data={data} onChanged={handleDataChanged} /> : null}
        {tab === "environment" ? <EnvironmentView data={data} isDark={isDark} onChanged={handleDataChanged} /> : null}
        {tab === "harvests" ? <HarvestsView data={data} onChanged={handleDataChanged} /> : null}
        {tab === "packaging" ? <PackagingView data={data} onChanged={handleDataChanged} /> : null}
        {tab === "sales" ? <SalesView data={data} onChanged={handleDataChanged} /> : null}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#141f1a] border-t border-[#e3d9c6] dark:border-[#26382f] grid grid-cols-5 py-1.5 text-[10px] font-semibold">
        {(
          [
            ["dashboard", "Home", LayoutDashboard],
            ["batches", "Batches", Boxes],
            ["ai", "AI Log", Sparkles],
            ["harvests", "Harvest", Scale],
            ["sales", "Sales", ShoppingBag],
          ] as const
        ).map(([k, lbl, Icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex flex-col items-center justify-center py-1 gap-0.5 ${tab === k ? "text-[#1f3a2e] dark:text-[#7ec39a]" : "text-[#8b8477] dark:text-[#7f9486]"}`}
          >
            <Icon className={`w-5 h-5 ${k === "ai" ? "text-[#c8892f] dark:text-[#e2a94c]" : ""}`} />
            <span>{lbl}</span>
          </button>
        ))}
      </nav>

      {/* Global AI Quick-Log Modal */}
      {aiModalOpen ? (
        <div className="fixed inset-0 z-50 bg-black/55 dark:bg-black/75 flex items-start justify-center p-3 md:p-6 overflow-y-auto" onClick={() => setAiModalOpen(false)}>
          <div className="w-full max-w-3xl my-4" onClick={(e) => e.stopPropagation()}>
            <AiQuickLog data={data} onCommitted={handleDataChanged} compact onClose={() => setAiModalOpen(false)} />
          </div>
        </div>
      ) : null}

      {/* Toast Notification */}
      {toast ? (
        <div className="fixed bottom-16 md:bottom-6 right-4 z-50 bg-[#1f3a2e] dark:bg-[#162b21] text-[#fbf8f2] px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-sm font-medium border border-[#c8892f]/40">
          <CheckCircle2 className="w-4 h-4 text-[#e2b46b]" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
