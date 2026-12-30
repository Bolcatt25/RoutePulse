import React, { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import type { LogEntry, LogLevel } from '../../shared/types.ts';
import { downloadTextFile } from '../lib/api.ts';
import { Button, KpiCard, Panel, PanelHeader, SectionIntro, SelectInput, TextInput } from '../components/ui.tsx';

export function LogsView({
  logs,
  onClear,
  onNotify,
}: {
  logs: LogEntry[];
  onClear: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [level, setLevel] = useState<'ALL' | LogLevel>('ALL');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (level !== 'ALL' && entry.level !== level) return false;
      if (!q) return true;
      return entry.message.toLowerCase().includes(q) || entry.source.toLowerCase().includes(q);
    });
  }, [logs, level, search]);

  const successCount = logs.filter((l) => l.level === 'SUCCESS').length;
  const errorCount = logs.filter((l) => l.level === 'ERROR').length;
  const warnCount = logs.filter((l) => l.level === 'WARNING').length;

  const handleExport = () => {
    const text = filtered.map((e) => `[${e.isoTime}] [${e.level}] ${e.source}: ${e.message}`).join('\n');
    downloadTextFile('routepulse-logs.txt', text);
    onNotify(`Exported ${filtered.length} log entries.`, 'success');
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Logs"
          description="Full server and workspace activity log with filtering and export."
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Total Log Entries" value={logs.length} tone="accent" />
          <KpiCard label="Success" value={successCount} tone="success" />
          <KpiCard label="Errors" value={errorCount} tone="danger" />
          <KpiCard label="Warnings" value={warnCount} tone="warning" />
        </div>
      </div>

      <Panel className="flex-1 min-h-0 flex flex-col">
        <PanelHeader
          title="Activity Log"
          subtitle={`${filtered.length} matching entries`}
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative w-44">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <TextInput
                  placeholder="Search logs..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <SelectInput
                value={level}
                onChange={(e) => setLevel(e.target.value as 'ALL' | LogLevel)}
                className="w-32 h-8 text-xs"
              >
                <option value="ALL">All Types</option>
                <option value="INFO">Info</option>
                <option value="SUCCESS">Success</option>
                <option value="WARNING">Warning</option>
                <option value="ERROR">Error</option>
              </SelectInput>
              <Button size="sm" variant="secondary" onClick={handleExport} disabled={filtered.length === 0}>
                <Download className="w-3.5 h-3.5" />
                Export
              </Button>
              <Button size="sm" variant="danger" onClick={() => void onClear()} disabled={logs.length === 0}>
                <Trash2 className="w-3.5 h-3.5" />
                Clear All
              </Button>
            </div>
          }
        />

        <div className="p-4 flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-lg bg-slate-950 text-slate-200 p-4 font-mono text-xs leading-6">
            {filtered.length === 0 ? (
              <div className="text-slate-500">No log entries match your filter.</div>
            ) : (
              filtered.slice().reverse().map((e) => (
                <div key={e.id} className="flex items-start gap-2.5 border-b border-slate-900/80 py-0.5">
                  <span className="text-slate-500 shrink-0 tabular-nums">[{e.timestamp}]</span>
                  <span
                    className={`shrink-0 w-16 font-semibold ${
                      e.level === 'SUCCESS'
                        ? 'text-emerald-400'
                        : e.level === 'WARNING'
                          ? 'text-amber-400'
                          : e.level === 'ERROR'
                            ? 'text-rose-400'
                            : 'text-sky-400'
                    }`}
                  >
                    {e.level}
                  </span>
                  <span className="text-slate-400 shrink-0">{e.source}:</span>
                  <span className="text-slate-200 break-words">{e.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
