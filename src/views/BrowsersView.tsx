import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Cookie,
  Download,
  Edit2,
  Grid,
  List,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AccessibilityAuditResult,
  BrowserCommandRecord,
  BrowserCommandType,
  BrowserDashboardSummary,
  BrowserProfile,
  CookieEntry,
  CustomBrowser,
  DetectedBrowserInfo,
  ManagedBrowserId,
  ProxyRecord,
} from '../../shared/types.ts';
import { BROWSER_CATALOG } from '../../shared/catalogs.ts';
import { apiFetch, formatBytes } from '../lib/api.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  KpiCard,
  Modal,
  Panel,
  PanelHeader,
  SectionIntro,
  SelectInput,
  TextInput,
} from '../components/ui.tsx';

type BrowserTab = 'launcher' | 'commands' | 'sessions' | 'library';

const COMMAND_OPTIONS: { id: BrowserCommandType; label: string; hint: string }[] = [
  { id: 'OPEN_URL', label: 'OPEN_URL', hint: 'Navigate active page to a public http(s) URL' },
  { id: 'GET_PAGE_TITLE', label: 'GET_PAGE_TITLE', hint: 'Read document.title' },
  { id: 'GET_PAGE_URL', label: 'GET_PAGE_URL', hint: 'Read current page URL' },
  { id: 'TAKE_SCREENSHOT', label: 'TAKE_SCREENSHOT', hint: 'Capture live PNG screenshot' },
  { id: 'SCROLL_PAGE', label: 'SCROLL_PAGE', hint: 'Scroll vertically by delta pixels' },
  { id: 'CLICK_ELEMENT', label: 'CLICK_ELEMENT', hint: 'Click first element matching CSS selector' },
  { id: 'TYPE_TEXT', label: 'TYPE_TEXT', hint: 'Fill input/textarea matching CSS selector' },
  { id: 'SELECT_OPTION', label: 'SELECT_OPTION', hint: 'Select option value in <select> element' },
  { id: 'WAIT_FOR_ELEMENT', label: 'WAIT_FOR_ELEMENT', hint: 'Wait until CSS selector becomes visible' },
  { id: 'CLOSE_BROWSER', label: 'CLOSE_BROWSER', hint: 'Stop and close active profile browser' },
];

