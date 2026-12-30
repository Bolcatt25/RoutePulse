import React, { useMemo, useState } from 'react';
import { Play, Plus, Search, Square, Trash2 } from 'lucide-react';
import type { Campaign, EngineStatus, TrafficMode } from '../../shared/types.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  KpiCard,
  Modal,
  Panel,
  PanelHeader,
  SectionIntro,
  SelectInput,
  TextInput,
} from '../components/ui.tsx';

export function CampaignsView({
  campaigns,
  engine,
  onCreate,
  onDelete,
  onStart,
  onStop,
  onNotify,
}: {
  campaigns: Campaign[];
  engine: EngineStatus;
  onCreate: (payload: {
    name: string;
    category: string;
    url: string;
    trafficMode: TrafficMode;
    sessionsTarget: number;
    pagesPerSession: number;
    threads: number;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onStart: (id: string) => Promise<void>;
  onStop: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Web Monitoring');
  const [url, setUrl] = useState('');
  const [trafficMode, setTrafficMode] = useState<TrafficMode>('direct');
  const [sessionsTarget, setSessionsTarget] = useState(50);
  const [pagesPerSession, setPagesPerSession] = useState(3);
  const [threads, setThreads] = useState(5);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter(
      (c) => c.name.toLowerCase().includes(q) || c.url.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [campaigns, search]);

  const activeCount = campaigns.filter((c) => c.status === 'active' || engine.activeCampaignId === c.id && engine.running).length;
  const totalSessions = campaigns.reduce((acc, c) => acc + c.sessionsCompleted, 0);
  const totalVisits = campaigns.reduce((acc, c) => acc + c.visitsCompleted, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) {
      onNotify('Campaign name and target URL are required.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        category: category.trim() || 'General',
        url: url.trim(),
        trafficMode,
        sessionsTarget: Math.max(1, Number(sessionsTarget) || 10),
        pagesPerSession: Math.max(1, Number(pagesPerSession) || 1),
        threads: Math.max(1, Number(threads) || 1),
      });
      setModalOpen(false);
      setName('');
      setUrl('');
      onNotify('Campaign created.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create campaign.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionIntro
        title="Campaigns"
        description="Manage, launch, and monitor multi-session routing profiles backed by your validated proxy pool."
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" />
            New Campaign
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Campaigns" value={campaigns.length} subtext="Saved configurations" tone="accent" />
        <KpiCard label="Active Now" value={activeCount} subtext={activeCount > 0 ? 'Running' : 'Idle'} tone="success" />
        <KpiCard label="Completed Sessions" value={totalSessions.toLocaleString()} subtext="Across all runs" tone="warning" />
        <KpiCard label="Total Visits" value={totalVisits.toLocaleString()} subtext="Requests dispatched" />
      </div>

      <Panel>
        <PanelHeader
          title="All Campaigns"
          subtitle={`${filtered.length} shown`}
          action={
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <TextInput
                placeholder="Search campaigns..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
          }
        />

        {filtered.length === 0 ? (
          <EmptyState
            title="No campaigns yet"
            description="Create a campaign profile to organize target URLs, traffic modes, and session budgets."
            action={
              <Button variant="primary" onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" />
                Create First Campaign
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filtered.map((camp) => {
              const isRunning = engine.running && engine.activeCampaignId === camp.id;
              return (
                <div
                  key={camp.id}
                  className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {camp.name}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {camp.category}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                      <span
                        className={`text-xs font-medium capitalize ${
                          isRunning
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : camp.status === 'completed'
                              ? 'text-teal-600 dark:text-teal-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isRunning ? 'Running' : camp.status}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                      {camp.url} · {camp.trafficMode}
                    </div>
                  </div>

                  <div className="flex items-center gap-6 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {camp.sessionsCompleted} / {camp.sessionsTarget}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Sessions</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {camp.visitsCompleted}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Visits</div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isRunning ? (
                        <Button size="sm" variant="danger" onClick={onStop}>
                          <Square className="w-3 h-3 fill-current" />
                          Stop
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => void onStart(camp.id)}
                          disabled={engine.running}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Run
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => void onDelete(camp.id)}>
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        Delete
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Campaign"
        subtitle="Define a target website and traffic mode. Runs will use validated working proxies."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="c-name">Campaign Name</FieldLabel>
            <TextInput
              id="c-name"
              placeholder="e.g. Regional Availability Check"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <FieldLabel htmlFor="c-url">Target Website URL</FieldLabel>
            <TextInput
              id="c-url"
              type="url"
              placeholder="https://example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="c-cat">Category</FieldLabel>
              <TextInput
                id="c-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="c-mode">Traffic Mode</FieldLabel>
              <SelectInput
                id="c-mode"
                value={trafficMode}
                onChange={(e) => setTrafficMode(e.target.value as TrafficMode)}
              >
                <option value="direct">Direct Traffic</option>
                <option value="organic">Organic Search</option>
                <option value="referral">Referral Traffic</option>
                <option value="maps">Google Maps</option>
              </SelectInput>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel>Sessions</FieldLabel>
              <TextInput
                type="number"
                min={1}
                value={sessionsTarget}
                onChange={(e) => setSessionsTarget(Number(e.target.value))}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Pages / Session</FieldLabel>
              <TextInput
                type="number"
                min={1}
                value={pagesPerSession}
                onChange={(e) => setPagesPerSession(Number(e.target.value))}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Threads</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={100}
                value={threads}
                onChange={(e) => setThreads(Number(e.target.value))}
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Campaign'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
