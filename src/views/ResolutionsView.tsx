import React, { useEffect, useMemo, useState } from 'react';
import { Check, Monitor, RotateCcw, Shuffle, Smartphone } from 'lucide-react';
import type { ResolutionsConfig } from '../../shared/types.ts';
import { RESOLUTION_PRESETS } from '../../shared/catalogs.ts';
import { Button, FieldLabel, KpiCard, Panel, PanelHeader, SectionIntro, Switch, TextInput } from '../components/ui.tsx';

export function ResolutionsView({
  config,
  onSave,
  onNotify,
}: {
  config: ResolutionsConfig;
  onSave: (next: ResolutionsConfig) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [customW, setCustomW] = useState(config.currentWidth);
  const [customH, setCustomH] = useState(config.currentHeight);
  const [previewSample, setPreviewSample] = useState<string | null>(null);

  useEffect(() => {
    setCustomW(config.currentWidth);
    setCustomH(config.currentHeight);
  }, [config.currentWidth, config.currentHeight]);

  const grouped = useMemo(() => {
    const items = RESOLUTION_PRESETS.filter((r) => r.device === config.activeCategory);
    const map = new Map<string, typeof items>();
    for (const item of items) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [config.activeCategory]);

  const applyResolution = async (width: number, height: number, label?: string) => {
    const w = Math.max(240, Math.min(7680, Math.floor(width)));
    const h = Math.max(240, Math.min(4320, Math.floor(height)));
    await onSave({ ...config, currentWidth: w, currentHeight: h });
    onNotify(`Viewport set to ${w} × ${h}${label ? ` (${label})` : ''}.`, 'success');
  };

  const testAutoRotate = () => {
    const pool = RESOLUTION_PRESETS.filter((r) => r.device === config.activeCategory);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) {
      setPreviewSample(`${pick.width} × ${pick.height} · ${pick.label}`);
    }
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Screen Resolutions"
          description="Assign fixed desktop or mobile viewport dimensions or rotate across device profiles per thread."
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Current Width (px)" value={config.currentWidth} tone="accent" />
          <KpiCard label="Current Height (px)" value={config.currentHeight} tone="success" />
          <KpiCard label="Available Presets" value={RESOLUTION_PRESETS.length} />
          <KpiCard label="Auto Rotate" value={config.autoRotate ? 'ON' : 'OFF'} tone={config.autoRotate ? 'success' : 'warning'} />
        </div>

        {/* Category Switch */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void onSave({ ...config, activeCategory: 'desktop' })}
            className={`h-11 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              config.activeCategory === 'desktop'
                ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Monitor className="w-4 h-4" />
            Desktop
          </button>
          <button
            type="button"
            onClick={() => void onSave({ ...config, activeCategory: 'mobile' })}
            className={`h-11 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              config.activeCategory === 'mobile'
                ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            Mobile
          </button>
        </div>
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
        {/* Custom Resolution & Auto Rotate */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel>
          <PanelHeader title="Custom Resolution" subtitle="Specify exact pixel dimensions" />
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel>Width (px)</FieldLabel>
                <TextInput
                  type="number"
                  min={240}
                  max={7680}
                  value={customW}
                  onChange={(e) => setCustomW(Number(e.target.value))}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Height (px)</FieldLabel>
                <TextInput
                  type="number"
                  min={240}
                  max={4320}
                  value={customH}
                  onChange={(e) => setCustomH(Number(e.target.value))}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Button variant="primary" onClick={() => void applyResolution(customW, customH, 'Custom')}>
                <Check className="w-4 h-4" />
                Apply Custom
              </Button>
              <Button variant="secondary" onClick={() => void applyResolution(1920, 1080, 'Full HD Default')}>
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </Button>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Auto Rotate Resolution" subtitle="Cycle viewport dimensions across threads" />
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Enable Auto Rotate</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Randomizes from active {config.activeCategory} presets.
                </div>
              </div>
              <Switch
                checked={config.autoRotate}
                onChange={(next) => void onSave({ ...config, autoRotate: next })}
                label="Enable auto rotate resolutions"
              />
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
            <Button variant="success" className="w-full" onClick={testAutoRotate}>
              <Shuffle className="w-4 h-4" />
              Test Auto Rotate (Preview)
            </Button>
            {previewSample && (
              <div className="text-xs font-mono tabular-nums text-center text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/10 py-1.5 rounded-lg">
                Sampled: {previewSample}
              </div>
            )}
          </div>
        </Panel>
      </div>

      {/* Categorized Grids */}
      <div className="space-y-5">
        {grouped.map(([groupName, items]) => (
          <Panel key={groupName}>
            <PanelHeader title={groupName} subtitle={`${items.length} presets`} />
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {items.map((preset) => {
                const selected = config.currentWidth === preset.width && config.currentHeight === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void applyResolution(preset.width, preset.height, preset.label)}
                    className={`px-3 py-3 rounded-lg border text-center transition-colors ${
                      selected
                        ? 'border-teal-600 bg-teal-50 dark:border-teal-500 dark:bg-teal-500/15'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {preset.width} × {preset.height}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>
        ))}
      </div>
      </div>
    </div>
  );
}
