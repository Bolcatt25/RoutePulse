import React, { useMemo, useState } from 'react';
import {
  Globe,
  Monitor,
  Plus,
  Puzzle,
  RefreshCw,
  Shuffle,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrowserProfile,
  DetectedBrowserInfo,
  ExtensionRecord,
  ManagedBrowserId,
  NavView,
  ProfileAdvancedConfig,
  ProfileCustomProxy,
  ProfileExtensionMode,
  ProfileFingerprintConfig,
  ProfileOs,
  ProfilePlatformAccount,
  ProfileProxyMode,
  ProxyProtocol,
  ProxyRecord,
} from '../../shared/types.ts';
import { USER_AGENT_PRESETS } from '../../shared/catalogs.ts';
import {
  createDefaultProfileFingerprint,
  generateRandomFingerprint,
} from '../../shared/extensionsCatalog.ts';
import { Button, FieldLabel, Panel, SelectInput, Switch, TextInput } from './ui.tsx';

export interface ProfileEditorPayload {
  name: string;
  browserId: ManagedBrowserId;
  notes: string;
  os: ProfileOs;
  userAgent: string;
  group: string;
  tags: string[];
  cookieImport: string;
  proxyMode: ProfileProxyMode;
  proxyId: string | null;
  customProxy: ProfileCustomProxy | null;
  platformTabs: string[];
  platformAccounts: ProfilePlatformAccount[];
  fingerprint: ProfileFingerprintConfig;
  extensionMode: ProfileExtensionMode;
  customExtensionIds: string[];
  advanced: ProfileAdvancedConfig;
}

type EditorTab = 'general' | 'proxy' | 'platform' | 'fingerprint' | 'advanced';

const BROWSER_LABELS: Record<ManagedBrowserId, string> = {
  chromium: 'Chromium',
  chrome: 'Google Chrome',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
};

const OS_OPTIONS: { id: ProfileOs; label: string }[] = [
  { id: 'windows', label: 'Windows' },
  { id: 'macos', label: 'macOS' },
  { id: 'linux', label: 'Linux' },
  { id: 'android', label: 'Android' },
  { id: 'ios', label: 'iOS' },
];

const RESOLUTION_OPTIONS = [
  { label: '1280 × 800', w: 1280, h: 800 },
  { label: '1280 × 720', w: 1280, h: 720 },
  { label: '1366 × 768', w: 1366, h: 768 },
  { label: '1440 × 900', w: 1440, h: 900 },
  { label: '1536 × 864', w: 1536, h: 864 },
  { label: '1920 × 1080', w: 1920, h: 1080 },
];

function SegmentedButtons<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-0.5 gap-0.5">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`px-3 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              active
                ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function FormRow({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-2 md:gap-4 items-start">
      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 md:pt-2.5 md:text-right">
        {required && <span className="text-rose-500 mr-1">*</span>}
        {label}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function OverviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[118px_1fr] gap-2 py-1.5 text-xs">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-slate-800 dark:text-slate-200 font-mono text-[11px] text-right break-words">
        {value}
      </span>
    </div>
  );
}

