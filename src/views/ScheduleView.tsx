import React, { useState } from 'react';
import { Play, Square, Trash2 } from 'lucide-react';
import type { LogEntry, ScheduleItem, TrafficMode } from '../../shared/types.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  Panel,
  PanelHeader,
  SectionIntro,
  SelectInput,
  Switch,
  TextInput,
} from '../components/ui.tsx';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ScheduleView({
  schedules,
  logs,
  onCreate,
  onToggle,
  onDelete,
  onNotify,
}: {
  schedules: ScheduleItem[];
  logs: LogEntry[];
  onCreate: (payload: {
    name: string;
    type: ScheduleItem['type'];
    delayHours: number;
    delayMinutes: number;
    delaySeconds: number;
    runAtIso: string | null;
    weekdays: string[];
    timeOfDay: string;
    trafficMode: TrafficMode;
    targetUrl: string;
    threads: number;
    sessions: number;
    keyword: string;
    referrerPlatform: string;
    headless: boolean;
  }) => Promise<void>;
  onToggle: (id: string, active: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [type, setType] = useState<ScheduleItem['type']>('delay');
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(10);
  const [seconds, setSeconds] = useState(0);
  const [weekdays, setWeekdays] = useState<string[]>(['Mon', 'Wed', 'Fri']);
  const [timeOfDay, setTimeOfDay] = useState('09:00');
  const [trafficMode, setTrafficMode] = useState<TrafficMode>('direct');
  const [targetUrl, setTargetUrl] = useState('');
  const [threads, setThreads] = useState(5);
  const [sessions, setSessions] = useState(10);
  const [keyword, setKeyword] = useState('');
  const [referrerPlatform, setReferrerPlatform] = useState('Random');
  const [headless, setHeadless] = useState(true);

  const scheduleLogs = logs.filter((l) => l.source.toLowerCase().includes('schedule')).slice(-15).reverse();

  const toggleDay = (day: string) => {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const handleActivate = async () => {
    if (!targetUrl.trim()) {
      onNotify('Enter a target URL before activating a schedule.', 'error');
      return;
    }
    try {
      await onCreate({
        name: `${trafficMode.toUpperCase()} → ${targetUrl.trim()}`,
        type,
        delayHours: Number(hours) || 0,
        delayMinutes: Number(minutes) || 0,
        delaySeconds: Number(seconds) || 0,
        runAtIso: null,
        weekdays,
        timeOfDay,
        trafficMode,
        targetUrl: targetUrl.trim(),
        threads: Math.max(1, Number(threads) || 1),
        sessions: Math.max(1, Number(sessions) || 1),
        keyword: keyword.trim(),
        referrerPlatform,
        headless,
      });
      setTargetUrl('');
      onNotify('Schedule activated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create schedule.', 'error');
    }
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0">
        <SectionIntro
          title="Schedule"
          description="Schedule automated runs using delay timers, exact timestamps, or recurring weekly plans."
        />
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
      <Panel>
        <PanelHeader
          title="Schedule Automation"
          subtitle={schedules.some((s) => s.active) ? `${schedules.filter((s) => s.active).length} active` : 'No active schedule'}
        />
        <div className="p-5 space-y-4">
          <div>
            <FieldLabel>Schedule Type</FieldLabel>
            <SelectInput value={type} onChange={(e) => setType(e.target.value as ScheduleItem['type'])}>
              <option value="delay">After Delay (Timer)</option>
              <option value="specific">Specific Time</option>
              <option value="weekly">Weekly Recurring</option>
            </SelectInput>
          </div>

          {type === 'delay' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <FieldLabel>Hours</FieldLabel>
                <TextInput type="number" min={0} max={168} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="font-mono tabular-nums" />
              </div>
              <div>
                <FieldLabel>Minutes</FieldLabel>
                <TextInput type="number" min={0} max={59} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="font-mono tabular-nums" />
              </div>
              <div>
                <FieldLabel>Seconds</FieldLabel>
                <TextInput type="number" min={0} max={59} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className="font-mono tabular-nums" />
              </div>
            </div>
          )}

          {type === 'weekly' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const active = weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`h-8 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              <div className="w-40">
                <FieldLabel>Time of Day</FieldLabel>
                <TextInput type="time" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} />
              </div>
            </div>
          )}

          {type === 'specific' && (
            <div className="w-48">
              <FieldLabel>Run Time</FieldLabel>
              <TextInput type="time" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <Button variant="success" onClick={() => void handleActivate()}>
              <Play className="w-4 h-4 fill-current" />
              Activate Schedule
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setTargetUrl('');
                setHours(0);
                setMinutes(10);
                setSeconds(0);
              }}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Reset Form
            </Button>
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Automation Settings" subtitle="Parameters used when the schedule triggers" />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Traffic Mode</FieldLabel>
            <SelectInput value={trafficMode} onChange={(e) => setTrafficMode(e.target.value as TrafficMode)}>
              <option value="direct">Direct Traffic</option>
              <option value="organic">Organic Search</option>
              <option value="referral">Referral Traffic</option>
              <option value="maps">Google Maps</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Threads</FieldLabel>
            <TextInput type="number" min={1} max={100} value={threads} onChange={(e) => setThreads(Number(e.target.value))} className="font-mono tabular-nums" />
          </div>
          <div>
            <FieldLabel>Target URL</FieldLabel>
            <TextInput placeholder="https://example.com" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Sessions</FieldLabel>
            <TextInput type="number" min={1} value={sessions} onChange={(e) => setSessions(Number(e.target.value))} className="font-mono tabular-nums" />
          </div>
          <div>
            <FieldLabel>Keyword (Organic)</FieldLabel>
            <TextInput placeholder="Search keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Referrer Platform</FieldLabel>
            <SelectInput value={referrerPlatform} onChange={(e) => setReferrerPlatform(e.target.value)}>
              <option value="Random">Random</option>
              <option value="Reddit">Reddit</option>
              <option value="LinkedIn">LinkedIn</option>
              <option value="X">X / Twitter</option>
              <option value="HackerNews">Hacker News</option>
            </SelectInput>
          </div>
          <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-sm text-slate-700 dark:text-slate-300">Headless Mode</span>
            <Switch checked={headless} onChange={setHeadless} label="Headless mode" />
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Saved Schedules" subtitle={`${schedules.length} configured`} />
        {schedules.length === 0 ? (
          <EmptyState title="No saved schedules" description="Configure a delay or recurring schedule above to save it here." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {schedules.map((s) => (
              <div key={s.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate font-mono">{s.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                    {s.type} · {s.sessions} sessions · {s.threads} threads · {s.active ? 'Active' : 'Paused'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button size="sm" variant={s.active ? 'secondary' : 'success'} onClick={() => void onToggle(s.id, !s.active)}>
                    {s.active ? 'Pause' : 'Resume'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void onDelete(s.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader title="Console" subtitle="Schedule activity" />
        <div className="p-4">
          <div className="h-28 overflow-y-auto rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-xs leading-5">
            {scheduleLogs.length === 0 ? (
              <div className="text-slate-500">Schedule ready. Configure settings and activate a schedule.</div>
            ) : (
              scheduleLogs.map((l) => (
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
  );
}
