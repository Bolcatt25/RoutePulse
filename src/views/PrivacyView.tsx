import React, { useMemo } from 'react';
import { Check, Moon, Shield, XCircle } from 'lucide-react';
import type { PrivacyConfig } from '../../shared/types.ts';
import { PRIVACY_CONTROLS } from '../../shared/catalogs.ts';
import { Button, KpiCard, Panel, PanelHeader, SectionIntro, Switch } from '../components/ui.tsx';

export function PrivacyView({
  config,
  onSave,
  onNotify,
}: {
  config: PrivacyConfig;
  onSave: (toggles: Record<string, boolean>) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const total = PRIVACY_CONTROLS.length;
  const activeCount = useMemo(
    () => PRIVACY_CONTROLS.filter((c) => Boolean(config.toggles[c.id])).length,
    [config.toggles]
  );
  const inactiveCount = total - activeCount;

  const shieldLevel =
    activeCount === 0
      ? 'Basic'
      : activeCount < 15
        ? 'Balanced'
        : activeCount < 28
          ? 'Stealth'
          : 'Maximum';

  const applyPreset = async (mode: 'all' | 'none' | 'balanced' | 'stealth') => {
    const next: Record<string, boolean> = {};
    for (const c of PRIVACY_CONTROLS) {
      if (mode === 'all') next[c.id] = true;
      else if (mode === 'none') next[c.id] = false;
      else if (mode === 'balanced') next[c.id] = c.tier === 'balanced';
      else next[c.id] = c.tier === 'balanced' || c.tier === 'stealth';
    }
    await onSave(next);
    onNotify(`Applied "${mode}" privacy profile.`, 'success');
  };

  const toggleOne = (id: string, val: boolean) => {
    void onSave({ ...config.toggles, [id]: val });
  };

  const groups: { key: 'fingerprint' | 'network' | 'sensor'; title: string; subtitle: string }[] = [
    { key: 'fingerprint', title: 'Browser Fingerprint', subtitle: 'Spoofing and normalization across DOM, canvas, and navigator APIs' },
    { key: 'network', title: 'Network Privacy', subtitle: 'Header hygiene, WebRTC protection, and session cookie isolation' },
    { key: 'sensor', title: 'Sensor Privacy', subtitle: 'Hardware peripheral and telemetry API masking' },
  ];

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Privacy Shield"
          description="Configure anti-fingerprinting, network privacy, and hardware sensor protections."
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Active Protections" value={activeCount} tone="success" />
          <KpiCard label="Inactive" value={inactiveCount} tone="danger" />
          <KpiCard label="Total Features" value={total} tone="accent" />
          <KpiCard label="Shield Level" value={shieldLevel} tone={activeCount >= 15 ? 'success' : 'warning'} />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="success" size="sm" onClick={() => void applyPreset('all')}>
            <Check className="w-3.5 h-3.5" />
            Enable All
          </Button>
          <Button variant="danger" size="sm" onClick={() => void applyPreset('none')}>
            <XCircle className="w-3.5 h-3.5" />
            Disable All
          </Button>
          <Button variant="primary" size="sm" onClick={() => void applyPreset('stealth')}>
            <Moon className="w-3.5 h-3.5" />
            Stealth
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void applyPreset('balanced')}>
            <Shield className="w-3.5 h-3.5" />
            Balanced
          </Button>
          <span className="ml-auto text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activeCount}/{total} enabled
          </span>
        </div>
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
        {groups.map((grp) => {
          const items = PRIVACY_CONTROLS.filter((c) => c.group === grp.key);
          return (
            <Panel key={grp.key}>
              <PanelHeader
                title={grp.title}
                subtitle={`${items.filter((i) => config.toggles[i.id]).length} of ${items.length} enabled · ${grp.subtitle}`}
              />
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {items.map((ctrl) => (
                  <div
                    key={ctrl.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/25 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{ctrl.label}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{ctrl.description}</div>
                    </div>
                    <Switch
                      checked={Boolean(config.toggles[ctrl.id])}
                      onChange={(next) => toggleOne(ctrl.id, next)}
                      label={ctrl.label}
                    />
                  </div>
                ))}
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
