import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  CheckCircle2,
  Cpu,
  FileText,
  Globe,
  HelpCircle,
  LayoutDashboard,
  Link2,
  ListChecks,
  Menu,
  Monitor,
  Moon,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  UserCheck,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BrowserDashboardSummary,
  CampaignConfig,
  CustomBrowser,
  EngineStatus,
  InternalLinksConfig,
  NavView,
  PrivacyConfig,
  ProxyProtocol,
  ProxyValidationProgress,
  ResolutionsConfig,
  RpaRecording,
  ScheduleItem,
  ScrollConfig,
  StoreData,
  TrafficMode,
  UserAgentsConfig,
  VisitTimingConfig,
} from '../shared/types.ts';
import { apiFetch, fetchFullState, formatUptime } from './lib/api.ts';
import { Switch } from './components/ui.tsx';
import { InternalLinksModal } from './components/InternalLinksModal.tsx';
import { DashboardView } from './views/DashboardView.tsx';
import { CampaignsView } from './views/CampaignsView.tsx';
import { ProxiesView } from './views/ProxiesView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { ScrollSystemView } from './views/ScrollSystemView.tsx';
import { ResolutionsView } from './views/ResolutionsView.tsx';
import { UserAgentsView } from './views/UserAgentsView.tsx';
import { PrivacyView } from './views/PrivacyView.tsx';
import { BaoView } from './views/BaoView.tsx';
import { BrowsersView } from './views/BrowsersView.tsx';
import { ProfilesView } from './views/ProfilesView.tsx';
import { ExtensionsView } from './views/ExtensionsView.tsx';
import { RpaView, type RpaSavePayload } from './views/RpaView.tsx';
import { ScheduleView } from './views/ScheduleView.tsx';
import { LogsView } from './views/LogsView.tsx';
import { HelpView } from './views/HelpView.tsx';

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

function BrandMark({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" className="fill-slate-900 dark:fill-teal-500" />
        <path
          d="M7 18H11.5L14 11L18 22L20.8 16H25"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-teal-400 dark:text-slate-950"
        />
        <circle cx="25" cy="16" r="1.8" className="fill-white dark:fill-slate-950" />
      </svg>
      {!collapsed && (
        <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
          RoutePulse
        </span>
      )}
    </div>
  );
}

const NAV_ITEMS: { id: NavView | 'internal-links'; label: string; title?: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'campaigns', label: 'Campaigns', icon: ListChecks },
  { id: 'proxies', label: 'Proxies', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'scroll', label: 'Scroll System', icon: MousePointer2 },
  { id: 'internal-links', label: 'Internal Links', icon: Link2 },
  { id: 'resolutions', label: 'Screen Resolutions', icon: Monitor },
  { id: 'user-agents', label: 'User Agents', icon: UserCheck },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'browsers', label: 'Browsers', icon: Activity },
  { id: 'profiles', label: 'Profiles', icon: Users },
  { id: 'extensions', label: 'Extensions', icon: Puzzle },
  { id: 'rpa', label: 'RPA Automation', icon: Workflow },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'bao', label: 'BAO', title: 'Browser Automation Overview', icon: Cpu },
  { id: 'logs', label: 'Logs', icon: FileText },
  { id: 'help', label: 'Help', icon: HelpCircle },
];

const VIEW_TITLES: Record<NavView, string> = {
  dashboard: 'Dashboard',
  bao: 'Browser Automation Overview',
  campaigns: 'Campaigns',
  proxies: 'Proxies',
  settings: 'Settings',
  scroll: 'Scroll System',
  resolutions: 'Screen Resolutions',
  'user-agents': 'User Agents',
  privacy: 'Privacy Shield',
  browsers: 'Browser Library',
  profiles: 'Profiles',
  extensions: 'Extensions',
  rpa: 'RPA Automation',
  schedule: 'Schedule',
  logs: 'Activity Logs',
  help: 'Help & Documentation',
};