export function BrowsersView({
  installedIds,
  customBrowsers,
  onToggleInstalled,
  onAddCustom,
  onDeleteCustom,
  onNotify,
  onStateChanged,
}: {
  installedIds: string[];
  customBrowsers: CustomBrowser[];
  onToggleInstalled: (id: string, installed: boolean) => Promise<void>;
  onAddCustom: (payload: { name: string; engine: CustomBrowser['engine']; executablePath: string; website: string }) => Promise<void>;
  onDeleteCustom: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onStateChanged?: () => Promise<void>;
}) {
  const [tab, setTab] = useState<BrowserTab>('launcher');

  // Engine overview state
  const [detected, setDetected] = useState<DetectedBrowserInfo[]>([]);
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [summary, setSummary] = useState<BrowserDashboardSummary | null>(null);
  const [history, setHistory] = useState<BrowserCommandRecord[]>([]);
  const [loadingEngine, setLoadingEngine] = useState(true);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Profile selection & modal state
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<BrowserProfile | null>(null);
  const [profName, setProfName] = useState('');
  const [profBrowser, setProfBrowser] = useState<ManagedBrowserId>('chromium');
  const [profNotes, setProfNotes] = useState('');
  const [profProxyId, setProfProxyId] = useState<string>('');
  const [includeDeadProxies, setIncludeDeadProxies] = useState(false);
  const [launchUrl, setLaunchUrl] = useState('');
  const [launchMode, setLaunchMode] = useState<'headless' | 'visible'>('headless');
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);

  // Command Console state
  const [command, setCommand] = useState<BrowserCommandType>('OPEN_URL');
  const [cmdUrl, setCmdUrl] = useState('https://example.com');
  const [cmdSelector, setCmdSelector] = useState('');
  const [cmdText, setCmdText] = useState('');
  const [cmdValue, setCmdValue] = useState('');
  const [cmdScrollY, setCmdScrollY] = useState(600);
  const [cmdFullPage, setCmdFullPage] = useState(false);
  const [runningCmd, setRunningCmd] = useState(false);
  const [lastCmdResult, setLastCmdResult] = useState<{ record: BrowserCommandRecord; data?: Record<string, unknown> } | null>(null);
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [audit, setAudit] = useState<AccessibilityAuditResult | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);

  // Cookies state
  const [cookies, setCookies] = useState<CookieEntry[]>([]);
  const [cookieFilter, setCookieFilter] = useState('');
  const [clearDomain, setClearDomain] = useState('');
  const [loadingCookies, setLoadingCookies] = useState(false);
  const [cookieError, setCookieError] = useState<string | null>(null);

  // Existing Library catalog state (preserved)
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [engine, setEngine] = useState<CustomBrowser['engine']>('Chromium');
  const [executablePath, setExecutablePath] = useState('');
  const [website, setWebsite] = useState('');

  const loadOverview = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingEngine(true);
    try {
      const [data, proxyRes] = await Promise.all([
        apiFetch<{
          browsers: DetectedBrowserInfo[];
          profiles: BrowserProfile[];
          summary: BrowserDashboardSummary;
          history: BrowserCommandRecord[];
        }>('/api/browser-engine/overview'),
        apiFetch<{ proxies: ProxyRecord[] }>('/api/proxies').catch(() => ({ proxies: [] as ProxyRecord[] })),
      ]);
      setDetected(data.browsers);
      setProfiles(data.profiles);
      setProxies(proxyRes.proxies);
      setSummary(data.summary);
      setHistory(data.history);
      setEngineError(null);
      setSelectedProfileId((prev) => {
        if (prev && data.profiles.some((p) => p.id === prev)) return prev;
        const runningFirst = data.profiles.find((p) => p.running);
        return runningFirst?.id ?? data.profiles[0]?.id ?? '';
      });
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Unable to load browser engine status.');
    } finally {
      if (!quiet) setLoadingEngine(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId]
  );

  const loadCookies = useCallback(async (profileId: string) => {
    if (!profileId) return;
    setLoadingCookies(true);
    setCookieError(null);
    try {
      const res = await apiFetch<{ cookies: CookieEntry[] }>(`/api/browser-engine/profiles/${profileId}/cookies`);
      setCookies(res.cookies);
    } catch (err) {
      setCookies([]);
      setCookieError(err instanceof Error ? err.message : 'Unable to read cookies.');
    } finally {
      setLoadingCookies(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'sessions' && selectedProfile?.running) {
      void loadCookies(selectedProfile.id);
    }
  }, [tab, selectedProfile?.id, selectedProfile?.running, loadCookies]);

  const proxyById = useMemo(() => {
    const map = new Map<string, ProxyRecord>();
    for (const px of proxies) map.set(px.id, px);
    return map;
  }, [proxies]);

  const selectableProxies = useMemo(() => {
    const pool = includeDeadProxies ? proxies : proxies.filter((px) => px.status === 'working');
    const rank = (status: ProxyRecord['status']) =>
      status === 'working' ? 0 : status === 'untested' ? 1 : status === 'testing' ? 2 : 3;
    return [...pool].sort((a, b) => {
      const r = rank(a.status) - rank(b.status);
      if (r !== 0) return r;
      return (a.measuredLatencyMs ?? 99999) - (b.measuredLatencyMs ?? 99999);
    });
  }, [proxies, includeDeadProxies]);

  const openCreateProfile = () => {
    setEditingProfile(null);
    setProfName('');
    setProfBrowser(summary?.preferredBrowser ?? 'chromium');
    setProfNotes('');
    setProfProxyId('');
    setIncludeDeadProxies(false);
    setProfileModalOpen(true);
  };

  const openEditProfile = (p: BrowserProfile) => {
    setEditingProfile(p);
    setProfName(p.name);
    setProfBrowser(p.browserId);
    setProfNotes(p.notes);
    setProfProxyId(p.proxyId ?? '');
    const assigned = p.proxyId ? proxyById.get(p.proxyId) : undefined;
    setIncludeDeadProxies(Boolean(assigned && assigned.status !== 'working'));
    setProfileModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) {
      onNotify('Profile name is required.', 'error');
      return;
    }
    try {
      const payload = {
        name: profName.trim(),
        browserId: profBrowser,
        notes: profNotes.trim(),
        proxyId: profProxyId.trim() || null,
      };
      if (editingProfile) {
        await apiFetch(`/api/browser-engine/profiles/${editingProfile.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify('Profile updated.', 'success');
      } else {
        const created = await apiFetch<BrowserProfile>('/api/browser-engine/profiles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSelectedProfileId(created.id);
        onNotify(`Created profile "${created.name}".`, 'success');
      }
      setProfileModalOpen(false);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Profile operation failed.', 'error');
    }
  };

  const handleSetPreferred = async (browserId: ManagedBrowserId) => {
    try {
      await apiFetch('/api/browser-engine/preferred', {
        method: 'PUT',
        body: JSON.stringify({ browserId }),
      });
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
      onNotify(`Preferred browser set to ${browserId}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update preferred browser.', 'error');
    }
  };

  const handleLaunch = async (profileId: string) => {
    setBusyProfileId(profileId);
    try {
      await apiFetch(`/api/browser-engine/profiles/${profileId}/launch`, {
        method: 'POST',
        body: JSON.stringify({
          mode: launchMode,
          initialUrl: launchUrl.trim() || undefined,
        }),
      });
      setSelectedProfileId(profileId);
      onNotify('Browser launched successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Launch failed.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleStop = async (profileId: string) => {
    setBusyProfileId(profileId);
    try {
      await apiFetch(`/api/browser-engine/profiles/${profileId}/stop`, { method: 'POST' });
      onNotify('Browser stopped.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stop failed.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleRestart = async (profileId: string) => {
    setBusyProfileId(profileId);
    try {
      await apiFetch(`/api/browser-engine/profiles/${profileId}/restart`, {
        method: 'POST',
        body: JSON.stringify({ mode: launchMode }),
      });
      onNotify('Browser restarted.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restart failed.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleDeleteProfile = async (profile: BrowserProfile) => {
    setBusyProfileId(profile.id);
    try {
      await apiFetch(`/api/browser-engine/profiles/${profile.id}`, { method: 'DELETE' });
      onNotify(`Deleted profile "${profile.name}".`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleClearData = async (profile: BrowserProfile) => {
    setBusyProfileId(profile.id);
    try {
      await apiFetch(`/api/browser-engine/profiles/${profile.id}/clear-data`, { method: 'POST' });
      onNotify(`Cleared profile storage for "${profile.name}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not clear data.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleRunCommand = async () => {
    if (!selectedProfileId) {
      onNotify('Create and select a browser profile first.', 'error');
      return;
    }
    setRunningCmd(true);
    try {
      const res = await apiFetch<{
        record: BrowserCommandRecord;
        data?: Record<string, unknown>;
        screenshotBase64?: string;
      }>('/api/browser-engine/commands', {
        method: 'POST',
        body: JSON.stringify({
          profileId: selectedProfileId,
          command,
          url: command === 'OPEN_URL' ? cmdUrl.trim() : undefined,
          selector: ['CLICK_ELEMENT', 'TYPE_TEXT', 'SELECT_OPTION', 'WAIT_FOR_ELEMENT'].includes(command)
            ? cmdSelector.trim()
            : undefined,
          text: command === 'TYPE_TEXT' ? cmdText : undefined,
          value: command === 'SELECT_OPTION' ? cmdValue : undefined,
          scrollY: command === 'SCROLL_PAGE' ? Number(cmdScrollY) : undefined,
          fullPage: command === 'TAKE_SCREENSHOT' ? cmdFullPage : undefined,
        }),
      });
      setLastCmdResult({ record: res.record, data: res.data });
      if (res.screenshotBase64) {
        setScreenshotBase64(res.screenshotBase64);
      }
      onNotify(
        res.record.status === 'success' ? `${command}: ${res.record.resultSummary}` : `${command} failed: ${res.record.error}`,
        res.record.status === 'success' ? 'success' : 'error'
      );
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Command error.', 'error');
      await loadOverview(true);
    } finally {
      setRunningCmd(false);
    }
  };

  const handleRunAudit = async () => {
    if (!selectedProfileId) return;
    setRunningAudit(true);
    try {
      const result = await apiFetch<AccessibilityAuditResult>(
        `/api/browser-engine/profiles/${selectedProfileId}/audit`,
        { method: 'POST' }
      );
      setAudit(result);
      onNotify(`Audit complete: ${result.issues.length} findings.`, 'info');
      await loadOverview(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Audit failed.', 'error');
    } finally {
      setRunningAudit(false);
    }
  };

  const handleClearDomainCookies = async () => {
    if (!selectedProfileId || !clearDomain.trim()) {
      onNotify('Enter a domain substring to clear cookies.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ removed: number }>(
        `/api/browser-engine/profiles/${selectedProfileId}/cookies/clear`,
        {
          method: 'POST',
          body: JSON.stringify({ domain: clearDomain.trim() }),
        }
      );
      onNotify(`Removed ${res.removed} cookie(s) matching "${clearDomain.trim()}".`, 'success');
      setClearDomain('');
      await loadCookies(selectedProfileId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to clear cookies.', 'error');
    }
  };

  // Existing Library catalog computations
  const installedSet = useMemo(() => new Set(installedIds), [installedIds]);
  const allBrowsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = BROWSER_CATALOG.filter(
      (b) => !q || b.name.toLowerCase().includes(q) || b.engine.toLowerCase().includes(q)
    );
    const custom = customBrowsers.filter(
      (b) => !q || b.name.toLowerCase().includes(q) || b.engine.toLowerCase().includes(q)
    );
    return { base, custom };
  }, [search, customBrowsers]);

  const groups: { key: 'chromium_core' | 'chromium_based' | 'firefox_core' | 'firefox_based' | 'other'; title: string }[] = [
    { key: 'chromium_core', title: 'Chromium Core' },
    { key: 'chromium_based', title: 'Chromium Based' },
    { key: 'firefox_core', title: 'Firefox Core' },
    { key: 'firefox_based', title: 'Firefox Based' },
    { key: 'other', title: 'Other Engines' },
  ];

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Browser name is required.', 'error');
      return;
    }
    await onAddCustom({ name: name.trim(), engine, executablePath, website });
    setName('');
    setExecutablePath('');
    setWebsite('');
    setAddOpen(false);
    onNotify('Custom browser profile added.', 'success');
  };

  const filteredCookies = useMemo(() => {
    const q = cookieFilter.trim().toLowerCase();
    if (!q) return cookies;
    return cookies.filter((c) => c.domain.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  }, [cookies, cookieFilter]);

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Browser Engine & Library"
          description="Launch real Playwright-managed browsers, isolate persistent profiles, execute commands, run accessibility audits, and inspect live cookies."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void loadOverview(false)}>
                <RefreshCw className={`w-3.5 h-3.5 ${loadingEngine ? 'animate-spin' : ''}`} />
                Rescan Host
              </Button>
              <Button variant="primary" size="sm" onClick={openCreateProfile}>
                <Plus className="w-3.5 h-3.5" />
                New Profile
              </Button>
            </div>
          }
        />

        {/* Tabs */}
        <div className="flex items-center overflow-x-auto border-b border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'launcher', label: 'Launcher & Profiles' },
              { id: 'commands', label: 'Command Console & Audit' },
              { id: 'sessions', label: 'Sessions & Cookies' },
              { id: 'library', label: 'Engine Library' },
            ] as { id: BrowserTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Summary KPIs */}
        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Installed Browsers"
              value={`${summary.installedBrowsers} / 4`}
              subtext={summary.displayAvailable ? `Display ready (${summary.platform})` : `Headless host (${summary.platform})`}
              tone="accent"
            />
            <KpiCard
              label="Running Profiles"
              value={summary.runningProfiles}
              subtext={`${summary.stoppedProfiles} stopped · ${summary.activeBrowsers} engine(s)`}
              tone="success"
            />
            <KpiCard
              label="Failed Commands"
              value={summary.failedCommands}
              subtext={`${history.length} total recorded`}
              tone={summary.failedCommands > 0 ? 'warning' : 'default'}
            />
            <KpiCard
              label="Profile Storage"
              value={formatBytes(summary.totalStorageBytes)}
              subtext={`${summary.totalProfiles} isolated profile(s)`}
              tone="default"
            />
          </div>
        )}
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
      {engineError && (
        <div className="px-4 py-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
          {engineError}
        </div>
      )}

      {/* TAB 1: LAUNCHER & PROFILES */}
      {tab === 'launcher' && (
        <div className="space-y-5">
          {summary && !summary.displayAvailable && (
            <div className="px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 text-xs text-sky-900 dark:text-sky-200">
              <span className="font-semibold">Headless Linux host detected.</span>{' '}
              Playwright runs real isolated browser sessions in headless mode here. When run locally on Windows or macOS with a display server, visible browser windows launch natively.
            </div>
          )}

          {/* Detected Browsers */}
          <Panel>
            <PanelHeader
              title="Detected Browsers"
              subtitle="Live host executable scan across system and Playwright binary paths"
            />
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {detected.map((b) => {
                const isPref = summary?.preferredBrowser === b.id;
                return (
                  <div
                    key={b.id}
                    className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                      b.installed
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-emerald-950/10'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {b.name}
                          {isPref && (
                            <span className="ml-2 text-[11px] font-medium text-teal-600 dark:text-teal-400">
                              Preferred
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            b.installed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {b.installed ? `Installed (${b.source})` : 'Not found'}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                        {b.executablePath ?? 'No local executable path detected'}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {b.note}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={isPref ? 'secondary' : 'primary'}
                        onClick={() => void handleSetPreferred(b.id)}
                        disabled={isPref}
                      >
                        {isPref ? 'Default Browser' : 'Set Preferred'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* Launch Controls + Profiles */}
          <Panel>
            <PanelHeader
              title="Browser Profiles"
              subtitle="Isolated persistent directories with lockfile protection against concurrent access"
              action={
                <div className="flex items-center gap-2 flex-wrap">
                  <TextInput
                    placeholder="Initial URL (optional)"
                    value={launchUrl}
                    onChange={(e) => setLaunchUrl(e.target.value)}
                    className="w-52 h-8 text-xs"
                  />
                  <SelectInput
                    value={launchMode}
                    onChange={(e) => setLaunchMode(e.target.value as 'headless' | 'visible')}
                    className="w-28 h-8 text-xs"
                    aria-label="Launch mode"
                  >
                    <option value="headless">Headless</option>
                    <option value="visible">Visible</option>
                  </SelectInput>
                  <Button size="sm" variant="primary" onClick={openCreateProfile}>
                    <Plus className="w-3.5 h-3.5" />
                    New Profile
                  </Button>
                </div>
              }
            />
            {profiles.length === 0 ? (
              <EmptyState
                title="No browser profiles yet"
                description="Create an isolated profile bound to Chromium, Chrome, Edge, or Firefox to launch persistent sessions and run Playwright commands."
                action={
                  <Button variant="primary" onClick={openCreateProfile}>
                    <Plus className="w-4 h-4" />
                    Create First Profile
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {profiles.map((p) => {
                  const isBusy = busyProfileId === p.id;
                  const isSelected = selectedProfileId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedProfileId(p.id)}
                      className={`px-5 py-4 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-teal-50/40 dark:bg-teal-500/5'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/25'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {p.name}
                            </span>
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              {p.browserId}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                            <span
                              className={`text-xs font-medium ${
                                p.running ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {p.running ? `Running (${p.activeMode})` : 'Stopped'}
                            </span>
                            {p.locked && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                                <Lock className="w-3 h-3" />
                                Locked
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                            Dir: data/profiles/{p.storageDirName} · Size: {formatBytes(p.storageBytes)}
                            {p.lastUsedAt ? ` · Last used: ${new Date(p.lastUsedAt).toLocaleString()}` : ' · Never launched'}
                          </div>
                          {(() => {
                            const assignedProxy = p.proxyId ? proxyById.get(p.proxyId) : undefined;
                            if (p.activeProxyLabel) {
                              return (
                                <div className="mt-1 text-[11px] font-mono text-sky-700 dark:text-sky-400 truncate">
                                  Active proxy: {p.activeProxyLabel}
                                </div>
                              );
                            }
                            if (assignedProxy) {
                              return (
                                <div
                                  className={`mt-1 text-[11px] font-mono truncate ${
                                    assignedProxy.status === 'dead'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : assignedProxy.status === 'working'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  Assigned proxy: {assignedProxy.primaryProtocol.toUpperCase()} {assignedProxy.hostPort} · {assignedProxy.country || '—'} ({assignedProxy.status})
                                </div>
                              );
                            }
                            return null;
                          })()}
                          {p.currentUrl && p.running && (
                            <div className="mt-1 text-xs text-teal-700 dark:text-teal-300 font-mono truncate">
                              Active page: {p.currentUrl}{p.currentTitle ? ` — ${p.currentTitle}` : ''}
                            </div>
                          )}
                          {p.lastError && (
                            <div className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                              Last error: {p.lastError}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0" onClick={(e) => e.stopPropagation()}>
                          {p.running ? (
                            <>
                              <Button size="sm" variant="danger" onClick={() => void handleStop(p.id)} disabled={isBusy}>
                                <Square className="w-3 h-3 fill-current" />
                                Stop
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => void handleRestart(p.id)} disabled={isBusy}>
                                <RotateCcw className="w-3.5 h-3.5" />
                                Restart
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => {
                                  setSelectedProfileId(p.id);
                                  setTab('commands');
                                }}
                              >
                                <Terminal className="w-3.5 h-3.5" />
                                Commands
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" variant="success" onClick={() => void handleLaunch(p.id)} disabled={isBusy}>
                              <Play className="w-3 h-3 fill-current" />
                              {isBusy ? 'Launching...' : 'Launch'}
                            </Button>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => openEditProfile(p)} title="Edit profile">
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <a
                            href={`/api/browser-engine/profiles/${p.id}/backup`}
                            className="inline-flex items-center justify-center h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            title="Export profile backup JSON"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleClearData(p)}
                            disabled={p.running || isBusy}
                            title="Clear profile storage directory"
                          >
                            Wipe
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleDeleteProfile(p)}
                            disabled={isBusy}
                            title="Delete profile"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 2: COMMAND CONSOLE & AUDIT */}
      {tab === 'commands' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <Panel className="xl:col-span-6">
              <PanelHeader
                title="Playwright Command Runner"
                subtitle="Execute validated commands directly against a running browser profile"
              />
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel>Target Profile</FieldLabel>
                    <SelectInput
                      value={selectedProfileId}
                      onChange={(e) => setSelectedProfileId(e.target.value)}
                    >
                      <option value="">Select profile...</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.browserId}) — {p.running ? 'Running' : 'Stopped'}
                        </option>
                      ))}
                    </SelectInput>
                  </div>
                  <div>
                    <FieldLabel>Command</FieldLabel>
                    <SelectInput
                      value={command}
                      onChange={(e) => setCommand(e.target.value as BrowserCommandType)}
                    >
                      {COMMAND_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </SelectInput>
                  </div>
                </div>

                {command === 'OPEN_URL' && (
                  <div>
                    <FieldLabel>Destination URL (public http/https)</FieldLabel>
                    <TextInput value={cmdUrl} onChange={(e) => setCmdUrl(e.target.value)} placeholder="https://example.com" />
                  </div>
                )}

                {['CLICK_ELEMENT', 'TYPE_TEXT', 'SELECT_OPTION', 'WAIT_FOR_ELEMENT'].includes(command) && (
                  <div>
                    <FieldLabel>CSS Selector</FieldLabel>
                    <TextInput value={cmdSelector} onChange={(e) => setCmdSelector(e.target.value)} placeholder="e.g. a, #submit, input[name='q']" className="font-mono text-xs" />
                  </div>
                )}

                {command === 'TYPE_TEXT' && (
                  <div>
                    <FieldLabel>Text to Type</FieldLabel>
                    <TextInput value={cmdText} onChange={(e) => setCmdText(e.target.value)} placeholder="Enter text value..." />
                  </div>
                )}

                {command === 'SELECT_OPTION' && (
                  <div>
                    <FieldLabel>Option Value</FieldLabel>
                    <TextInput value={cmdValue} onChange={(e) => setCmdValue(e.target.value)} placeholder="Option value or label" />
                  </div>
                )}

                {command === 'SCROLL_PAGE' && (
                  <div>
                    <FieldLabel>Vertical Scroll Delta (px)</FieldLabel>
                    <TextInput type="number" value={cmdScrollY} onChange={(e) => setCmdScrollY(Number(e.target.value))} className="font-mono tabular-nums" />
                  </div>
                )}

                {command === 'TAKE_SCREENSHOT' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={cmdFullPage} onChange={(e) => setCmdFullPage(e.target.checked)} />
                    Capture full scrollable page
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    variant="primary"
                    onClick={() => void handleRunCommand()}
                    disabled={runningCmd || !selectedProfile?.running}
                  >
                    <Terminal className="w-4 h-4" />
                    {runningCmd ? 'Executing...' : 'Execute Command'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void handleRunAudit()}
                    disabled={runningAudit || !selectedProfile?.running}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {runningAudit ? 'Auditing...' : 'Audit Page'}
                  </Button>
                </div>

                {!selectedProfile?.running && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Launch the selected profile in the Launcher & Profiles tab before executing live commands.
                  </p>
                )}

                {lastCmdResult && (
                  <div className="p-3.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs space-y-1.5">
                    <div className={lastCmdResult.record.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      [{lastCmdResult.record.status.toUpperCase()}] {lastCmdResult.record.command} ({lastCmdResult.record.durationMs}ms)
                    </div>
                    <div>{lastCmdResult.record.error ?? lastCmdResult.record.resultSummary}</div>
                    {lastCmdResult.data && (
                      <pre className="text-[11px] text-slate-400 overflow-x-auto pt-1">
                        {JSON.stringify(lastCmdResult.data, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </Panel>

            <Panel className="xl:col-span-6">
              <PanelHeader
                title="Screenshot & Audit Output"
                subtitle="Live PNG capture and accessibility validation findings"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!selectedProfile?.running || runningCmd}
                    onClick={() => {
                      setCommand('TAKE_SCREENSHOT');
                      void apiFetch<{
                        record: BrowserCommandRecord;
                        screenshotBase64?: string;
                      }>('/api/browser-engine/commands', {
                        method: 'POST',
                        body: JSON.stringify({ profileId: selectedProfileId, command: 'TAKE_SCREENSHOT', fullPage: false }),
                      }).then(async (res) => {
                        if (res.screenshotBase64) setScreenshotBase64(res.screenshotBase64);
                        setLastCmdResult({ record: res.record });
                        await loadOverview(true);
                      });
                    }}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Quick Capture
                  </Button>
                }
              />
              <div className="p-5 space-y-4">
                {screenshotBase64 ? (
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
                    <img
                      src={`data:image/png;base64,${screenshotBase64}`}
                      alt="Captured page screenshot"
                      className="w-full h-auto max-h-[340px] object-contain"
                    />
                  </div>
                ) : (
                  <div className="h-44 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-500">
                    Run TAKE_SCREENSHOT or Quick Capture to preview the live rendered page.
                  </div>
                )}

                {audit && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">Accessibility & DOM Check</span>
                      <span className="font-mono text-slate-500">
                        {audit.issues.length} findings
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-[11px] font-mono tabular-nums">
                      {[
                        { l: 'H1', v: audit.h1Count },
                        { l: 'Headings', v: audit.headingCount },
                        { l: 'Forms', v: audit.formCount },
                        { l: 'Inputs', v: audit.inputCount },
                        { l: 'Links', v: audit.linkCount },
                        { l: 'Images', v: audit.imageCount },
                      ].map((m) => (
                        <div key={m.l} className="p-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{m.v}</div>
                          <div className="text-slate-500">{m.l}</div>
                        </div>
                      ))}
                    </div>
                    {audit.issues.length === 0 ? (
                      <div className="text-xs text-emerald-600 dark:text-emerald-400">
                        No automated accessibility issues flagged on this page.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {audit.issues.map((issue, idx) => (
                          <div
                            key={`${issue.rule}-${idx}`}
                            className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 text-xs"
                          >
                            <div className="min-w-0">
                              <span
                                className={`font-semibold uppercase mr-2 ${
                                  issue.severity === 'error'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : issue.severity === 'warning'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-sky-600 dark:text-sky-400'
                                }`}
                              >
                                {issue.severity}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300">{issue.message}</span>
                            </div>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">×{issue.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Panel>
          </div>

          {/* Command History */}
          <Panel>
            <PanelHeader title="Command Execution History" subtitle={`${history.length} recent command(s)`} />
            {history.length === 0 ? (
              <EmptyState title="No commands recorded" description="Run authorized browser commands to view execution timing and outcomes." />
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-4">Time</th>
                      <th className="py-2 px-3">Profile</th>
                      <th className="py-2 px-3">Command</th>
                      <th className="py-2 px-3">Result</th>
                      <th className="py-2 px-4 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {history.slice(0, 80).map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(h.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{h.profileName}</td>
                        <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-300">{h.command}</td>
                        <td className="py-2 px-3 max-w-md truncate">
                          <span className={h.status === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}>
                            {h.error ?? h.resultSummary}
                          </span>
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-500">{h.durationMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 3: SESSIONS & COOKIES */}
      {tab === 'sessions' && (
        <div className="space-y-5">
          <Panel>
            <PanelHeader
              title="Cookie & Session Inspector"
              subtitle="Inspect genuine cookies issued during active website sessions and clear per-domain storage"
              action={
                <div className="flex items-center gap-2 flex-wrap">
                  <SelectInput
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="w-56 h-8 text-xs"
                  >
                    <option value="">Select profile...</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.running ? 'Running' : 'Stopped'}
                      </option>
                    ))}
                  </SelectInput>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadCookies(selectedProfileId)}
                    disabled={!selectedProfile?.running || loadingCookies}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingCookies ? 'animate-spin' : ''}`} />
                    Refresh Cookies
                  </Button>
                </div>
              }
            />
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <TextInput
                    placeholder="Filter cookies..."
                    value={cookieFilter}
                    onChange={(e) => setCookieFilter(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <TextInput
                    placeholder="Domain to clear (e.g. example.com)"
                    value={clearDomain}
                    onChange={(e) => setClearDomain(e.target.value)}
                    className="w-56 h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void handleClearDomainCookies()}
                    disabled={!selectedProfile?.running}
                  >
                    Clear Site Cookies
                  </Button>
                </div>
              </div>

              {cookieError ? (
                <div className="text-xs text-amber-600 dark:text-amber-400">{cookieError}</div>
              ) : filteredCookies.length === 0 ? (
                <EmptyState
                  title="No cookies in this session"
                  description={
                    selectedProfile?.running
                      ? 'Navigate to a website with OPEN_URL to inspect cookies genuinely issued by that site.'
                      : 'Launch a profile and visit a website to inspect its active session cookies.'
                  }
                />
              ) : (
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Domain</th>
                        <th className="py-2 px-3">Path</th>
                        <th className="py-2 px-3">Expires</th>
                        <th className="py-2 px-3">Flags</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {filteredCookies.map((c, idx) => (
                        <tr key={`${c.name}-${c.domain}-${idx}`}>
                          <td className="py-2 px-3 font-mono font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <Cookie className="w-3 h-3 text-slate-400 shrink-0" />
                            {c.name}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">{c.domain}</td>
                          <td className="py-2 px-3 font-mono text-slate-500">{c.path}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">{c.expiresLabel}</td>
                          <td className="py-2 px-3 text-slate-500">
                            {[c.httpOnly ? 'HttpOnly' : '', c.secure ? 'Secure' : '', c.sameSite].filter(Boolean).join(' · ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Panel>

        </div>
      )}

      {/* TAB 4: EXISTING ENGINE LIBRARY (PRESERVED) */}
      {tab === 'library' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <TextInput
                placeholder="Search browsers..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
            <Button variant="success" size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Add Custom
            </Button>
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 ml-auto">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`h-8 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`h-8 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                List
              </button>
            </div>
          </div>

          {allBrowsers.custom.length > 0 && (
            <Panel>
              <PanelHeader title="Custom Profiles" subtitle={`${allBrowsers.custom.length} added`} />
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {allBrowsers.custom.map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/30 dark:bg-emerald-950/15 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{b.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{b.engine} · Custom</div>
                      {b.executablePath && (
                        <div className="text-[11px] font-mono text-slate-500 mt-1 truncate">{b.executablePath}</div>
                      )}
                    </div>
                    <Button size="sm" variant="danger" onClick={() => void onDeleteCustom(b.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {groups.map((grp) => {
            const items = allBrowsers.base.filter((b) => b.category === grp.key);
            if (items.length === 0) return null;
            return (
              <Panel key={grp.key}>
                <PanelHeader title={grp.title} subtitle={`${items.length} browsers`} />
                {viewMode === 'grid' ? (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {items.map((b) => {
                      const installed = installedSet.has(b.id);
                      return (
                        <div
                          key={b.id}
                          className={`p-4 rounded-lg border flex flex-col items-center text-center transition-colors ${
                            installed
                              ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/30 dark:bg-emerald-950/15'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-xs font-bold font-mono tracking-tight"
                            style={{ backgroundColor: b.accent }}
                          >
                            {b.shortCode}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-2.5 truncate w-full">
                            {b.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                            {b.engine} · {b.sizeLabel}
                          </div>
                          <div className="mt-3 w-full">
                            <Button
                              size="sm"
                              variant={installed ? 'secondary' : 'primary'}
                              className="w-full"
                              onClick={() => void onToggleInstalled(b.id, !installed)}
                            >
                              {installed ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  Active
                                </>
                              ) : (
                                'Enable'
                              )}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {items.map((b) => {
                      const installed = installedSet.has(b.id);
                      return (
                        <div key={b.id} className="flex items-center justify-between gap-4 px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-[10px] font-bold font-mono shrink-0"
                              style={{ backgroundColor: b.accent }}
                            >
                              {b.shortCode}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{b.name}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">{b.engine} · {b.sizeLabel}</div>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant={installed ? 'secondary' : 'primary'}
                            onClick={() => void onToggleInstalled(b.id, !installed)}
                          >
                            {installed ? 'Active' : 'Enable'}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
      </div>

      {/* Create/Edit Profile Modal */}
      <Modal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title={editingProfile ? 'Edit Browser Profile' : 'Create Browser Profile'}
        subtitle="Each profile receives an isolated persistent directory under data/profiles/."
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <FieldLabel>Profile Name</FieldLabel>
            <TextInput
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              placeholder="e.g. QA Checkout Profile"
              required
            />
          </div>
          <div>
            <FieldLabel>Assigned Browser</FieldLabel>
            <SelectInput
              value={profBrowser}
              onChange={(e) => setProfBrowser(e.target.value as ManagedBrowserId)}
              disabled={Boolean(editingProfile?.running)}
            >
              <option value="chromium">Chromium</option>
              <option value="chrome">Google Chrome</option>
              <option value="edge">Microsoft Edge</option>
              <option value="firefox">Firefox</option>
            </SelectInput>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <FieldLabel>Assigned Proxy (optional)</FieldLabel>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDeadProxies}
                  onChange={(e) => setIncludeDeadProxies(e.target.checked)}
                />
                Include dead &amp; untested
              </label>
            </div>
            <SelectInput
              value={profProxyId}
              onChange={(e) => setProfProxyId(e.target.value)}
            >
              <option value="">Direct connection (no proxy)</option>
              {selectableProxies.map((px) => (
                <option key={px.id} value={px.id}>
                  [{px.status.toUpperCase()}] {px.primaryProtocol.toUpperCase()} {px.hostPort} · {px.country || '—'}
                  {px.measuredLatencyMs ? ` (${px.measuredLatencyMs}ms)` : ''}
                </option>
              ))}
            </SelectInput>
            {includeDeadProxies && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                Dead or untested proxies are shown. Launching with a dead proxy may fail to load websites.
              </p>
            )}
          </div>
          <div>
            <FieldLabel>Notes (optional)</FieldLabel>
            <TextInput
              value={profNotes}
              onChange={(e) => setProfNotes(e.target.value)}
              placeholder="Purpose or environment note"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setProfileModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">{editingProfile ? 'Save Changes' : 'Create Profile'}</Button>
          </div>
        </form>
      </Modal>

      {/* Add Custom Library Browser Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Custom Browser Profile">
        <form onSubmit={handleAddCustom} className="space-y-4">
          <div>
            <FieldLabel>Browser Name</FieldLabel>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Custom Chromium Build" required />
          </div>
          <div>
            <FieldLabel>Rendering Engine</FieldLabel>
            <SelectInput value={engine} onChange={(e) => setEngine(e.target.value as CustomBrowser['engine'])}>
              <option value="Chromium">Chromium</option>
              <option value="Firefox">Firefox</option>
              <option value="WebKit">WebKit</option>
              <option value="Other">Other</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Executable Path (optional)</FieldLabel>
            <TextInput value={executablePath} onChange={(e) => setExecutablePath(e.target.value)} placeholder="C:\Program Files\...\browser.exe" className="font-mono text-xs" />
          </div>
          <div>
            <FieldLabel>Homepage / Reference URL (optional)</FieldLabel>
            <TextInput value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Add Browser</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
