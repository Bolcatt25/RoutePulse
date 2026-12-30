import React, { useMemo, useState } from 'react';
import {
  Clock,
  Globe,
  Monitor,
  Play,
  Plus,
  Search,
  Share2,
  MapPin,
  Smartphone,
  Square,
  Trash2,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type {
  CampaignConfig,
  EngineStatus,
  LogEntry,
  NavView,
  ProxyRecord,
  SearchEngineItem,
  TrafficMode,
  VisitTimingConfig,
} from '../../shared/types.ts';
import { USER_AGENT_PRESETS } from '../../shared/catalogs.ts';
import { Button, FieldLabel, Panel, PanelHeader, SectionIntro, SelectInput, Switch, TextInput } from '../components/ui.tsx';
import { VisitTimingModal } from '../components/VisitTimingModal.tsx';

export function DashboardView({
  config,
  timing,
  searchEngines,
  proxies,
  logs,
  engine,
  onSaveConfig,
  onSaveTiming,
  onAddEngine,
  onToggleEngine,
  onRemoveEngine,
  onStartEngine,
  onStopEngine,
  onClearLogs,
  onNavigate,
  onNotify,
}: {
  config: CampaignConfig;
  timing: VisitTimingConfig;
  searchEngines: SearchEngineItem[];
  proxies: ProxyRecord[];
  logs: LogEntry[];
  engine: EngineStatus;
  onSaveConfig: (patch: Partial<CampaignConfig>) => Promise<void>;
  onSaveTiming: (next: VisitTimingConfig) => Promise<void>;
  onAddEngine: (name: string, url: string) => Promise<void>;
  onToggleEngine: (id: string, enabled: boolean) => Promise<void>;
  onRemoveEngine: (id: string) => Promise<void>;
  onStartEngine: () => Promise<void>;
  onStopEngine: () => Promise<void>;
  onClearLogs: () => Promise<void>;
  onNavigate: (view: NavView) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [timingOpen, setTimingOpen] = useState(false);
  const [newEngineName, setNewEngineName] = useState('');
  const [newEngineUrl, setNewEngineUrl] = useState('');
  const [starting, setStarting] = useState(false);

  const workingProxies = useMemo(() => proxies.filter((p) => p.status === 'working'), [proxies]);
  const avgWorkingLatency = useMemo(() => {
    const withMs = workingProxies.filter((p) => typeof p.measuredLatencyMs === 'number');
    if (withMs.length === 0) return null;
    return Math.round(withMs.reduce((acc, p) => acc + (p.measuredLatencyMs ?? 0), 0) / withMs.length);
  }, [workingProxies]);

  const modes: { id: TrafficMode; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'organic', label: 'Organic Search', desc: 'Route via search engine referrers', icon: <Search className="w-4 h-4" /> },
    { id: 'direct', label: 'Direct Traffic', desc: 'Direct navigation to target URL', icon: <ArrowRight className="w-4 h-4" /> },
    { id: 'referral', label: 'Referral Traffic', desc: 'External platform referral headers', icon: <Share2 className="w-4 h-4" /> },
    { id: 'maps', label: 'Google Maps Traffic', desc: 'Local business search sequence', icon: <MapPin className="w-4 h-4" /> },
  ];

  const handleStart = async () => {
    setStarting(true);
    try {
      await onStartEngine();
    } finally {
      setStarting(false);
    }
  };

  const handleAddSearchEngine = async () => {
    if (!newEngineName.trim() || !newEngineUrl.trim()) {
      onNotify('Enter both engine name and search URL.', 'error');
      return;
    }
    try {
      await onAddEngine(newEngineName.trim(), newEngineUrl.trim());
      setNewEngineName('');
      setNewEngineUrl('');
      onNotify('Search engine added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add search engine.', 'error');
    }
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[560px] flex flex-col overflow-hidden gap-3">
      {/* Pinned Top Header */}
      <div className="shrink-0">
        <SectionIntro
          title="Dashboard"
          description="Configure routing parameters, verify proxy pool readiness, and launch live traffic checks."
          actions={
            <>
              <button
                type="button"
                onClick={() => onNavigate('proxies')}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 font-mono tabular-nums"
              >
                <Globe className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                {workingProxies.length} working proxies{avgWorkingLatency ? ` · ${avgWorkingLatency}ms` : ''}
              </button>
            </>
          }
        />
      </div>

      {/* Inner Scrollable Section — stops strictly before Live Logs */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-4 overscroll-contain">
        {workingProxies.length === 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <span className="font-semibold">No validated working proxies in pool.</span>{' '}
              Scrape GeoNode and validate live connections so campaigns only route through working proxies.
            </div>
            <Button size="sm" variant="primary" onClick={() => onNavigate('proxies')}>
              Open Proxy Scraper
            </Button>
          </div>
        )}

        {/* 3-Column Workspace Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Column 1: Traffic Settings */}
        <Panel>
          <PanelHeader title="Traffic Settings" subtitle="Target destination, pacing, and concurrency" />
          <div className="p-5 space-y-4">
            <div>
              <FieldLabel htmlFor="dash-url">Website URL</FieldLabel>
              <TextInput
                id="dash-url"
                placeholder="https://example.com"
                value={config.targetUrl}
                onChange={(e) => void onSaveConfig({ targetUrl: e.target.value })}
              />
            </div>

            {(config.trafficMode === 'organic' || config.trafficMode === 'referral') && (
              <div>
                <FieldLabel htmlFor="dash-keywords">Keywords (one per line)</FieldLabel>
                <textarea
                  id="dash-keywords"
                  rows={3}
                  placeholder={'best running shoes\nbuy sneakers online\nnike shoes sale'}
                  value={(config.keywords ?? []).join('\n')}
                  onChange={(e) =>
                    void onSaveConfig({
                      keywords: e.target.value.split(/\r?\n/).slice(0, 200),
                    })
                  }
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition-colors resize-y"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="dash-sessions">Number of Sessions</FieldLabel>
                <TextInput
                  id="dash-sessions"
                  type="number"
                  min={1}
                  max={100000}
                  value={config.sessions}
                  onChange={(e) => void onSaveConfig({ sessions: Math.max(1, Number(e.target.value) || 1) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor="dash-pages">Pages per Session</FieldLabel>
                <TextInput
                  id="dash-pages"
                  type="number"
                  min={1}
                  max={50}
                  value={config.pagesPerSession}
                  onChange={(e) => void onSaveConfig({ pagesPerSession: Math.max(1, Number(e.target.value) || 1) })}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <FieldLabel>Delay Time (seconds)</FieldLabel>
              <div className="flex items-center gap-2.5">
                <TextInput
                  type="number"
                  min={0}
                  max={600}
                  value={config.delayMinSec}
                  onChange={(e) => void onSaveConfig({ delayMinSec: Math.max(0, Number(e.target.value) || 0) })}
                  className="font-mono tabular-nums"
                />
                <span className="text-xs text-slate-400 shrink-0">to</span>
                <TextInput
                  type="number"
                  min={0}
                  max={600}
                  value={config.delayMaxSec}
                  onChange={(e) => void onSaveConfig({ delayMaxSec: Math.max(0, Number(e.target.value) || 0) })}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="dash-max">Max Visits</FieldLabel>
                <TextInput
                  id="dash-max"
                  type="number"
                  min={1}
                  value={config.maxVisits}
                  onChange={(e) => void onSaveConfig({ maxVisits: Math.max(1, Number(e.target.value) || 1) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor="dash-threads">Concurrent Threads</FieldLabel>
                <TextInput
                  id="dash-threads"
                  type="number"
                  min={1}
                  max={100}
                  value={config.threads}
                  onChange={(e) => void onSaveConfig({ threads: Math.max(1, Number(e.target.value) || 1) })}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <FieldLabel>Browser Mode</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                {(['visible', 'headless'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void onSaveConfig({ browserMode: m })}
                    className={`h-9 rounded-lg border text-xs font-medium capitalize transition-colors flex items-center justify-center gap-2 ${
                      config.browserMode === m
                        ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Panel>

        {/* Column 2: Traffic Mode + Device Settings */}
        <div className="space-y-5">
          <Panel>
            <PanelHeader title="Traffic Mode" subtitle="Choose referrer origin strategy" />
            <div className="p-4 space-y-2">
              {modes.map((m) => {
                const active = config.trafficMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void onSaveConfig({ trafficMode: m.id })}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 flex items-center justify-center ${
                          active ? 'border-teal-600 dark:border-teal-400' : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{m.label}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{m.desc}</div>
                      </div>
                    </div>
                    <span className={active ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}>{m.icon}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Device Settings" subtitle="Profile rotation & visit dwell timing" />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void onSaveConfig({ deviceType: 'desktop' })}
                  className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 transition-colors ${
                    config.deviceType === 'desktop'
                      ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => void onSaveConfig({ deviceType: 'mobile' })}
                  className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 transition-colors ${
                    config.deviceType === 'mobile'
                      ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mobile
                </button>
              </div>

              <div>
                <FieldLabel htmlFor="dash-ua">User-Agent Profile</FieldLabel>
                <SelectInput
                  id="dash-ua"
                  value={config.selectedUserAgent}
                  onChange={(e) => void onSaveConfig({ selectedUserAgent: e.target.value })}
                >
                  <option value="random">Random (Recommended)</option>
                  {USER_AGENT_PRESETS.filter((u) => u.device === config.deviceType).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </SelectInput>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Rotates automatically across active profiles in User Agents.
                </p>
              </div>

              <Button variant="primary" className="w-full" onClick={() => setTimingOpen(true)}>
                <Clock className="w-4 h-4" />
                Visit Time Control
              </Button>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Main {timing.mainPageSeconds}s · Internal {timing.internalLinkSeconds}s · Maps {timing.mapsLoadWaitSec}s/{timing.searchResultWaitSec}s/{timing.websiteLoadWaitSec}s
              </p>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                    Auto Loop
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {config.autoLoop ? 'Repeats until manually stopped' : 'Stops after target sessions finish'}
                  </div>
                </div>
                <Switch
                  checked={config.autoLoop}
                  onChange={(next) => void onSaveConfig({ autoLoop: next })}
                  label="Auto loop campaign"
                />
              </div>
            </div>
          </Panel>
        </div>

        {/* Column 3: Maps Settings + Search Engines */}
        <div className="space-y-5">
          <Panel>
            <PanelHeader title="Google Maps Settings" subtitle="Local listing lookup parameters" />
            <div className="p-5 space-y-3.5">
              <div>
                <FieldLabel htmlFor="maps-name">Business / Restaurant Name</FieldLabel>
                <TextInput
                  id="maps-name"
                  placeholder="e.g. Harbor Street Coffee"
                  value={config.mapsBusinessName}
                  onChange={(e) => void onSaveConfig({ mapsBusinessName: e.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="maps-url">Business Website URL</FieldLabel>
                <TextInput
                  id="maps-url"
                  placeholder="https://business-site.com"
                  value={config.mapsBusinessUrl}
                  onChange={(e) => void onSaveConfig({ mapsBusinessUrl: e.target.value })}
                />
              </div>
              <button
                type="button"
                onClick={() => setTimingOpen(true)}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:border-teal-500/50 transition-colors"
              >
                Maps wait timings and retry intervals are configured in <span className="font-semibold text-teal-600 dark:text-teal-400">Visit Time Control</span>.
              </button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Search Engines"
              subtitle={`${searchEngines.length} configured`}
            />
            <div className="p-5 space-y-3.5">
              <div>
                <FieldLabel htmlFor="primary-se">Primary Search Engine</FieldLabel>
                <SelectInput
                  id="primary-se"
                  value={config.primarySearchEngine}
                  onChange={(e) => void onSaveConfig({ primarySearchEngine: e.target.value })}
                >
                  {searchEngines.map((se) => (
                    <option key={se.id} value={se.id}>
                      {se.name}
                    </option>
                  ))}
                </SelectInput>
              </div>

              <div className="space-y-1.5">
                {searchEngines.map((se) => (
                  <div
                    key={se.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40"
                  >
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={se.enabled}
                        onChange={(e) => void onToggleEngine(se.id, e.target.checked)}
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {se.name}
                      </span>
                    </label>
                    {!se.isDefault && (
                      <button
                        type="button"
                        onClick={() => void onRemoveEngine(se.id)}
                        className="text-xs text-slate-400 hover:text-rose-500 p-1"
                        aria-label={`Remove ${se.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <FieldLabel>Add Custom Search Engine</FieldLabel>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <TextInput
                    placeholder="Engine name"
                    value={newEngineName}
                    onChange={(e) => setNewEngineName(e.target.value)}
                  />
                  <TextInput
                    placeholder="https://.../?q={query}"
                    value={newEngineUrl}
                    onChange={(e) => setNewEngineUrl(e.target.value)}
                  />
                </div>
                <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={handleAddSearchEngine}>
                  <Plus className="w-3.5 h-3.5" />
                  Add Engine
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      </div>
      </div>

      {/* Pinned Bottom Section: Live Logs & Sticky Campaign Controls */}
      <div className="shrink-0 space-y-3">
        <div className="grid grid-cols-1 gap-3">
          {/* Live Logs */}
          <Panel className="flex flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/80">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Live Logs</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {engine.running
                    ? `Running "${engine.activeCampaignName}" · ${engine.successfulRequests} ok · ${engine.failedRequests} failed`
                    : `${logs.length} recorded events`}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button size="sm" variant="ghost" onClick={() => onNavigate('logs')}>
                  View All
                </Button>
                <Button size="sm" variant="ghost" onClick={onClearLogs}>
                  Clear
                </Button>
              </div>
            </div>
            <div className="p-2.5">
              <div className="h-[68px] overflow-y-auto overscroll-contain rounded-lg bg-slate-950 text-slate-200 px-3 py-2 font-mono text-[11px] leading-5">
                {logs.length === 0 ? (
                  <div className="text-slate-500">No log entries yet. Start a scrape or campaign run.</div>
                ) : (
                  logs.slice(-40).reverse().map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2 truncate">
                      <span className="text-slate-500 shrink-0 tabular-nums">[{entry.timestamp}]</span>
                      <span
                        className={`shrink-0 w-14 font-semibold ${
                          entry.level === 'SUCCESS'
                            ? 'text-emerald-400'
                            : entry.level === 'WARNING'
                              ? 'text-amber-400'
                              : entry.level === 'ERROR'
                                ? 'text-rose-400'
                                : 'text-sky-400'
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="text-slate-400 shrink-0">{entry.source}:</span>
                      <span className="text-slate-200 truncate">{entry.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </Panel>
        </div>

        {/* Sticky Campaign Action Bar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-2.5 flex flex-wrap items-center gap-3">
          <Button
            variant="success"
            onClick={handleStart}
            disabled={engine.running || starting}
            className="px-6"
          >
            <Play className="w-4 h-4 fill-current" />
            {starting ? 'Starting...' : 'Start Campaign'}
          </Button>
          <Button
            variant="danger"
            onClick={onStopEngine}
            disabled={!engine.running}
            className="px-6"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Campaign
          </Button>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums ml-auto">
            {engine.running
              ? `Active · ${engine.totalVisitsThisRun} requests dispatched${engine.lastProxyUsed ? ` · Last proxy ${engine.lastProxyUsed}` : ''}`
              : `${workingProxies.length} working proxies · ${config.sessions} sessions · ${config.threads} threads`}
          </span>
        </div>
      </div>

      <VisitTimingModal
        open={timingOpen}
        onClose={() => setTimingOpen(false)}
        value={timing}
        onSave={onSaveTiming}
      />
    </div>
  );
}
