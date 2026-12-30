import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Eraser,
  FolderOpen,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Square,
  Trash2,
  Workflow,
} from 'lucide-react';
import type {
  BrowserCommandRecord,
  BrowserDashboardSummary,
  BrowserProfile,
  DetectedBrowserInfo,
  ExtensionRecord,
  ManagedBrowserId,
  NavView,
  ProfileOs,
  ProxyRecord,
} from '../../shared/types.ts';
import { apiFetch, formatBytes } from '../lib/api.ts';
import {
  Button,
  EmptyState,
  KpiCard,
  Panel,
  SectionIntro,
  SelectInput,
  TextInput,
} from '../components/ui.tsx';
import { ProfileEditor, type ProfileEditorPayload } from '../components/ProfileEditor.tsx';

interface BrowserOverviewPayload {
  browsers: DetectedBrowserInfo[];
  profiles: BrowserProfile[];
  summary: BrowserDashboardSummary;
  history: BrowserCommandRecord[];
}

const BROWSER_LABELS: Record<ManagedBrowserId, string> = {
  chromium: 'Chromium',
  chrome: 'Google Chrome',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
};

const OS_LABELS: Record<ProfileOs, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
};

export function ProfilesView({
  onNavigate,
  onNotify,
  onStateChanged,
}: {
  onNavigate: (view: NavView) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onStateChanged?: () => Promise<void> | void;
}) {
  const [browsers, setBrowsers] = useState<DetectedBrowserInfo[]>([]);
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [groups, setGroups] = useState<string[]>(['Ungrouped', 'QA Testing', 'Research', 'Staging']);
  const [teamExtensions, setTeamExtensions] = useState<ExtensionRecord[]>([]);
  const [summary, setSummary] = useState<BrowserDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);

  // Filters & launch controls
  const [search, setSearch] = useState('');
  const [browserFilter, setBrowserFilter] = useState<'all' | ManagedBrowserId>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'stopped'>('all');
  const [launchMode, setLaunchMode] = useState<'headless' | 'visible'>('headless');
  const [launchUrl, setLaunchUrl] = useState('');

  // Create / Edit full-view tabbed editor
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<BrowserProfile | null>(null);
  const [saving, setSaving] = useState(false);

  const loadOverview = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [data, proxyRes, groupRes, extRes] = await Promise.all([
        apiFetch<BrowserOverviewPayload>('/api/browser-engine/overview'),
        apiFetch<{ proxies: ProxyRecord[] }>('/api/proxies').catch(() => ({ proxies: [] as ProxyRecord[] })),
        apiFetch<{ groups: string[] }>('/api/browser-engine/groups').catch(() => ({ groups: ['Ungrouped'] })),
        apiFetch<{ team: ExtensionRecord[] }>('/api/extensions').catch(() => ({ team: [] as ExtensionRecord[] })),
      ]);
      setBrowsers(data.browsers);
      setProfiles(data.profiles);
      setProxies(proxyRes.proxies);
      if (groupRes.groups?.length) setGroups(groupRes.groups);
      setTeamExtensions(extRes.team ?? []);
      setSummary(data.summary);
      setError(null);
      if (data.summary.displayAvailable === false) {
        setLaunchMode('headless');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load browser profiles.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const allGroups = useMemo(() => {
    const set = new Set<string>(groups);
    for (const p of profiles) {
      if (p.group) set.add(p.group);
    }
    return Array.from(set);
  }, [groups, profiles]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (browserFilter !== 'all' && p.browserId !== browserFilter) return false;
      if (groupFilter !== 'all' && (p.group || 'Ungrouped') !== groupFilter) return false;
      if (statusFilter === 'running' && !p.running) return false;
      if (statusFilter === 'stopped' && p.running) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        p.storageDirName.toLowerCase().includes(q) ||
        (p.group ?? '').toLowerCase().includes(q) ||
        (p.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        BROWSER_LABELS[p.browserId].toLowerCase().includes(q)
      );
    });
  }, [profiles, search, browserFilter, groupFilter, statusFilter]);

  const proxyById = useMemo(() => {
    const map = new Map<string, ProxyRecord>();
    for (const p of proxies) map.set(p.id, p);
    return map;
  }, [proxies]);

  const openCreate = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (profile: BrowserProfile) => {
    setEditing(profile);
    setEditorOpen(true);
  };

  const handleAddGroup = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const res = await apiFetch<{ groups: string[] }>('/api/browser-engine/groups', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setGroups(res.groups);
      onNotify(`Added group "${trimmed}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add group.', 'error');
    }
  };

  const handleSaveProfile = async (payload: ProfileEditorPayload) => {
    if (!payload.name.trim()) {
      onNotify('Profile name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const cleanName = payload.name.trim();
      const body = { ...payload, name: cleanName };
      if (editing) {
        await apiFetch(`/api/browser-engine/profiles/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        onNotify(`Updated profile "${cleanName}".`, 'success');
      } else {
        const created = await apiFetch<BrowserProfile>('/api/browser-engine/profiles', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        onNotify(`Created profile "${created.name}".`, 'success');
      }
      setEditorOpen(false);
      setEditing(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const runProfileAction = async (
    profile: BrowserProfile,
    action: () => Promise<void>,
    successMessage: string
  ) => {
    setBusyProfileId(profile.id);
    try {
      await action();
      onNotify(successMessage, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Profile action failed.', 'error');
    } finally {
      setBusyProfileId(null);
      await loadOverview(true);
      if (onStateChanged) await onStateChanged();
    }
  };

  const handleLaunch = (profile: BrowserProfile) =>
    runProfileAction(
      profile,
      async () => {
        await apiFetch(`/api/browser-engine/profiles/${profile.id}/launch`, {
          method: 'POST',
          body: JSON.stringify({
            mode: launchMode,
            initialUrl: launchUrl.trim() || undefined,
          }),
        });
      },
      `Launched "${profile.name}" in ${launchMode} mode.`
    );

  const handleStop = (profile: BrowserProfile) =>
    runProfileAction(
      profile,
      async () => {
        await apiFetch(`/api/browser-engine/profiles/${profile.id}/stop`, { method: 'POST' });
      },
      `Stopped "${profile.name}".`
    );

  const handleRestart = (profile: BrowserProfile) =>
    runProfileAction(
      profile,
      async () => {
        await apiFetch(`/api/browser-engine/profiles/${profile.id}/restart`, {
          method: 'POST',
          body: JSON.stringify({
            mode: launchMode,
            initialUrl: launchUrl.trim() || undefined,
          }),
        });
      },
      `Restarted "${profile.name}".`
    );

  const handleClearData = (profile: BrowserProfile) =>
    runProfileAction(
      profile,
      async () => {
        await apiFetch(`/api/browser-engine/profiles/${profile.id}/clear-data`, { method: 'POST' });
      },
      `Cleared stored data for "${profile.name}".`
    );

  const handleDelete = (profile: BrowserProfile) =>
    runProfileAction(
      profile,
      async () => {
        await apiFetch(`/api/browser-engine/profiles/${profile.id}`, { method: 'DELETE' });
      },
      `Deleted profile "${profile.name}".`
    );

  if (editorOpen) {
    return (
      <div className="space-y-4">
        <SectionIntro
          title={editing ? `Edit Profile — ${editing.name}` : 'New Browser Profile'}
          description="Configure browser engine, OS profile, proxy mode, startup tabs, fingerprint options, and extensions."
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditorOpen(false);
                setEditing(null);
              }}
            >
              Back to Profiles
            </Button>
          }
        />
        <ProfileEditor
          key={editing?.id ?? 'new'}
          editing={editing}
          browsers={browsers}
          proxies={proxies}
          groups={allGroups}
          teamExtensions={teamExtensions}
          saving={saving}
          onAddGroup={handleAddGroup}
          onSave={handleSaveProfile}
          onCancel={() => {
            setEditorOpen(false);
            setEditing(null);
          }}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Profiles"
          description="Create, launch, isolate, back up, and manage persistent browser profile directories for testing and RPA workflows."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void loadOverview(false)}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Rescan Host
              </Button>
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" />
                New Profile
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Profiles"
            value={summary?.totalProfiles ?? profiles.length}
            subtext={`${summary?.installedBrowsers ?? 0} engine(s) detected`}
            tone="accent"
          />
          <KpiCard
            label="Running"
            value={summary?.runningProfiles ?? profiles.filter((p) => p.running).length}
            subtext={summary?.displayAvailable ? 'GUI display ready' : 'Headless host'}
            tone="success"
          />
          <KpiCard
            label="Stopped"
            value={summary?.stoppedProfiles ?? profiles.filter((p) => !p.running).length}
            subtext="Ready to launch"
          />
          <KpiCard
            label="Total Storage"
            value={formatBytes(summary?.totalStorageBytes ?? 0)}
            subtext="Isolated disk usage"
            tone="warning"
          />
        </div>

        {/* Search, Filter & Launch Bar */}
        <div className="flex flex-wrap items-center gap-2.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <TextInput
              placeholder="Search profiles, notes, or directory..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs"
            />
          </div>

          <SelectInput
            value={browserFilter}
            onChange={(e) => setBrowserFilter(e.target.value as 'all' | ManagedBrowserId)}
            className="w-36 h-8 text-xs"
            aria-label="Filter by browser"
          >
            <option value="all">All Browsers</option>
            <option value="chromium">Chromium</option>
            <option value="chrome">Google Chrome</option>
            <option value="edge">Microsoft Edge</option>
            <option value="firefox">Firefox</option>
          </SelectInput>

          <SelectInput
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="w-36 h-8 text-xs"
            aria-label="Filter by group"
          >
            <option value="all">All Groups</option>
            {allGroups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </SelectInput>

          <SelectInput
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'running' | 'stopped')}
            className="w-32 h-8 text-xs"
            aria-label="Filter by status"
          >
            <option value="all">All Status</option>
            <option value="running">Running</option>
            <option value="stopped">Stopped</option>
          </SelectInput>

          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <SelectInput
              value={launchMode}
              onChange={(e) => setLaunchMode(e.target.value as 'headless' | 'visible')}
              className="w-32 h-8 text-xs"
              aria-label="Launch mode"
            >
              <option value="headless">Headless</option>
              <option value="visible" disabled={summary ? !summary.displayAvailable : false}>
                Visible GUI
              </option>
            </SelectInput>
            <TextInput
              placeholder="Optional start URL (https://...)"
              value={launchUrl}
              onChange={(e) => setLaunchUrl(e.target.value)}
              className="w-52 h-8 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3 overscroll-contain">
        {error && (
          <div className="px-4 py-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {summary && !summary.displayAvailable && (
          <div className="px-4 py-2.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 text-xs text-sky-900 dark:text-sky-200">
            Headless host detected ({summary.platform}). Profiles launch real Playwright persistent contexts in headless mode here.
          </div>
        )}

        {loading && profiles.length === 0 ? (
          <Panel>
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading browser profiles...
            </div>
          </Panel>
        ) : filteredProfiles.length === 0 ? (
          <Panel>
            <EmptyState
              title={profiles.length === 0 ? 'No browser profiles yet' : 'No matching profiles'}
              description={
                profiles.length === 0
                  ? 'Create an isolated persistent profile to store cookies, local storage, and session history across launches.'
                  : 'Try adjusting your search or filter selections.'
              }
              action={
                profiles.length === 0 ? (
                  <Button variant="primary" size="sm" onClick={openCreate}>
                    <Plus className="w-3.5 h-3.5" />
                    Create First Profile
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setBrowserFilter('all');
                      setGroupFilter('all');
                      setStatusFilter('all');
                    }}
                  >
                    Clear Filters
                  </Button>
                )
              }
            />
          </Panel>
        ) : (
          filteredProfiles.map((profile) => {
            const busy = busyProfileId === profile.id;
            const browserInfo = browsers.find((b) => b.id === profile.browserId);
            return (
              <Panel key={profile.id}>
                <div className="p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {profile.name}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {BROWSER_LABELS[profile.browserId]}
                        </span>
                        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {OS_LABELS[profile.os ?? 'windows']}
                        </span>
                        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300">
                          {profile.group || 'Ungrouped'}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            profile.running
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          · {profile.running ? `Running (${profile.activeMode ?? 'headless'})` : 'Stopped'}
                        </span>
                        {profile.locked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            <Lock className="w-3 h-3" />
                            Locked
                          </span>
                        )}
                      </div>

                      {(profile.tags?.length ?? 0) > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {profile.tags!.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <FolderOpen className="w-3 h-3 shrink-0" />
                          data/profiles/{profile.storageDirName}
                        </span>
                        <span>Size: {formatBytes(profile.storageBytes)}</span>
                        <span>
                          Ext:{' '}
                          {profile.extensionMode === 'builtin'
                            ? 'Built-in only'
                            : profile.extensionMode === 'custom'
                              ? `Custom (${(profile.customExtensionIds?.length ?? 0) + 1})`
                              : 'Team'}
                        </span>
                        <span>Created: {new Date(profile.createdAt).toLocaleDateString()}</span>
                        <span>
                          Last used: {profile.lastUsedAt ? new Date(profile.lastUsedAt).toLocaleString() : 'Never'}
                        </span>
                      </div>

                      {(() => {
                        const assignedProxy = profile.proxyId ? proxyById.get(profile.proxyId) : undefined;
                        if (profile.activeProxyLabel) {
                          return (
                            <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                              Active proxy: {profile.activeProxyLabel}
                            </div>
                          );
                        }
                        if (profile.proxyMode === 'rotating') {
                          return (
                            <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                              Proxy mode: Rotating saved pool
                            </div>
                          );
                        }
                        if (profile.proxyMode === 'custom' && profile.customProxy?.host) {
                          return (
                            <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                              Custom proxy: {profile.customProxy.protocol.toUpperCase()} {profile.customProxy.host}:{profile.customProxy.port}
                            </div>
                          );
                        }
                        if (assignedProxy) {
                          return (
                            <div
                              className={`text-[11px] font-mono ${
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

                      {profile.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {profile.notes}
                        </p>
                      )}

                      {profile.currentUrl && (
                        <div className="text-[11px] font-mono text-teal-700 dark:text-teal-400 truncate">
                          Active tab: {profile.currentUrl}
                          {profile.currentTitle ? ` — ${profile.currentTitle}` : ''}
                        </div>
                      )}

                      {profile.lastError && (
                        <div className="text-xs text-rose-600 dark:text-rose-400">
                          Last error: {profile.lastError}
                        </div>
                      )}

                      {browserInfo && !browserInfo.installed && (
                        <div className="text-xs text-amber-600 dark:text-amber-400">
                          {browserInfo.name} is not currently detected on this host.
                        </div>
                      )}
                    </div>

                    {/* Profile Controls */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!profile.running ? (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => void handleLaunch(profile)}
                          disabled={busy}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Launch
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => void handleStop(profile)}
                            disabled={busy}
                          >
                            <Square className="w-3 h-3 fill-current" />
                            Stop
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleRestart(profile)}
                            disabled={busy}
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            Restart
                          </Button>
                        </>
                      )}

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openEdit(profile)}
                        disabled={busy}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </Button>

                      <a
                        href={`/api/browser-engine/profiles/${profile.id}/backup`}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Backup
                      </a>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleClearData(profile)}
                        disabled={busy || profile.running}
                        title={profile.running ? 'Stop profile before wiping storage' : 'Clear cookies and storage'}
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        Wipe
                      </Button>

                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleDelete(profile)}
                        disabled={busy}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </Button>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[11px] text-slate-400">
                      ID: {profile.id}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onNavigate('browsers')}
                        className="inline-flex items-center gap-1 font-medium text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        Commands & Cookies
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('rpa')}
                        className="inline-flex items-center gap-1 font-medium text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        <Workflow className="w-3.5 h-3.5" />
                        Use in RPA
                      </button>
                    </div>
                  </div>
                </div>
              </Panel>
            );
          })
        )}
      </div>
    </div>
  );
}
