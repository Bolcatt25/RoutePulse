import React from 'react';
import { Activity, Cpu, HardDrive, Monitor, Users } from 'lucide-react';
import type { BrowserDashboardSummary, NavView } from '../../shared/types.ts';
import { formatBytes } from '../lib/api.ts';
import { Button, EmptyState, KpiCard, Panel, PanelHeader, SectionIntro } from '../components/ui.tsx';

export function BaoView({
  browserSummary,
  onNavigate,
}: {
  browserSummary: BrowserDashboardSummary | null;
  onNavigate: (view: NavView) => void;
}) {
  return (
    <div className="space-y-6">
      <SectionIntro
        title="Browser Automation Overview"
        description={
          browserSummary
            ? `Preferred engine: ${browserSummary.preferredBrowser} · ${browserSummary.displayAvailable ? 'GUI display ready' : 'Headless container'} · ${browserSummary.platform}`
            : 'Loading browser automation status and recent activity...'
        }
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => onNavigate('profiles')}>
              <Users className="w-3.5 h-3.5" />
              Manage Profiles
            </Button>
            <Button size="sm" variant="primary" onClick={() => onNavigate('browsers')}>
              <Activity className="w-3.5 h-3.5" />
              Manage Browsers
            </Button>
          </>
        }
      />

      {!browserSummary ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 animate-pulse">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <KpiCard label="Installed" value={`${browserSummary.installedBrowsers}/4`} tone="accent" />
            <KpiCard label="Active" value={browserSummary.activeBrowsers} tone={browserSummary.activeBrowsers > 0 ? 'success' : 'default'} />
            <KpiCard label="Profiles" value={browserSummary.totalProfiles} />
            <KpiCard label="Running" value={browserSummary.runningProfiles} tone={browserSummary.runningProfiles > 0 ? 'success' : 'default'} />
            <KpiCard label="Stopped" value={browserSummary.stoppedProfiles} />
            <KpiCard label="Failed" value={browserSummary.failedCommands} tone={browserSummary.failedCommands > 0 ? 'danger' : 'default'} />
            <KpiCard label="Storage" value={formatBytes(browserSummary.totalStorageBytes)} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Panel className="p-4 flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Preferred Engine</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 capitalize truncate">
                  {browserSummary.preferredBrowser}
                </div>
              </div>
            </Panel>

            <Panel className="p-4 flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Monitor className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Display Mode</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {browserSummary.displayAvailable ? 'GUI display ready' : 'Headless container'}
                </div>
              </div>
            </Panel>

            <Panel className="p-4 flex items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Profile Storage</div>
                <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
                  {formatBytes(browserSummary.totalStorageBytes)}
                </div>
              </div>
            </Panel>
          </div>

          <Panel>
            <PanelHeader
              title="Recent Browser Activity"
              subtitle={`${browserSummary.recentActivity.length} recent command${browserSummary.recentActivity.length === 1 ? '' : 's'}`}
              action={
                <Button size="sm" variant="ghost" onClick={() => onNavigate('browsers')}>
                  Open Browser Controls
                </Button>
              }
            />
            {browserSummary.recentActivity.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  title="No browser activity yet"
                  description="Launch a browser profile and run commands to see live execution history here."
                  action={
                    <Button size="sm" variant="primary" onClick={() => onNavigate('browsers')}>
                      Open Browsers
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                {browserSummary.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-teal-700 dark:text-teal-300 shrink-0">
                          {act.command}
                        </span>
                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                          {act.profileName}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {act.browserId}
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 truncate ${
                          act.status === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {act.error ?? act.resultSummary}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-[11px] text-slate-400">
                      <span>{act.durationMs}ms</span>
                      <span
                        className={`font-semibold uppercase ${
                          act.status === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {act.status === 'error' ? 'Error' : 'OK'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