export function ProfileEditor({
  editing,
  browsers,
  proxies,
  groups,
  teamExtensions,
  saving,
  onAddGroup,
  onSave,
  onCancel,
  onNavigate,
}: {
  editing: BrowserProfile | null;
  browsers: DetectedBrowserInfo[];
  proxies: ProxyRecord[];
  groups: string[];
  teamExtensions: ExtensionRecord[];
  saving: boolean;
  onAddGroup: (name: string) => Promise<void>;
  onSave: (payload: ProfileEditorPayload) => Promise<void>;
  onCancel: () => void;
  onNavigate: (view: NavView) => void;
}) {
  const initialProxyMode: ProfileProxyMode =
    editing?.proxyMode ??
    (editing?.proxyId ? 'saved' : editing?.customProxy ? 'custom' : 'direct');

  const [activeTab, setActiveTab] = useState<EditorTab>('general');
  const [name, setName] = useState(editing?.name ?? '');
  const [browserId, setBrowserId] = useState<ManagedBrowserId>(editing?.browserId ?? 'chromium');
  const [os, setOs] = useState<ProfileOs>(editing?.os ?? 'windows');
  const [userAgent, setUserAgent] = useState(editing?.userAgent ?? USER_AGENT_PRESETS[0]?.ua ?? '');
  const [group, setGroup] = useState(editing?.group ?? 'Ungrouped');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [tagDraft, setTagDraft] = useState('');
  const [cookieImport, setCookieImport] = useState(editing?.cookieImport ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');

  const [proxyMode, setProxyMode] = useState<ProfileProxyMode>(initialProxyMode);
  const [proxyId, setProxyId] = useState(editing?.proxyId ?? '');
  const [includeDeadProxies, setIncludeDeadProxies] = useState(() => {
    if (!editing?.proxyId) return false;
    const assigned = proxies.find((p) => p.id === editing.proxyId);
    return Boolean(assigned && assigned.status !== 'working');
  });
  const [customProxy, setCustomProxy] = useState<ProfileCustomProxy>(
    editing?.customProxy ?? { protocol: 'http', host: '', port: 8080, username: '', password: '' }
  );

  const [tabsText, setTabsText] = useState((editing?.platformTabs ?? []).join('\n'));
  const [platformAccounts, setPlatformAccounts] = useState<ProfilePlatformAccount[]>(
    editing?.platformAccounts ?? []
  );
  const [acctLabel, setAcctLabel] = useState('');
  const [acctUrl, setAcctUrl] = useState('');

  const [fingerprint, setFingerprint] = useState<ProfileFingerprintConfig>(
    editing?.fingerprint ?? createDefaultProfileFingerprint()
  );

  const [extensionMode, setExtensionMode] = useState<ProfileExtensionMode>(editing?.extensionMode ?? 'team');
  const [customExtensionIds, setCustomExtensionIds] = useState<string[]>(editing?.customExtensionIds ?? []);
  const [advanced, setAdvanced] = useState<ProfileAdvancedConfig>(
    editing?.advanced ?? {
      dataSyncMode: 'global',
      browserSettingsMode: 'global',
      randomFingerprintOnLaunch: false,
    }
  );

  const availableProxies = useMemo(
    () => (includeDeadProxies ? proxies : proxies.filter((p) => p.status === 'working')),
    [proxies, includeDeadProxies]
  );

  const handleRandomUa = () => {
    const pick = USER_AGENT_PRESETS[Math.floor(Math.random() * USER_AGENT_PRESETS.length)];
    if (pick) setUserAgent(pick.ua);
  };

  const handleNewFingerprint = () => {
    setFingerprint((prev) => generateRandomFingerprint(prev));
    handleRandomUa();
  };

  const handleRandomProxy = () => {
    if (availableProxies.length === 0) return;
    const pick = availableProxies[Math.floor(Math.random() * availableProxies.length)];
    if (pick) setProxyId(pick.id);
  };

  const handleAddTag = () => {
    const clean = tagDraft.trim();
    if (!clean || tags.includes(clean)) {
      setTagDraft('');
      return;
    }
    setTags((prev) => [...prev, clean].slice(0, 20));
    setTagDraft('');
  };

  const handleAddGroupConfirm = async () => {
    const clean = newGroupName.trim();
    if (!clean) return;
    await onAddGroup(clean);
    setGroup(clean);
    setNewGroupName('');
    setShowNewGroup(false);
  };

  const handleAddAccount = () => {
    if (!acctLabel.trim() || !acctUrl.trim()) return;
    setPlatformAccounts((prev) => [
      ...prev,
      { id: `acct-${Date.now()}`, label: acctLabel.trim(), url: acctUrl.trim() },
    ]);
    setAcctLabel('');
    setAcctUrl('');
  };

  const handleToggleExt = (id: string) => {
    setCustomExtensionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    const payload: ProfileEditorPayload = {
      name: name.trim(),
      browserId,
      notes: notes.trim(),
      os,
      userAgent: userAgent.trim(),
      group: group || 'Ungrouped',
      tags,
      cookieImport: cookieImport.trim(),
      proxyMode,
      proxyId: proxyMode === 'saved' ? (proxyId || null) : null,
      customProxy:
        proxyMode === 'custom' && customProxy.host.trim()
          ? {
              ...customProxy,
              host: customProxy.host.trim(),
              port: Number(customProxy.port) || 8080,
            }
          : null,
      platformTabs: tabsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15),
      platformAccounts,
      fingerprint,
      extensionMode,
      customExtensionIds,
      advanced,
    };
    await onSave(payload);
  };

  const editorTabs: { id: EditorTab; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'proxy', label: 'Proxy' },
    { id: 'platform', label: 'Platform' },
    { id: 'fingerprint', label: 'Fingerprint' },
    { id: 'advanced', label: 'Advanced' },
  ];

  const timezoneLabel =
    fingerprint.timezoneMode === 'based_on_ip'
      ? 'Based on IP'
      : fingerprint.timezoneMode === 'real'
        ? 'Real'
        : fingerprint.customTimezone || 'UTC';

  const locationLabel =
    fingerprint.locationMode === 'block'
      ? 'Blocked'
      : fingerprint.locationMode === 'based_on_ip'
        ? `[${fingerprint.locationPermission === 'allow' ? 'Allow' : 'Ask'}] Based on IP`
        : `${fingerprint.customLat}, ${fingerprint.customLng}`;

  const languageLabel =
    fingerprint.languageMode === 'based_on_ip'
      ? 'Based on IP'
      : fingerprint.customLanguage || 'en-US';

  const activeExtensionCount =
    extensionMode === 'builtin'
      ? 1
      : extensionMode === 'custom'
        ? customExtensionIds.length + 1
        : teamExtensions.filter((e) => e.enabled).length;

  return (
    <div className="space-y-4">
      {/* Top Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-0">
        <div className="flex items-center gap-6 overflow-x-auto">
          {editorTabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative pb-3 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-teal-600 dark:bg-teal-400 rounded-full" />
                )}
              </button>
            );
          })}
        </div>

        <Button size="sm" variant="ghost" onClick={onCancel} className="mb-1.5">
          <X className="w-3.5 h-3.5" />
          Back to Profiles
        </Button>
      </div>

      {/* 2-Column Layout: Form + Sticky Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
        <Panel className="p-5 sm:p-6 space-y-5">
          {/* TAB: GENERAL */}
          {activeTab === 'general' && (
            <div className="space-y-5">
              <FormRow label="Name" required>
                <div className="relative">
                  <TextInput
                    maxLength={100}
                    placeholder="Optional: profile name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pr-16"
                  />
                  <span className="text-[11px] font-mono text-slate-400 absolute right-3 top-1/2 -translate-y-1/2">
                    {name.length} / 100
                  </span>
                </div>
              </FormRow>

              <FormRow label="Browser">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['chromium', 'chrome', 'edge', 'firefox'] as ManagedBrowserId[]).map((bid) => {
                    const info = browsers.find((b) => b.id === bid);
                    const active = browserId === bid;
                    const disabled = Boolean(editing?.running && editing.browserId !== bid);
                    return (
                      <button
                        key={bid}
                        type="button"
                        disabled={disabled}
                        onClick={() => setBrowserId(bid)}
                        className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-teal-600 bg-teal-50/70 text-teal-800 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <Monitor className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{BROWSER_LABELS[bid]}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {info?.installed ? 'Installed' : 'Not installed'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </FormRow>

              <FormRow label="OS">
                <SegmentedButtons options={OS_OPTIONS} value={os} onChange={setOs} />
              </FormRow>

              <FormRow label="User-Agent">
                <div className="flex items-center gap-2">
                  <TextInput
                    placeholder="Mozilla/5.0 ..."
                    value={userAgent}
                    onChange={(e) => setUserAgent(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleRandomUa}
                    title="Randomize User-Agent"
                    className="shrink-0"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </FormRow>

              <FormRow label="Group" required>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <SelectInput
                      value={group}
                      onChange={(e) => setGroup(e.target.value)}
                      className="flex-1 min-w-[180px]"
                    >
                      {groups.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </SelectInput>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setShowNewGroup((s) => !s)}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Group
                    </Button>
                  </div>
                  {showNewGroup && (
                    <div className="flex items-center gap-2">
                      <TextInput
                        placeholder="Group name"
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddGroupConfirm();
                          }
                        }}
                      />
                      <Button size="sm" variant="primary" onClick={() => void handleAddGroupConfirm()}>
                        Add
                      </Button>
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Tags">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <TextInput
                      placeholder="Add tag and press Enter"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                    />
                    <Button size="sm" variant="secondary" onClick={handleAddTag}>
                      <Tag className="w-3.5 h-3.5" />
                      Add
                    </Button>
                  </div>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-800/60"
                        >
                          {t}
                          <button
                            type="button"
                            onClick={() => setTags((prev) => prev.filter((item) => item !== t))}
                            className="hover:text-rose-500"
                            aria-label={`Remove tag ${t}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Cookie">
                <textarea
                  rows={3}
                  placeholder="Optional reference notes — Formats: JSON, Netscape, Name=Value"
                  value={cookieImport}
                  onChange={(e) => setCookieImport(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </FormRow>

              <FormRow label="Remark">
                <div className="relative">
                  <textarea
                    rows={3}
                    maxLength={2000}
                    placeholder="Enter remark"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                  />
                  <div className="text-[11px] font-mono text-slate-400 text-right mt-1">
                    {notes.length} / 2000
                  </div>
                </div>
              </FormRow>
            </div>
          )}

          {/* TAB: PROXY */}
          {activeTab === 'proxy' && (
            <div className="space-y-5">
              <FormRow label="Proxy setting">
                <SegmentedButtons<ProfileProxyMode>
                  options={[
                    { id: 'direct', label: 'Direct' },
                    { id: 'saved', label: 'Saved proxies' },
                    { id: 'custom', label: 'Custom' },
                    { id: 'rotating', label: 'Rotating proxy' },
                  ]}
                  value={proxyMode}
                  onChange={setProxyMode}
                />
              </FormRow>

              {proxyMode === 'direct' && (
                <FormRow label="Connection">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    Uses your direct network connection without a proxy.
                  </div>
                </FormRow>
              )}

              {proxyMode === 'saved' && (
                <FormRow label="Select proxy">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {availableProxies.length} available
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeDeadProxies}
                          onChange={(e) => setIncludeDeadProxies(e.target.checked)}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        Include dead &amp; untested
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <SelectInput
                        value={proxyId}
                        onChange={(e) => setProxyId(e.target.value)}
                        className="flex-1"
                      >
                        <option value="">Select proxy</option>
                        {availableProxies.map((p) => (
                          <option key={p.id} value={p.id}>
                            [{p.status.toUpperCase()}] {p.primaryProtocol.toUpperCase()} {p.hostPort} · {p.country || '—'}
                            {p.measuredLatencyMs != null ? ` (${p.measuredLatencyMs}ms)` : ''}
                          </option>
                        ))}
                      </SelectInput>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={handleRandomProxy}
                        disabled={availableProxies.length === 0}
                        title="Pick random proxy"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    {includeDeadProxies && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Dead or untested proxies are allowed and may fail to connect to websites.
                      </p>
                    )}
                  </div>
                </FormRow>
              )}

              {proxyMode === 'custom' && (
                <>
                  <FormRow label="Protocol">
                    <SelectInput
                      value={customProxy.protocol}
                      onChange={(e) =>
                        setCustomProxy((prev) => ({
                          ...prev,
                          protocol: e.target.value as ProxyProtocol,
                        }))
                      }
                    >
                      <option value="http">HTTP</option>
                      <option value="https">HTTPS</option>
                      <option value="socks4">SOCKS4</option>
                      <option value="socks5">SOCKS5</option>
                    </SelectInput>
                  </FormRow>
                  <FormRow label="Host & Port" required>
                    <div className="grid grid-cols-[1fr_110px] gap-2">
                      <TextInput
                        placeholder="e.g. proxy.example.com"
                        value={customProxy.host}
                        onChange={(e) => setCustomProxy((prev) => ({ ...prev, host: e.target.value }))}
                        className="font-mono text-xs"
                      />
                      <TextInput
                        type="number"
                        min={1}
                        max={65535}
                        placeholder="8080"
                        value={customProxy.port}
                        onChange={(e) =>
                          setCustomProxy((prev) => ({ ...prev, port: Number(e.target.value) || 8080 }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  </FormRow>
                  <FormRow label="Auth (optional)">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <TextInput
                        placeholder="Username"
                        value={customProxy.username ?? ''}
                        onChange={(e) => setCustomProxy((prev) => ({ ...prev, username: e.target.value }))}
                      />
                      <TextInput
                        type="password"
                        placeholder="Password"
                        value={customProxy.password ?? ''}
                        onChange={(e) => setCustomProxy((prev) => ({ ...prev, password: e.target.value }))}
                      />
                    </div>
                  </FormRow>
                </>
              )}

              {proxyMode === 'rotating' && (
                <FormRow label="Pool rotation">
                  <div className="rounded-lg border border-teal-200 dark:border-teal-800/60 bg-teal-50/60 dark:bg-teal-500/10 px-4 py-3 text-xs text-teal-900 dark:text-teal-200">
                    Automatically picks the next proxy from your pool on each launch (respects the <strong>Allow dead &amp; untested proxies</strong> setting in Settings → Advanced).
                  </div>
                </FormRow>
              )}
            </div>
          )}

          {/* TAB: PLATFORM */}
          {activeTab === 'platform' && (
            <div className="space-y-5">
              <FormRow label="Platform">
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                    <TextInput
                      placeholder="Label (e.g. Staging Store)"
                      value={acctLabel}
                      onChange={(e) => setAcctLabel(e.target.value)}
                    />
                    <TextInput
                      placeholder="https://example.com"
                      value={acctUrl}
                      onChange={(e) => setAcctUrl(e.target.value)}
                    />
                    <Button size="sm" variant="secondary" onClick={handleAddAccount}>
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </Button>
                  </div>
                  {platformAccounts.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 py-4 text-center text-xs text-slate-400">
                      Add platform links to bookmark workspaces for this profile.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                      {platformAccounts.map((acct) => (
                        <div key={acct.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{acct.label}</div>
                            <div className="text-slate-400 font-mono text-[11px] truncate">{acct.url}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPlatformAccounts((prev) => prev.filter((item) => item.id !== acct.id))
                            }
                            className="p-1 text-slate-400 hover:text-rose-500"
                            aria-label={`Remove ${acct.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Tabs">
                <textarea
                  rows={4}
                  placeholder={'Enter URLs (one URL per line)\nhttps://example.com\nhttps://www.wikipedia.org'}
                  value={tabsText}
                  onChange={(e) => setTabsText(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Public URLs listed here open automatically as tabs when launching the profile (up to 5 on startup).
                </p>
              </FormRow>
            </div>
          )}

          {/* TAB: FINGERPRINT */}
          {activeTab === 'fingerprint' && (
            <div className="space-y-4">
              <FormRow label="WebRTC">
                <SegmentedButtons
                  options={[
                    { id: 'forward', label: 'Forward' },
                    { id: 'replace', label: 'Replace' },
                    { id: 'real', label: 'Real' },
                    { id: 'disabled', label: 'Disabled' },
                    { id: 'proxy_udp', label: 'Proxy UDP' },
                  ]}
                  value={fingerprint.webrtc}
                  onChange={(webrtc) => setFingerprint((f) => ({ ...f, webrtc }))}
                />
              </FormRow>

              <FormRow label="Timezone">
                <div className="space-y-2">
                  <SegmentedButtons
                    options={[
                      { id: 'based_on_ip', label: 'Based on IP' },
                      { id: 'real', label: 'Real' },
                      { id: 'custom', label: 'Custom' },
                    ]}
                    value={fingerprint.timezoneMode}
                    onChange={(timezoneMode) => setFingerprint((f) => ({ ...f, timezoneMode }))}
                  />
                  {fingerprint.timezoneMode === 'custom' && (
                    <TextInput
                      placeholder="e.g. America/New_York or Europe/London"
                      value={fingerprint.customTimezone}
                      onChange={(e) => setFingerprint((f) => ({ ...f, customTimezone: e.target.value }))}
                      className="max-w-xs font-mono text-xs"
                    />
                  )}
                </div>
              </FormRow>

              <FormRow label="Location">
                <div className="space-y-2">
                  <SegmentedButtons
                    options={[
                      { id: 'based_on_ip', label: 'Based on IP' },
                      { id: 'custom', label: 'Custom' },
                      { id: 'block', label: 'Block' },
                    ]}
                    value={fingerprint.locationMode}
                    onChange={(locationMode) => setFingerprint((f) => ({ ...f, locationMode }))}
                  />
                  {fingerprint.locationMode !== 'block' && (
                    <div className="flex items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={fingerprint.locationPermission === 'ask'}
                          onChange={() => setFingerprint((f) => ({ ...f, locationPermission: 'ask' }))}
                          className="text-teal-600 focus:ring-teal-500"
                        />
                        Ask each time
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={fingerprint.locationPermission === 'allow'}
                          onChange={() => setFingerprint((f) => ({ ...f, locationPermission: 'allow' }))}
                          className="text-teal-600 focus:ring-teal-500"
                        />
                        Always allow
                      </label>
                    </div>
                  )}
                  {fingerprint.locationMode === 'custom' && (
                    <div className="grid grid-cols-2 gap-2 max-w-xs">
                      <TextInput
                        type="number"
                        step="0.0001"
                        placeholder="Latitude"
                        value={fingerprint.customLat}
                        onChange={(e) =>
                          setFingerprint((f) => ({ ...f, customLat: Number(e.target.value) || 0 }))
                        }
                        className="font-mono text-xs"
                      />
                      <TextInput
                        type="number"
                        step="0.0001"
                        placeholder="Longitude"
                        value={fingerprint.customLng}
                        onChange={(e) =>
                          setFingerprint((f) => ({ ...f, customLng: Number(e.target.value) || 0 }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Language">
                <div className="space-y-2">
                  <SegmentedButtons
                    options={[
                      { id: 'based_on_ip', label: 'Based on IP' },
                      { id: 'custom', label: 'Custom' },
                    ]}
                    value={fingerprint.languageMode}
                    onChange={(languageMode) => setFingerprint((f) => ({ ...f, languageMode }))}
                  />
                  {fingerprint.languageMode === 'custom' && (
                    <TextInput
                      placeholder="e.g. en-US"
                      value={fingerprint.customLanguage}
                      onChange={(e) => setFingerprint((f) => ({ ...f, customLanguage: e.target.value }))}
                      className="max-w-xs font-mono text-xs"
                    />
                  )}
                </div>
              </FormRow>

              <FormRow label="Display language">
                <SegmentedButtons
                  options={[
                    { id: 'based_on_language', label: 'Based on language' },
                    { id: 'real', label: 'Real' },
                    { id: 'custom', label: 'Custom' },
                  ]}
                  value={fingerprint.displayLanguageMode}
                  onChange={(displayLanguageMode) =>
                    setFingerprint((f) => ({ ...f, displayLanguageMode }))
                  }
                />
              </FormRow>

              <FormRow label="Screen resolution">
                <div className="space-y-2">
                  <SegmentedButtons
                    options={[
                      { id: 'random', label: 'Random' },
                      { id: 'predefined', label: 'Predefined' },
                      { id: 'custom', label: 'Custom' },
                    ]}
                    value={fingerprint.screenMode}
                    onChange={(screenMode) => setFingerprint((f) => ({ ...f, screenMode }))}
                  />
                  {fingerprint.screenMode === 'predefined' && (
                    <SelectInput
                      value={`${fingerprint.screenWidth}x${fingerprint.screenHeight}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        if (w && h) setFingerprint((f) => ({ ...f, screenWidth: w, screenHeight: h }));
                      }}
                      className="max-w-xs font-mono text-xs"
                    >
                      {RESOLUTION_OPTIONS.map((r) => (
                        <option key={r.label} value={`${r.w}x${r.h}`}>
                          {r.label}
                        </option>
                      ))}
                    </SelectInput>
                  )}
                  {fingerprint.screenMode === 'custom' && (
                    <div className="grid grid-cols-2 gap-2 max-w-xs">
                      <TextInput
                        type="number"
                        min={320}
                        max={3840}
                        value={fingerprint.screenWidth}
                        onChange={(e) =>
                          setFingerprint((f) => ({ ...f, screenWidth: Number(e.target.value) || 1280 }))
                        }
                        className="font-mono text-xs"
                      />
                      <TextInput
                        type="number"
                        min={240}
                        max={2160}
                        value={fingerprint.screenHeight}
                        onChange={(e) =>
                          setFingerprint((f) => ({ ...f, screenHeight: Number(e.target.value) || 800 }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Fonts">
                <SegmentedButtons
                  options={[
                    { id: 'default', label: 'Default' },
                    { id: 'custom', label: 'Custom' },
                  ]}
                  value={fingerprint.fontsMode}
                  onChange={(fontsMode) => setFingerprint((f) => ({ ...f, fontsMode }))}
                />
              </FormRow>

              <FormRow label="WebGPU">
                <SegmentedButtons
                  options={[
                    { id: 'based_on_webgl', label: 'Based on WebGL' },
                    { id: 'real', label: 'Real' },
                    { id: 'disabled', label: 'Disabled' },
                  ]}
                  value={fingerprint.webgpuMode}
                  onChange={(webgpuMode) => setFingerprint((f) => ({ ...f, webgpuMode }))}
                />
              </FormRow>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <FieldLabel>Canvas</FieldLabel>
                  <SegmentedButtons
                    options={[
                      { id: 'real', label: 'Real' },
                      { id: 'noise', label: 'Noise' },
                    ]}
                    value={fingerprint.canvasMode}
                    onChange={(canvasMode) => setFingerprint((f) => ({ ...f, canvasMode }))}
                  />
                </div>
                <div>
                  <FieldLabel>AudioContext</FieldLabel>
                  <SegmentedButtons
                    options={[
                      { id: 'real', label: 'Real' },
                      { id: 'noise', label: 'Noise' },
                    ]}
                    value={fingerprint.audioContextMode}
                    onChange={(audioContextMode) => setFingerprint((f) => ({ ...f, audioContextMode }))}
                  />
                </div>
                <div>
                  <FieldLabel>CPU Cores</FieldLabel>
                  <SelectInput
                    value={fingerprint.cpuCores}
                    onChange={(e) =>
                      setFingerprint((f) => ({ ...f, cpuCores: Number(e.target.value) || 8 }))
                    }
                    className="font-mono text-xs"
                  >
                    {[2, 4, 6, 8, 12, 16, 32].map((c) => (
                      <option key={c} value={c}>
                        {c} cores
                      </option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Memory (RAM)</FieldLabel>
                  <SelectInput
                    value={fingerprint.memoryGb}
                    onChange={(e) =>
                      setFingerprint((f) => ({ ...f, memoryGb: Number(e.target.value) || 16 }))
                    }
                    className="font-mono text-xs"
                  >
                    {[4, 8, 16, 32, 64].map((m) => (
                      <option key={m} value={m}>
                        {m} GB
                      </option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Device name</FieldLabel>
                  <TextInput
                    value={fingerprint.deviceName}
                    onChange={(e) => setFingerprint((f) => ({ ...f, deviceName: e.target.value }))}
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <FieldLabel>MAC address</FieldLabel>
                  <TextInput
                    value={fingerprint.macAddress}
                    onChange={(e) => setFingerprint((f) => ({ ...f, macAddress: e.target.value }))}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB: ADVANCED */}
          {activeTab === 'advanced' && (
            <div className="space-y-5">
              <FormRow label="Extension">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <SelectInput
                      value={extensionMode}
                      onChange={(e) => setExtensionMode(e.target.value as ProfileExtensionMode)}
                      className="flex-1 min-w-[200px]"
                    >
                      <option value="team">Use team&apos;s extensions</option>
                      <option value="custom">Custom selection</option>
                      <option value="builtin">Built-in RoutePulse only</option>
                    </SelectInput>
                    <Button size="sm" variant="secondary" onClick={() => onNavigate('extensions')}>
                      <Puzzle className="w-3.5 h-3.5" />
                      Manage Extensions
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {extensionMode === 'team'
                      ? `Enabled extensions from Extensions → Team (${teamExtensions.filter((e) => e.enabled).length}) will be linked to this profile.`
                      : extensionMode === 'builtin'
                        ? 'Only the built-in RoutePulse Task Browser icon extension will be loaded.'
                        : 'Select which team extensions should apply to this profile.'}
                  </p>

                  {extensionMode === 'custom' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                      {teamExtensions.map((ext) => {
                        const checked = ext.builtIn || customExtensionIds.includes(ext.id);
                        return (
                          <label
                            key={ext.id}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                              checked
                                ? 'border-teal-500/60 bg-teal-50/50 dark:bg-teal-500/10'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={ext.builtIn}
                              onChange={() => handleToggleExt(ext.id)}
                              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span
                              className="w-6 h-6 rounded-md text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0"
                              style={{ backgroundColor: ext.accent || '#0D9488' }}
                            >
                              {ext.shortCode}
                            </span>
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {ext.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </FormRow>

              <FormRow label="Data sync">
                <SegmentedButtons
                  options={[
                    { id: 'global', label: 'Use global settings' },
                    { id: 'custom', label: 'Customize' },
                  ]}
                  value={advanced.dataSyncMode}
                  onChange={(dataSyncMode) => setAdvanced((a) => ({ ...a, dataSyncMode }))}
                />
              </FormRow>

              <FormRow label="Browser settings">
                <SegmentedButtons
                  options={[
                    { id: 'global', label: 'Use global settings' },
                    { id: 'custom', label: 'Customize' },
                  ]}
                  value={advanced.browserSettingsMode}
                  onChange={(browserSettingsMode) =>
                    setAdvanced((a) => ({ ...a, browserSettingsMode }))
                  }
                />
              </FormRow>

              <FormRow label="Random fingerprint">
                <div className="flex items-center gap-3 pt-1">
                  <Switch
                    checked={advanced.randomFingerprintOnLaunch}
                    onChange={(randomFingerprintOnLaunch) =>
                      setAdvanced((a) => ({ ...a, randomFingerprintOnLaunch }))
                    }
                    label="Randomize fingerprint metadata on launch"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Store a fresh fingerprint configuration preset on each launch.
                  </span>
                </div>
              </FormRow>

              <FormRow label="Do Not Track">
                <SegmentedButtons
                  options={[
                    { id: 'default', label: 'Default' },
                    { id: 'open', label: 'On' },
                    { id: 'close', label: 'Off' },
                  ]}
                  value={fingerprint.doNotTrack}
                  onChange={(doNotTrack) => setFingerprint((f) => ({ ...f, doNotTrack }))}
                />
              </FormRow>

              <FormRow label="Port scan protection">
                <div className="flex items-center gap-3 pt-1">
                  <Switch
                    checked={fingerprint.portScanProtection}
                    onChange={(portScanProtection) =>
                      setFingerprint((f) => ({ ...f, portScanProtection }))
                    }
                    label="Port scan protection"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {fingerprint.portScanProtection ? '[Enabled]' : '[Disabled]'}
                  </span>
                </div>
              </FormRow>
            </div>
          )}

          {/* Pinned Editor Footer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <Button
              variant="primary"
              onClick={() => void handleSubmit()}
              disabled={saving}
              className="px-7"
            >
              {saving ? 'Saving...' : 'OK'}
            </Button>
            <Button variant="secondary" onClick={onCancel} className="px-6">
              Cancel
            </Button>
          </div>
        </Panel>

        {/* Right Sticky Overview Panel */}
        <Panel className="p-5 xl:sticky xl:top-20">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Overview</h3>
            <button
              type="button"
              onClick={handleNewFingerprint}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              New fingerprint
            </button>
          </div>

          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[520px] overflow-y-auto pr-1">
            <OverviewRow label="Browser" value={`${BROWSER_LABELS[browserId]} [${os}]`} />
            <OverviewRow label="Group" value={group} />
            <OverviewRow
              label="Proxy"
              value={
                proxyMode === 'direct'
                  ? 'Direct'
                  : proxyMode === 'rotating'
                    ? 'Rotating pool'
                    : proxyMode === 'custom'
                      ? customProxy.host
                        ? `${customProxy.protocol.toUpperCase()} ${customProxy.host}:${customProxy.port}`
                        : 'Custom (unset)'
                      : proxyId
                        ? proxies.find((p) => p.id === proxyId)?.hostPort || 'Selected'
                        : 'None'
              }
            />
            <OverviewRow label="User-Agent" value={userAgent ? `${userAgent.slice(0, 68)}${userAgent.length > 68 ? '…' : ''}` : 'Default'} />
            <OverviewRow label="WebRTC" value={fingerprint.webrtc} />
            <OverviewRow label="Timezone" value={timezoneLabel} />
            <OverviewRow label="Location" value={locationLabel} />
            <OverviewRow label="Language" value={languageLabel} />
            <OverviewRow label="Screen resolution" value={`${fingerprint.screenWidth} × ${fingerprint.screenHeight}`} />
            <OverviewRow label="Fonts" value={fingerprint.fontsMode === 'default' ? 'Default' : 'Custom'} />
            <OverviewRow label="Canvas" value={fingerprint.canvasMode === 'real' ? 'Real' : `Noise [${fingerprint.noiseSeed}]`} />
            <OverviewRow label="AudioContext" value={fingerprint.audioContextMode === 'real' ? 'Real' : `Noise [${fingerprint.noiseSeed}]`} />
            <OverviewRow label="WebGPU" value={fingerprint.webgpuMode.replace(/_/g, ' ')} />
            <OverviewRow label="CPU / RAM" value={`${fingerprint.cpuCores} cores · ${fingerprint.memoryGb} GB`} />
            <OverviewRow label="Device name" value={fingerprint.deviceName} />
            <OverviewRow label="MAC address" value={fingerprint.macAddress} />
            <OverviewRow label="Extensions" value={`${extensionMode} (${activeExtensionCount})`} />
            <OverviewRow label="Port scan" value={fingerprint.portScanProtection ? '[Enabled]' : '[Disabled]'} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
