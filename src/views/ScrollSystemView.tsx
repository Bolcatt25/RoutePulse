import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye } from 'lucide-react';
import type { LogEntry, ScrollConfig } from '../../shared/types.ts';
import { Button, FieldLabel, Panel, PanelHeader, SectionIntro, SelectInput, Switch, TextInput } from '../components/ui.tsx';

export function ScrollSystemView({
  config,
  logs,
  onSave,
  onNotify,
}: {
  config: ScrollConfig;
  logs: LogEntry[];
  onSave: (next: ScrollConfig) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [draft, setDraft] = useState<ScrollConfig>(config);
  const [previewing, setPreviewing] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const scrollLogs = logs.filter((l) => l.source.toLowerCase().includes('scroll')).slice(-12).reverse();

  const handleSave = async (next: ScrollConfig) => {
    setDraft(next);
    try {
      await onSave(next);
      onNotify('Scroll system updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save scroll config.', 'error');
    }
  };

  const togglePreview = () => {
    if (previewing) {
      if (timerRef.current) clearInterval(timerRef.current);
      setPreviewing(false);
      setProgress(0);
      return;
    }
    setPreviewing(true);
    let dir = draft.direction === 'up' ? -1 : 1;
    let pos = draft.direction === 'up' ? 100 : 0;
    setProgress(pos);
    timerRef.current = setInterval(() => {
      const step = draft.mode === 'instant' ? 18 : draft.mode === 'stepped' ? 10 : 5;
      pos += dir * step;
      if (pos >= 100) {
        pos = 100;
        if (draft.direction === 'both') dir = -1;
        else pos = 0;
      } else if (pos <= 0) {
        pos = 0;
        if (draft.direction === 'both') dir = 1;
        else pos = 100;
      }
      setProgress(pos);
    }, draft.mode === 'natural' ? 180 : 120);
  };

  return (
    <div className="space-y-5">
      <SectionIntro
        title="Scroll System"
        description="Configure human-paced vertical scrolling profiles, read intervals, and cruise durations."
        actions={
          <Button variant="primary" onClick={() => void handleSave(draft)}>
            <Check className="w-4 h-4" />
            Save Profile
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Panel className="xl:col-span-7">
          <PanelHeader title="Scroll System Settings" subtitle="Tune distance, cadence, and reading dwell time" />
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel>Scroll Mode</FieldLabel>
                <SelectInput
                  value={draft.mode}
                  onChange={(e) => setDraft({ ...draft, mode: e.target.value as ScrollConfig['mode'] })}
                >
                  <option value="natural">Natural</option>
                  <option value="smooth">Smooth</option>
                  <option value="stepped">Stepped</option>
                  <option value="instant">Instant</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Scroll Direction</FieldLabel>
                <SelectInput
                  value={draft.direction}
                  onChange={(e) => setDraft({ ...draft, direction: e.target.value as ScrollConfig['direction'] })}
                >
                  <option value="both">Both Directions</option>
                  <option value="down">Down Only</option>
                  <option value="up">Up Only</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Scroll Distance (px)</FieldLabel>
                <TextInput
                  type="number"
                  min={100}
                  max={20000}
                  value={draft.distancePx}
                  onChange={(e) => setDraft({ ...draft, distancePx: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Cruise Duration (ms)</FieldLabel>
                <TextInput
                  type="number"
                  min={500}
                  max={600000}
                  value={draft.cruiseDurationMs}
                  onChange={(e) => setDraft({ ...draft, cruiseDurationMs: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Pages to Open</FieldLabel>
                <TextInput
                  type="number"
                  min={1}
                  max={20}
                  value={draft.pagesToOpen}
                  onChange={(e) => setDraft({ ...draft, pagesToOpen: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Read Time (ms)</FieldLabel>
                <TextInput
                  type="number"
                  min={500}
                  max={600000}
                  value={draft.readTimeMs}
                  onChange={(e) => setDraft({ ...draft, readTimeMs: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Scroll Amount (px)</FieldLabel>
                <TextInput
                  type="number"
                  min={10}
                  max={2000}
                  value={draft.scrollAmountPx}
                  onChange={(e) => setDraft({ ...draft, scrollAmountPx: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Stay Time (ms)</FieldLabel>
                <TextInput
                  type="number"
                  min={1000}
                  max={3600000}
                  value={draft.stayTimeMs}
                  onChange={(e) => setDraft({ ...draft, stayTimeMs: Number(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
          </div>
        </Panel>

        <div className="xl:col-span-5 space-y-5">
          <Panel>
            <PanelHeader title="Scroll System Control" subtitle="Enable automation and preview cadence" />
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Scroll System Status</div>
                  <div
                    className={`text-xs font-medium mt-0.5 ${
                      draft.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {draft.enabled ? 'Enabled' : 'Disabled'}
                  </div>
                </div>
                <Switch
                  checked={draft.enabled}
                  onChange={(next) => void handleSave({ ...draft, enabled: next })}
                  label="Toggle scroll system"
                />
              </div>

              <Button variant="secondary" className="w-full" onClick={togglePreview}>
                <Eye className="w-4 h-4" />
                {previewing ? 'Stop Preview' : 'Preview Settings'}
              </Button>

              {previewing && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>{draft.mode} · {draft.direction}</span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                  <div className="relative h-28 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden p-2">
                    <div
                      className="space-y-2 transition-transform duration-150"
                      style={{ transform: `translateY(-${progress * 0.55}%)` }}
                    >
                      {Array.from({ length: 10 }).map((_, idx) => (
                        <div key={idx} className="h-3 rounded bg-slate-200 dark:bg-slate-800" style={{ width: `${65 + (idx % 3) * 12}%` }} />
                      ))}
                    </div>
                    <div
                      className="absolute right-1.5 w-1.5 h-6 rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-150"
                      style={{ top: `calc(${progress * 0.72}% + 4px)` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Automation Logs" subtitle="Recent scroll profile updates" />
            <div className="p-4">
              <div className="h-36 overflow-y-auto rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-xs leading-5">
                {scrollLogs.length === 0 ? (
                  <div className="text-slate-500">Scroll system ready. Save changes to log profile updates.</div>
                ) : (
                  scrollLogs.map((l) => (
                    <div key={l.id}>
                      <span className="text-slate-500">[{l.timestamp}]</span>{' '}
                      <span className="text-teal-400">{l.level}</span> {l.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