export default function App() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('rp-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore
    }
    return false;
  });

  const [view, setView] = useState<NavView>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [internalLinksOpen, setInternalLinksOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [store, setStore] = useState<StoreData | null>(null);
  const [engine, setEngine] = useState<EngineStatus>({
    running: false,
    activeCampaignId: null,
    activeCampaignName: null,
    activeSessions: 0,
    totalVisitsThisRun: 0,
    successfulRequests: 0,
    failedRequests: 0,
    lastProxyUsed: null,
    lastStatusCode: null,
    startedAt: null,
    uptimeSeconds: 0,
  });
  const [validation, setValidation] = useState<ProxyValidationProgress>({
    running: false,
    total: 0,
    checked: 0,
    working: 0,
    dead: 0,
    avgLatencyMs: null,
    startedAt: null,
    finishedAt: null,
    mode: 'tcp',
  });
  const [browserSummary, setBrowserSummary] = useState<BrowserDashboardSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('rp-theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const syncState = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const data = await fetchFullState();
      setStore(data.store);
      setEngine(data.engine);
      setValidation(data.validation);
      setBrowserSummary(data.browserSummary);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach backend server.');
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void syncState();
  }, [syncState]);

  // Poll while validation or campaign engine is actively running
  useEffect(() => {
    if (!engine.running && !validation.running) return;
    const id = setInterval(() => {
      void syncState(false);
    }, 1500);
    return () => clearInterval(id);
  }, [engine.running, validation.running, syncState]);

  // --- Mutations ---
  const saveDashboardConfig = async (patch: Partial<CampaignConfig>) => {
    if (!store) return;
    const optimistic = { ...store.dashboardConfig, ...patch };
    setStore({ ...store, dashboardConfig: optimistic });
    try {
      await apiFetch('/api/dashboard-config', { method: 'PUT', body: JSON.stringify(patch) });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update config.', 'error');
    }
  };

  const saveTiming = async (next: VisitTimingConfig) => {
    await apiFetch('/api/visit-timing', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
    notify('Visit time settings saved.', 'success');
  };

  const addSearchEngine = async (name: string, url: string) => {
    await apiFetch('/api/search-engines', { method: 'POST', body: JSON.stringify({ name, url }) });
    await syncState();
  };

  const toggleSearchEngine = async (id: string, enabled: boolean) => {
    await apiFetch(`/api/search-engines/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
    await syncState();
  };

  const removeSearchEngine = async (id: string) => {
    await apiFetch(`/api/search-engines/${id}`, { method: 'DELETE' });
    await syncState();
  };

  const startEngine = async (campaignId?: string) => {
    try {
      const res = await apiFetch<{ ok: boolean; status: EngineStatus; message: string }>('/api/engine/start', {
        method: 'POST',
        body: JSON.stringify({ campaignId }),
      });
      setEngine(res.status);
      notify(res.message, 'success');
      await syncState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not start campaign.', 'error');
      await syncState();
    }
  };

  const stopEngine = async () => {
    await apiFetch('/api/engine/stop', { method: 'POST' });
    await syncState();
    notify('Campaign stopped.', 'info');
  };

  const createCampaign = async (payload: {
    name: string;
    category: string;
    url: string;
    trafficMode: TrafficMode;
    sessionsTarget: number;
    pagesPerSession: number;
    threads: number;
  }) => {
    await apiFetch('/api/campaigns', { method: 'POST', body: JSON.stringify(payload) });
    await syncState();
  };

  const deleteCampaign = async (id: string) => {
    await apiFetch(`/api/campaigns/${id}`, { method: 'DELETE' });
    await syncState();
    notify('Campaign deleted.', 'info');
  };

  const scrapeProxies = async (opts: {
    page: number;
    limit: number;
    protocol: string;
    country: string;
    mode: 'tcp' | 'http';
  }) => {
    const res = await apiFetch<{
      added: number;
      updated: number;
      deadSkipped: number;
      totalFromApi: number;
      started: boolean;
      progress: ProxyValidationProgress;
    }>('/api/proxies/scrape', {
      method: 'POST',
      body: JSON.stringify({ ...opts, onlyWorking: true }),
    });
    if (res.started && res.progress) {
      setValidation(res.progress);
      notify(
        `Fetched ${res.totalFromApi} proxies from GeoNode. Scanning via ${opts.mode.toUpperCase()} — adding only working proxies...`,
        'info'
      );
    } else {
      await syncState();
      notify(
        res.totalFromApi === 0
          ? 'GeoNode returned 0 matching proxies.'
          : `GeoNode scan done: ${res.added} new working, ${res.updated} updated, ${res.deadSkipped} dead skipped.`,
        res.totalFromApi === 0 ? 'info' : 'success'
      );
    }
  };

  const importProxies = async (list: string, protocol: ProxyProtocol) => {
    const res = await apiFetch<{ added: number; skipped: number }>('/api/proxies/import', {
      method: 'POST',
      body: JSON.stringify({ list, protocol }),
    });
    await syncState();
    notify(`Imported ${res.added} proxies (${res.skipped} skipped).`, res.added > 0 ? 'success' : 'info');
  };

  const validateProxies = async (opts: { mode: 'tcp' | 'http'; onlyUntested: boolean }) => {
    try {
      const res = await apiFetch<{ progress: ProxyValidationProgress }>('/api/proxies/validate', {
        method: 'POST',
        body: JSON.stringify(opts),
      });
      setValidation(res.progress);
      notify(`Started ${opts.mode.toUpperCase()} validation for ${res.progress.total} proxies.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Validation failed to start.', 'error');
    }
  };

  const stopValidateProxies = async () => {
    await apiFetch('/api/proxies/validate/stop', { method: 'POST' });
    await syncState();
  };

  const purgeDeadProxies = async () => {
    const res = await apiFetch<{ removed: number }>('/api/proxies/dead', { method: 'DELETE' });
    await syncState();
    notify(`Removed ${res.removed} dead proxies.`, 'info');
  };

  const clearAllProxies = async () => {
    await apiFetch('/api/proxies', { method: 'DELETE' });
    await syncState();
    notify('Proxy pool cleared.', 'info');
  };

  const saveScroll = async (next: ScrollConfig) => {
    await apiFetch('/api/scroll', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
  };

  const saveInternalLinks = async (next: InternalLinksConfig) => {
    await apiFetch('/api/internal-links', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
    notify(`Internal links ${next.enabled ? 'enabled' : 'disabled'}.`, 'success');
  };

  const saveResolutions = async (next: ResolutionsConfig) => {
    await apiFetch('/api/resolutions', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
  };

  const saveUserAgents = async (next: UserAgentsConfig) => {
    await apiFetch('/api/user-agents', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
  };

  const savePrivacy = async (toggles: Record<string, boolean>) => {
    const next: PrivacyConfig = { toggles };
    if (store) setStore({ ...store, privacy: next });
    await apiFetch('/api/privacy', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
  };

  const toggleBrowserInstalled = async (id: string, installed: boolean) => {
    await apiFetch('/api/browsers/toggle', { method: 'POST', body: JSON.stringify({ id, installed }) });
    await syncState();
  };

  const addCustomBrowser = async (payload: {
    name: string;
    engine: CustomBrowser['engine'];
    executablePath: string;
    website: string;
  }) => {
    await apiFetch('/api/browsers/custom', { method: 'POST', body: JSON.stringify(payload) });
    await syncState();
  };

  const deleteCustomBrowser = async (id: string) => {
    await apiFetch(`/api/browsers/custom/${id}`, { method: 'DELETE' });
    await syncState();
    notify('Custom browser removed.', 'info');
  };

  const saveRpaProcess = async (payload: RpaSavePayload): Promise<RpaRecording> => {
    const { id, ...body } = payload;
    const saved = id
      ? await apiFetch<RpaRecording>(`/api/rpa/${id}`, { method: 'PUT', body: JSON.stringify(body) })
      : await apiFetch<RpaRecording>('/api/rpa', { method: 'POST', body: JSON.stringify(body) });
    await syncState();
    return saved;
  };

  const createRpaGroup = async (name: string) => {
    await apiFetch('/api/rpa/groups', { method: 'POST', body: JSON.stringify({ name }) });
    await syncState();
  };

  const deleteRpaRecording = async (id: string) => {
    await apiFetch(`/api/rpa/${id}`, { method: 'DELETE' });
    await syncState();
    notify('Process deleted.', 'info');
  };

  const createSchedule = async (payload: {
    name: string;
    type: ScheduleItem['type'];
    delayHours: number;
    delayMinutes: number;
    delaySeconds: number;
    runAtIso: string | null;
    weekdays: string[];
    timeOfDay: string;
    trafficMode: TrafficMode;
    targetUrl: string;
    threads: number;
    sessions: number;
    keyword: string;
    referrerPlatform: string;
    headless: boolean;
  }) => {
    await apiFetch('/api/schedules', { method: 'POST', body: JSON.stringify(payload) });
    await syncState();
  };

  const toggleSchedule = async (id: string, active: boolean) => {
    await apiFetch(`/api/schedules/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) });
    await syncState();
  };

  const deleteSchedule = async (id: string) => {
    await apiFetch(`/api/schedules/${id}`, { method: 'DELETE' });
    await syncState();
    notify('Schedule deleted.', 'info');
  };

  const saveSettings = async (next: AppSettings) => {
    await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(next) });
    await syncState();
  };

  const resetSettings = async () => {
    await apiFetch('/api/settings/reset', { method: 'POST' });
    await syncState();
    notify('Settings reset to defaults.', 'info');
  };

  const clearLogs = async () => {
    await apiFetch('/api/logs', { method: 'DELETE' });
    await syncState();
    notify('Logs cleared.', 'info');
  };

  const workingProxyCount = store?.proxies.filter((p) => p.status === 'working').length ?? 0;

  const sidebarContent = (isMobile = false) => {
    const collapsed = isMobile ? false : sidebarCollapsed;
    return (
      <div className="flex flex-col h-full">
        <div className={`h-14 flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-4'} border-b border-slate-200 dark:border-slate-800 shrink-0`}>
          <BrandMark collapsed={collapsed} />
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isInternal = item.id === 'internal-links';
            const active = !isInternal && view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (isInternal) {
                    setInternalLinksOpen(true);
                  } else {
                    setView(item.id as NavView);
                  }
                  if (isMobile) setMobileMenuOpen(false);
                }}
                title={item.title ?? (collapsed ? item.label : undefined)}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'justify-between px-3'} h-9 rounded-lg text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                </span>
                {!collapsed && item.id === 'campaigns' && store && store.campaigns.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {store.campaigns.length}
                  </span>
                )}
                {!collapsed && item.id === 'proxies' && workingProxyCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {workingProxyCount}
                  </span>
                )}
                {!collapsed && item.id === 'profiles' && browserSummary && browserSummary.totalProfiles > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {browserSummary.totalProfiles}
                  </span>
                )}
                {!collapsed && isInternal && (
                  <span
                    className={`text-[10px] font-semibold uppercase ${
                      store?.internalLinks.enabled
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500 dark:text-rose-400'
                    }`}
                  >
                    {store?.internalLinks.enabled ? 'On' : 'Off'}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* System Status + Dark Mode */}
        <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-3 shrink-0">
          {!collapsed && (
            <div className="space-y-1.5 text-xs">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">System Status</div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Engine</span>
                <span className={`font-medium ${engine.running ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                  {engine.running ? 'Running' : 'Idle'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Working Proxies</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">{workingProxyCount}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Run Requests</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">{engine.totalVisitsThisRun}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Uptime</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">{formatUptime(engine.uptimeSeconds)}</span>
              </div>
            </div>
          )}

          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} pt-2 border-t border-slate-100 dark:border-slate-800/80`}>
            {!collapsed && (
              <span className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                {dark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                Dark Mode
              </span>
            )}
            <Switch checked={dark} onChange={setDark} label="Toggle dark mode" />
          </div>
          {!collapsed && (
            <p className="text-[10px] leading-snug text-center text-slate-400 dark:text-slate-500 pt-1">
              Copyright © 2026 Route Pulse. All Rights Reserved.
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#0F1520] border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full bg-white dark:bg-[#0F1520] border-r border-slate-200 dark:border-slate-800">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#0F1520]/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle sidebar"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">RoutePulse</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {VIEW_TITLES[view]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {loadError ? 'Offline' : 'Connected'} · {clock}
            </span>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Recent notifications"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">Recent Events</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        setView('logs');
                      }}
                      className="text-xs text-teal-600 dark:text-teal-400 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(store?.logs.slice(-6).reverse() ?? []).map((entry) => (
                      <div key={entry.id} className="px-4 py-2.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                          <span>{entry.source}</span>
                          <span>{entry.timestamp}</span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5 line-clamp-2">{entry.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void syncState(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadError && !store ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 text-center">
              <div className="text-sm font-semibold text-rose-800 dark:text-rose-200">Unable to connect to RoutePulse API</div>
              <p className="text-xs text-rose-600 dark:text-rose-300 mt-1">{loadError}</p>
            </div>
          ) : !store ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 animate-pulse">
              <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
              <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
              <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
            </div>
          ) : (
            <>
              {view === 'dashboard' && (
                <DashboardView
                  config={store.dashboardConfig}
                  timing={store.visitTiming}
                  searchEngines={store.searchEngines}
                  proxies={store.proxies}
                  logs={store.logs}
                  engine={engine}
                  onSaveConfig={saveDashboardConfig}
                  onSaveTiming={saveTiming}
                  onAddEngine={addSearchEngine}
                  onToggleEngine={toggleSearchEngine}
                  onRemoveEngine={removeSearchEngine}
                  onStartEngine={() => startEngine()}
                  onStopEngine={stopEngine}
                  onClearLogs={clearLogs}
                  onNavigate={setView}
                  onNotify={notify}
                />
              )}
              {view === 'bao' && (
                <BaoView
                  browserSummary={browserSummary}
                  onNavigate={setView}
                />
              )}
              {view === 'campaigns' && (
                <CampaignsView
                  campaigns={store.campaigns}
                  engine={engine}
                  onCreate={createCampaign}
                  onDelete={deleteCampaign}
                  onStart={startEngine}
                  onStop={stopEngine}
                  onNotify={notify}
                />
              )}
              {view === 'proxies' && (
                <ProxiesView
                  proxies={store.proxies}
                  validation={validation}
                  onScrape={scrapeProxies}
                  onImport={importProxies}
                  onValidate={validateProxies}
                  onStopValidate={stopValidateProxies}
                  onPurgeDead={purgeDeadProxies}
                  onClearAll={clearAllProxies}
                  onNotify={notify}
                />
              )}
              {view === 'settings' && (
                <SettingsView
                  settings={store.settings}
                  onSave={saveSettings}
                  onReset={resetSettings}
                  onNotify={notify}
                />
              )}
              {view === 'scroll' && (
                <ScrollSystemView
                  config={store.scroll}
                  logs={store.logs}
                  onSave={saveScroll}
                  onNotify={notify}
                />
              )}
              {view === 'resolutions' && (
                <ResolutionsView
                  config={store.resolutions}
                  onSave={saveResolutions}
                  onNotify={notify}
                />
              )}
              {view === 'user-agents' && (
                <UserAgentsView
                  config={store.userAgents}
                  onSave={saveUserAgents}
                  onNotify={notify}
                />
              )}
              {view === 'privacy' && (
                <PrivacyView
                  config={store.privacy}
                  onSave={savePrivacy}
                  onNotify={notify}
                />
              )}
              {view === 'browsers' && (
                <BrowsersView
                  installedIds={store.installedBrowserIds}
                  customBrowsers={store.customBrowsers}
                  onToggleInstalled={toggleBrowserInstalled}
                  onAddCustom={addCustomBrowser}
                  onDeleteCustom={deleteCustomBrowser}
                  onNotify={notify}
                  onStateChanged={() => syncState(false)}
                />
              )}
              {view === 'profiles' && (
                <ProfilesView
                  onNavigate={setView}
                  onNotify={notify}
                  onStateChanged={() => syncState(false)}
                />
              )}
              {view === 'extensions' && (
                <ExtensionsView onNotify={notify} />
              )}
              {view === 'rpa' && (
                <RpaView
                  recordings={store.rpaRecordings}
                  groups={store.rpaGroups ?? ['General', 'QA Testing', 'Data Capture']}
                  logs={store.logs}
                  onSaveProcess={saveRpaProcess}
                  onDeleteProcess={deleteRpaRecording}
                  onCreateGroup={createRpaGroup}
                  onNavigate={setView}
                  onNotify={notify}
                  onStateChanged={() => syncState(false)}
                />
              )}
              {view === 'schedule' && (
                <ScheduleView
                  schedules={store.schedules}
                  logs={store.logs}
                  onCreate={createSchedule}
                  onToggle={toggleSchedule}
                  onDelete={deleteSchedule}
                  onNotify={notify}
                />
              )}
              {view === 'logs' && (
                <LogsView logs={store.logs} onClear={clearLogs} onNotify={notify} />
              )}
              {view === 'help' && <HelpView />}
            </>
          )}
        </main>
      </div>

      {/* Internal Links Modal */}
      {store && (
        <InternalLinksModal
          open={internalLinksOpen}
          onClose={() => setInternalLinksOpen(false)}
          value={store.internalLinks}
          onSave={saveInternalLinks}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium shadow-lg flex items-center gap-2 ${
              t.tone === 'success'
                ? 'bg-emerald-600 text-white border-emerald-700'
                : t.tone === 'error'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-slate-900 text-slate-100 border-slate-700'
            }`}
          >
            {t.tone === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
