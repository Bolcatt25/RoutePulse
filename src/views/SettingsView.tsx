import React, { useEffect, useState } from 'react';
import { Check, Download, RotateCcw } from 'lucide-react';
import type { AppSettings } from '../../shared/types.ts';
import { Button, FieldLabel, Panel, PanelHeader, SectionIntro, SelectInput, Switch, TextInput } from '../components/ui.tsx';

type SettingsTab = 'general' | 'browser' | 'traffic' | 'notifications' | 'advanced';

export function SettingsView({
  settings,
  onSave,
  onReset,
  onNotify,
}: {
  settings: AppSettings;
  onSave: (next: AppSettings) => Promise<void>;
  onReset: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onNotify('Settings saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'browser', label: 'Browser' },
    { id: 'traffic', label: 'Traffic' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'advanced', label: 'Advanced' },
  ];

  const ToggleRow = ({
    label,
    checked,
    onChange,
  }: {
    label: string;
    checked: boolean;
    onChange: (next: boolean) => void;
  }) => (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0">
      <span className="text-sm text-slate-700 dark:text-slate-300">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );

  return (
    <div className="space-y-5">
      <SectionIntro
        title="Settings"
        description="Configure application preferences, proxy validator thresholds, and default engine behavior."
        actions={
          <a
            href="/api/backup/export"
            className="inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export Backup JSON
          </a>
        }
      />

      {/* Tabs */}
      <div className="flex items-center overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              tab === t.id
                ? 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Panel>
        {tab === 'general' && (
          <>
            <PanelHeader title="General Settings" subtitle="Language, timezone, and workspace behavior" />
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Application Language</FieldLabel>
                  <SelectInput
                    value={draft.general.language}
                    onChange={(e) => setDraft({ ...draft, general: { ...draft.general, language: e.target.value } })}
                  >
                    <option>English</option>
                    <option>Spanish</option>
                    <option>German</option>
                    <option>French</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Timezone</FieldLabel>
                  <SelectInput
                    value={draft.general.timezone}
                    onChange={(e) => setDraft({ ...draft, general: { ...draft.general, timezone: e.target.value } })}
                  >
                    <option>UTC+0</option>
                    <option>UTC-5 (EST)</option>
                    <option>UTC-8 (PST)</option>
                    <option>UTC+1 (CET)</option>
                    <option>UTC+5 (PKT)</option>
                    <option>UTC+8 (CST)</option>
                  </SelectInput>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Application Behavior</div>
                <ToggleRow
                  label="Auto-start on system boot"
                  checked={draft.general.autoStartOnBoot}
                  onChange={(v) => setDraft({ ...draft, general: { ...draft.general, autoStartOnBoot: v } })}
                />
                <ToggleRow
                  label="Minimize to tray on close"
                  checked={draft.general.minimizeToTray}
                  onChange={(v) => setDraft({ ...draft, general: { ...draft.general, minimizeToTray: v } })}
                />
                <ToggleRow
                  label="Show desktop notifications"
                  checked={draft.general.desktopNotifications}
                  onChange={(v) => setDraft({ ...draft, general: { ...draft.general, desktopNotifications: v } })}
                />
                <ToggleRow
                  label="Auto-save campaign config"
                  checked={draft.general.autoSaveConfig}
                  onChange={(v) => setDraft({ ...draft, general: { ...draft.general, autoSaveConfig: v } })}
                />
              </div>
            </div>
          </>
        )}

        {tab === 'browser' && (
          <>
            <PanelHeader title="Browser Settings" subtitle="Default engine, window resolution, and content toggles" />
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Browser Engine</FieldLabel>
                  <SelectInput
                    value={draft.browser.engine}
                    onChange={(e) => setDraft({ ...draft, browser: { ...draft.browser, engine: e.target.value } })}
                  >
                    <option>Chromium</option>
                    <option>Firefox</option>
                    <option>WebKit</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Headless Mode</FieldLabel>
                  <SelectInput
                    value={draft.browser.headlessMode}
                    onChange={(e) =>
                      setDraft({ ...draft, browser: { ...draft.browser, headlessMode: e.target.value as 'visible' | 'headless' } })
                    }
                  >
                    <option value="visible">Visible</option>
                    <option value="headless">Headless</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Window Width (px)</FieldLabel>
                  <TextInput
                    type="number"
                    value={draft.browser.width}
                    onChange={(e) => setDraft({ ...draft, browser: { ...draft.browser, width: Number(e.target.value) } })}
                    className="font-mono tabular-nums"
                  />
                </div>
                <div>
                  <FieldLabel>Window Height (px)</FieldLabel>
                  <TextInput
                    type="number"
                    value={draft.browser.height}
                    onChange={(e) => setDraft({ ...draft, browser: { ...draft.browser, height: Number(e.target.value) } })}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Browser Behavior</div>
                <ToggleRow label="Enable JavaScript execution" checked={draft.browser.enableJs} onChange={(v) => setDraft({ ...draft, browser: { ...draft.browser, enableJs: v } })} />
                <ToggleRow label="Load images" checked={draft.browser.loadImages} onChange={(v) => setDraft({ ...draft, browser: { ...draft.browser, loadImages: v } })} />
                <ToggleRow label="Enable cookies" checked={draft.browser.enableCookies} onChange={(v) => setDraft({ ...draft, browser: { ...draft.browser, enableCookies: v } })} />
                <ToggleRow label="Block ads" checked={draft.browser.blockAds} onChange={(v) => setDraft({ ...draft, browser: { ...draft.browser, blockAds: v } })} />
                <ToggleRow label="Randomize viewport size" checked={draft.browser.randomizeViewport} onChange={(v) => setDraft({ ...draft, browser: { ...draft.browser, randomizeViewport: v } })} />
              </div>
            </div>
          </>
        )}

        {tab === 'traffic' && (
          <>
            <PanelHeader title="Traffic Settings" subtitle="Default session counts, delays, and simulation toggles" />
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Default Sessions</FieldLabel>
                  <TextInput type="number" value={draft.traffic.defaultSessions} onChange={(e) => setDraft({ ...draft, traffic: { ...draft.traffic, defaultSessions: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Default Pages / Session</FieldLabel>
                  <TextInput type="number" value={draft.traffic.defaultPagesPerSession} onChange={(e) => setDraft({ ...draft, traffic: { ...draft.traffic, defaultPagesPerSession: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Min Delay (s)</FieldLabel>
                  <TextInput type="number" value={draft.traffic.minDelaySec} onChange={(e) => setDraft({ ...draft, traffic: { ...draft.traffic, minDelaySec: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Max Delay (s)</FieldLabel>
                  <TextInput type="number" value={draft.traffic.maxDelaySec} onChange={(e) => setDraft({ ...draft, traffic: { ...draft.traffic, maxDelaySec: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>Visit Order</FieldLabel>
                  <SelectInput
                    value={draft.traffic.visitOrder}
                    onChange={(e) => setDraft({ ...draft, traffic: { ...draft.traffic, visitOrder: e.target.value as AppSettings['traffic']['visitOrder'] } })}
                  >
                    <option value="sequential">Sequential (One by One)</option>
                    <option value="random">Random Order</option>
                    <option value="round-robin">Round Robin</option>
                  </SelectInput>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Traffic Behavior</div>
                <ToggleRow label="Rotate traffic sources" checked={draft.traffic.rotateTrafficSources} onChange={(v) => setDraft({ ...draft, traffic: { ...draft.traffic, rotateTrafficSources: v } })} />
                <ToggleRow label="Simulate scroll behavior" checked={draft.traffic.simulateScroll} onChange={(v) => setDraft({ ...draft, traffic: { ...draft.traffic, simulateScroll: v } })} />
                <ToggleRow label="Simulate mouse movement" checked={draft.traffic.simulateMouse} onChange={(v) => setDraft({ ...draft, traffic: { ...draft.traffic, simulateMouse: v } })} />
                <ToggleRow label="Wait after task completion" checked={draft.traffic.waitAfterCompletion} onChange={(v) => setDraft({ ...draft, traffic: { ...draft.traffic, waitAfterCompletion: v } })} />
              </div>
            </div>
          </>
        )}

        {tab === 'notifications' && (
          <>
            <PanelHeader title="Notification Preferences" subtitle="Event triggers and delivery channels" />
            <div className="p-5 space-y-5">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Campaign Events</div>
                <ToggleRow label="Campaign started" checked={draft.notifications.campaignStarted} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, campaignStarted: v } })} />
                <ToggleRow label="Campaign completed" checked={draft.notifications.campaignCompleted} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, campaignCompleted: v } })} />
                <ToggleRow label="Campaign error / stopped" checked={draft.notifications.campaignError} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, campaignError: v } })} />
                <ToggleRow label="Proxy failure alert" checked={draft.notifications.proxyFailureAlert} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, proxyFailureAlert: v } })} />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Delivery Method</div>
                <ToggleRow label="Desktop notifications" checked={draft.notifications.desktopMethod} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, desktopMethod: v } })} />
                <ToggleRow label="Email notifications" checked={draft.notifications.emailMethod} onChange={(v) => setDraft({ ...draft, notifications: { ...draft.notifications, emailMethod: v } })} />
                <div className="pt-3">
                  <FieldLabel>Notification Email</FieldLabel>
                  <TextInput
                    type="email"
                    placeholder="you@example.com"
                    value={draft.notifications.emailAddress}
                    onChange={(e) => setDraft({ ...draft, notifications: { ...draft.notifications, emailAddress: e.target.value } })}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'advanced' && (
          <>
            <PanelHeader title="Advanced Settings" subtitle="Proxy validator tuning, timeouts, and factory reset" />
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Max Concurrent Sessions</FieldLabel>
                  <TextInput type="number" min={1} max={100} value={draft.advanced.maxConcurrentSessions} onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, maxConcurrentSessions: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Request Timeout (s)</FieldLabel>
                  <TextInput type="number" min={1} max={120} value={draft.advanced.requestTimeoutSec} onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, requestTimeoutSec: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Proxy Validator Concurrency</FieldLabel>
                  <TextInput type="number" min={1} max={60} value={draft.advanced.proxyValidationConcurrency} onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, proxyValidationConcurrency: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Proxy Probe Timeout (ms)</FieldLabel>
                  <TextInput type="number" min={1000} max={15000} value={draft.advanced.proxyTimeoutMs} onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, proxyTimeoutMs: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
                <div>
                  <FieldLabel>Log Level</FieldLabel>
                  <SelectInput
                    value={draft.advanced.logLevel}
                    onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, logLevel: e.target.value as AppSettings['advanced']['logLevel'] } })}
                  >
                    <option value="INFO">INFO (Default)</option>
                    <option value="SUCCESS">SUCCESS</option>
                    <option value="WARNING">WARNING</option>
                    <option value="ERROR">ERROR</option>
                  </SelectInput>
                </div>
                <div>
                  <FieldLabel>Max Log File Size (MB)</FieldLabel>
                  <TextInput type="number" min={1} max={500} value={draft.advanced.maxLogSizeMb} onChange={(e) => setDraft({ ...draft, advanced: { ...draft.advanced, maxLogSizeMb: Number(e.target.value) } })} className="font-mono tabular-nums" />
                </div>
              </div>

              <ToggleRow
                label="Require validated working proxy before running campaigns"
                checked={draft.advanced.requireWorkingProxy}
                onChange={(v) => setDraft({ ...draft, advanced: { ...draft.advanced, requireWorkingProxy: v } })}
              />

              <ToggleRow
                label="Allow dead & untested proxies in campaigns (may fail to connect)"
                checked={Boolean(draft.advanced.allowDeadProxies)}
                onChange={(v) => setDraft({ ...draft, advanced: { ...draft.advanced, allowDeadProxies: v } })}
              />

              <div className="pt-4 border-t border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">Danger Zone</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Resets preferences to defaults while preserving scraped proxies and campaigns.
                  </div>
                </div>
                <Button variant="danger" size="sm" onClick={() => void onReset()}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All Settings
                </Button>
              </div>
            </div>
          </>
        )}
      </Panel>

      <Button variant="primary" className="w-full h-11" onClick={handleSave} disabled={saving}>
        <Check className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save Settings'}
      </Button>
    </div>
  );
}
