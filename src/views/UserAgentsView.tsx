import React, { useMemo, useState } from 'react';
import { Check, Monitor, Search, Shuffle, Smartphone, Square } from 'lucide-react';
import type { UserAgentsConfig } from '../../shared/types.ts';
import { USER_AGENT_PRESETS } from '../../shared/catalogs.ts';
import { Button, FieldLabel, KpiCard, Panel, PanelHeader, SectionIntro, SelectInput, Switch, TextInput } from '../components/ui.tsx';

export function UserAgentsView({
  config,
  onSave,
  onNotify,
}: {
  config: UserAgentsConfig;
  onSave: (next: UserAgentsConfig) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [search, setSearch] = useState('');
  const [previewUa, setPreviewUa] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(config.selectedIds), [config.selectedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return USER_AGENT_PRESETS;
    return USER_AGENT_PRESETS.filter(
      (u) => u.label.toLowerCase().includes(q) || u.os.toLowerCase().includes(q) || u.ua.toLowerCase().includes(q)
    );
  }, [search]);

  const desktopList = filtered.filter((u) => u.device === 'desktop');
  const mobileList = filtered.filter((u) => u.device === 'mobile');

  const toggleId = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void onSave({ ...config, selectedIds: Array.from(next) });
  };

  const selectAll = () => {
    void onSave({ ...config, selectedIds: USER_AGENT_PRESETS.map((u) => u.id) });
    onNotify('All user agents selected.', 'success');
  };

  const deselectAll = () => {
    void onSave({ ...config, selectedIds: [] });
    onNotify('Cleared user-agent selection.', 'info');
  };

  const testRotate = () => {
    const pool = USER_AGENT_PRESETS.filter((u) => selectedSet.has(u.id));
    const list = pool.length > 0 ? pool : USER_AGENT_PRESETS;
    const item = list[Math.floor(Math.random() * list.length)];
    setPreviewUa(`${item.label} — ${item.ua}`);
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="User Agents"
          description="Select and rotate realistic desktop and mobile browser signatures for outbound sessions."
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Available Agents" value={USER_AGENT_PRESETS.length} tone="accent" />
          <KpiCard label="Selected" value={config.selectedIds.length} tone="success" />
          <KpiCard label="Categories" value="Desktop · Mobile" />
          <KpiCard label="Auto Rotate" value={config.autoRotate ? 'ON' : 'OFF'} tone={config.autoRotate ? 'success' : 'warning'} />
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" variant="primary" onClick={selectAll}>
            <Check className="w-3.5 h-3.5" />
            Select All
          </Button>
          <Button size="sm" variant="secondary" onClick={deselectAll}>
            <Square className="w-3.5 h-3.5" />
            Deselect All
          </Button>
          <div className="relative flex-1 min-w-[200px] max-w-sm ml-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <TextInput
              placeholder="Filter by browser, OS, or string..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Panel>
            <PanelHeader
              title="Desktop"
              subtitle={`${desktopList.filter((u) => selectedSet.has(u.id)).length} / ${desktopList.length} selected`}
              action={<Monitor className="w-4 h-4 text-slate-400" />}
            />
            <div className="p-3 space-y-2">
            {desktopList.map((u) => {
              const active = selectedSet.has(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleId(u.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{u.label}</span>
                    <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${active ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                      {active && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {u.ua}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Mobile"
            subtitle={`${mobileList.filter((u) => selectedSet.has(u.id)).length} / ${mobileList.length} selected`}
            action={<Smartphone className="w-4 h-4 text-slate-400" />}
          />
          <div className="p-3 space-y-2">
            {mobileList.map((u) => {
              const active = selectedSet.has(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleId(u.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{u.label}</span>
                    <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${active ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                      {active && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {u.ua}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Auto Rotate User Agents" subtitle="Rotation strategy applied to active sessions" />
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Enable Auto Rotate</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Assigns a rotating header from your selected list per request or thread.
              </div>
            </div>
            <Switch
              checked={config.autoRotate}
              onChange={(next) => void onSave({ ...config, autoRotate: next })}
              label="Auto rotate user agents"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Rotate Mode</FieldLabel>
              <SelectInput
                value={config.rotateMode}
                onChange={(e) => void onSave({ ...config, rotateMode: e.target.value as UserAgentsConfig['rotateMode'] })}
              >
                <option value="random">Randomly Choose</option>
                <option value="sequential">Sequential Round-Robin</option>
                <option value="weighted">Weighted by Device</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Rotate Per Thread Count</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={100}
                value={config.rotatePerThread}
                onChange={(e) => void onSave({ ...config, rotatePerThread: Math.max(1, Number(e.target.value) || 1) })}
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <Button variant="success" className="w-full" onClick={testRotate}>
            <Shuffle className="w-4 h-4" />
            Test Auto Rotate (Preview)
          </Button>
          {previewUa && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
              {previewUa}
            </div>
          )}
        </div>
      </Panel>
      </div>
    </div>
  );
}
