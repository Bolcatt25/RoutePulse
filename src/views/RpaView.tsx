import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileCode2,
  FolderPlus,
  GripVertical,
  Keyboard,
  Layers,
  MousePointerClick,
  Play,
  Plug,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Square,
  Terminal,
  Timer,
  Trash2,
  Upload,
  UserCog,
  Workflow,
  X,
} from 'lucide-react';
import type {
  BrowserProfile,
  LogEntry,
  NavView,
  RpaAction,
  RpaAfterBrowserPolicy,
  RpaAfterTabPolicy,
  RpaDebugRun,
  RpaOnErrorPolicy,
  RpaOperationCategory,
  RpaOperationType,
  RpaRecording,
} from '../../shared/types.ts';
import {
  RPA_CATEGORIES,
  RPA_OPERATIONS,
  createDefaultAction,
  getOperationDef,
  getOperationLabel,
  summarizeAction,
} from '../../shared/rpaCatalog.ts';
import { apiFetch, downloadTextFile, formatBytes } from '../lib/api.ts';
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
  Switch,
  TextInput,
} from '../components/ui.tsx';

const CATEGORY_ICONS: Record<RpaOperationCategory, React.ComponentType<{ className?: string }>> = {
  web: MousePointerClick,
  keyboard: Keyboard,
  waits: Timer,
  get_data: Database,
  data_processing: FileCode2,
  profile: UserCog,
  process: Workflow,
  third_party: Plug,
};

const DRAFT_DND_MIME = 'application/x-routepulse-op';
const STEP_DND_MIME = 'application/x-routepulse-step';

export interface RpaSavePayload {
  id?: string;
  name: string;
  description?: string;
  group: string;
  targetUrl: string;
  speed: number;
  durationSec: number;
  onError: RpaOnErrorPolicy;
  retryCount: number;
  afterTab: RpaAfterTabPolicy;
  afterBrowser: RpaAfterBrowserPolicy;
  targetProfileId: string | null;
  actions: RpaAction[];
}

export function RpaView({
  recordings,
  groups,
  logs,
  onSaveProcess,
  onDeleteProcess,
  onCreateGroup,
  onNavigate,
  onNotify,
  onStateChanged,
}: {
  recordings: RpaRecording[];
  groups: string[];
  logs: LogEntry[];
  onSaveProcess: (payload: RpaSavePayload) => Promise<RpaRecording>;
  onDeleteProcess: (id: string) => Promise<void>;
  onCreateGroup: (name: string) => Promise<void>;
  onNavigate: (view: NavView) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onStateChanged: () => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<'builder' | 'saved'>('builder');

  // Operations palette state
  const [paletteQuery, setPaletteQuery] = useState('');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    web: true,
    keyboard: true,
    waits: true,
    get_data: true,
    data_processing: false,
    profile: false,
    process: true,
    third_party: false,
  });

  // Builder draft state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [processName, setProcessName] = useState('');
  const [processGroup, setProcessGroup] = useState('Ungrouped');
  const [targetUrl, setTargetUrl] = useState('');
  const [speed, setSpeed] = useState(1);
  const [onError, setOnError] = useState<RpaOnErrorPolicy>('skip');
  const [retryCount, setRetryCount] = useState(1);
  const [afterTab, setAfterTab] = useState<RpaAfterTabPolicy>('clear');
  const [afterBrowser, setAfterBrowser] = useState<RpaAfterBrowserPolicy>('quit');
  const [steps, setSteps] = useState<RpaAction[]>([]);
  const [stepFilter, setStepFilter] = useState('');
  const [canvasDragActive, setCanvasDragActive] = useState(false);

  // Profiles for live execution
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Step inspector modal
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  // Debug execution & logs
  const [debugOpen, setDebugOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [latestRun, setLatestRun] = useState<RpaDebugRun | null>(null);
  const [previewShot, setPreviewShot] = useState<{ label: string; base64: string } | null>(null);

  // Import modal (Append / Replace JSON)
  const [importOpen, setImportOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('replace');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  // Saved processes filter
  const [savedSearch, setSavedSearch] = useState('');
  const [savedGroupFilter, setSavedGroupFilter] = useState('all');

  const loadProfiles = useCallback(async () => {
    try {
      const overview = await apiFetch<{ profiles: BrowserProfile[] }>('/api/browser-engine/overview');
      setProfiles(overview.profiles);
      setSelectedProfileId((prev) => {
        if (prev && overview.profiles.some((p) => p.id === prev)) return prev;
        return overview.profiles[0]?.id ?? '';
      });
    } catch {
      // silent retry on next user action
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
    void apiFetch<{ active: RpaDebugRun | null; history: RpaDebugRun[] }>('/api/rpa/run/status')
      .then((res) => {
        if (res.active) setLatestRun(res.active);
        else if (res.history[0]) setLatestRun(res.history[0]);
      })
      .catch(() => {});
  }, [loadProfiles]);

  // Poll while a run is active
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      void apiFetch<{ active: RpaDebugRun | null }>('/api/rpa/run/status')
        .then((res) => {
          if (res.active) {
            setLatestRun({ ...res.active });
            if (res.active.status !== 'running') {
              setRunning(false);
            }
          }
        })
        .catch(() => {});
    }, 900);
    return () => clearInterval(id);
  }, [running]);

  const filteredOperations = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return RPA_OPERATIONS;
    return RPA_OPERATIONS.filter(
      (op) =>
        op.label.toLowerCase().includes(q) ||
        op.description.toLowerCase().includes(q) ||
        op.category.toLowerCase().includes(q)
    );
  }, [paletteQuery]);

  const visibleSteps = useMemo(() => {
    const q = stepFilter.trim().toLowerCase();
    if (!q) return steps.map((step, index) => ({ step, index }));
    return steps
      .map((step, index) => ({ step, index }))
      .filter(({ step }) => {
        const label = getOperationLabel(step.type, step.label).toLowerCase();
        return (
          label.includes(q) ||
          summarizeAction(step).toLowerCase().includes(q) ||
          (step.comment ?? '').toLowerCase().includes(q)
        );
      });
  }, [steps, stepFilter]);

  const inspectedStep = useMemo(
    () => (inspectedId ? steps.find((s) => s.id === inspectedId) ?? null : null),
    [inspectedId, steps]
  );

  const filteredSaved = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return recordings.filter((rec) => {
      const grp = rec.group || 'Ungrouped';
      if (savedGroupFilter !== 'all' && grp !== savedGroupFilter) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        grp.toLowerCase().includes(q) ||
        (rec.targetUrl || '').toLowerCase().includes(q)
      );
    });
  }, [recordings, savedSearch, savedGroupFilter]);

  const rpaLogs = useMemo(
    () => logs.filter((l) => l.source.toLowerCase().includes('rpa')).slice(-30).reverse(),
    [logs]
  );

  const totalSavedSteps = useMemo(
    () => recordings.reduce((sum, r) => sum + r.actions.length, 0),
    [recordings]
  );

  const addStepByType = (type: RpaOperationType, insertAt?: number) => {
    const next = createDefaultAction(type, steps.length * 500);
    setSteps((prev) => {
      if (insertAt === undefined || insertAt < 0 || insertAt >= prev.length) {
        return [...prev, next];
      }
      const copy = [...prev];
      copy.splice(insertAt, 0, next);
      return copy;
    });
  };

  const updateStep = (id: string, patch: Partial<RpaAction>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const updateStepParam = (id: string, key: string, value: string | number | boolean) => {
    setSteps((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              selector: key === 'selector' && typeof value === 'string' ? value : s.selector,
              value: (key === 'url' || key === 'value' || key === 'script' || key === 'key' || key === 'combo') && typeof value === 'string'
                ? value
                : s.value,
              params: { ...(s.params ?? {}), [key]: value },
            }
          : s
      )
    );
  };

  const moveStep = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= steps.length || fromIndex === toIndex) return;
    setSteps((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  };

  const duplicateStep = (index: number) => {
    setSteps((prev) => {
      const src = prev[index];
      if (!src) return prev;
      const clone: RpaAction = {
        ...src,
        id: crypto.randomUUID(),
        params: { ...(src.params ?? {}) },
      };
      const copy = [...prev];
      copy.splice(index + 1, 0, clone);
      return copy;
    });
  };

  const removeStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
    if (inspectedId === id) setInspectedId(null);
  };

  const resetBuilder = () => {
    setEditingId(null);
    setProcessName('');
    setProcessGroup('Ungrouped');
    setTargetUrl('');
    setSpeed(1);
    setOnError('skip');
    setRetryCount(1);
    setAfterTab('clear');
    setAfterBrowser('quit');
    setSteps([]);
    setStepFilter('');
  };

  const loadIntoBuilder = (rec: RpaRecording) => {
    setEditingId(rec.id);
    setProcessName(rec.name);
    setProcessGroup(rec.group || 'Ungrouped');
    setTargetUrl(rec.targetUrl || '');
    setSpeed(rec.speed || 1);
    setOnError(rec.onError || 'skip');
    setRetryCount(rec.retryCount || 1);
    setAfterTab(rec.afterTab || 'clear');
    setAfterBrowser(rec.afterBrowser || 'quit');
    if (rec.targetProfileId && profiles.some((p) => p.id === rec.targetProfileId)) {
      setSelectedProfileId(rec.targetProfileId);
    }
    setSteps(
      rec.actions.map((a) => ({
        ...a,
        id: a.id || crypto.randomUUID(),
        enabled: a.enabled ?? true,
        params: { ...(a.params ?? {}) },
      }))
    );
    setActiveTab('builder');
    onNotify(`Loaded "${rec.name}" into Process Builder.`, 'info');
  };

  const loadStarterTemplate = (template: 'audit' | 'form') => {
    if (template === 'audit') {
      const s1 = createDefaultAction('access_website', 0);
      s1.params = { url: 'https://example.com', waitUntil: 'domcontentloaded', timeoutMs: 20000 };
      s1.value = 'https://example.com';
      const s2 = createDefaultAction('get_url', 500);
      s2.outputVar = 'final_url';
      const s3 = createDefaultAction('get_element', 1000);
      s3.params = { selector: 'p', mode: 'text', attribute: '', timeoutMs: 10000 };
      s3.selector = 'p';
      s3.outputVar = 'summary_text';
      const s4 = createDefaultAction('screenshot', 1500);
      s4.params = { fullPage: false, selector: '' };
      setProcessName('Example Page Verification');
      setTargetUrl('https://example.com');
      setSteps([s1, s2, s3, s4]);
    } else {
      const s1 = createDefaultAction('access_website', 0);
      s1.params = { url: 'https://httpbin.org/forms/post', waitUntil: 'domcontentloaded', timeoutMs: 20000 };
      s1.value = 'https://httpbin.org/forms/post';
      const s2 = createDefaultAction('input', 500);
      s2.params = { selector: 'input[name="custname"]', value: 'QA Tester', clearFirst: true, delayMs: 0 };
      s2.selector = 'input[name="custname"]';
      s2.value = 'QA Tester';
      const s3 = createDefaultAction('wait_time', 1000);
      s3.params = { ms: 400 };
      const s4 = createDefaultAction('screenshot', 1500);
      s4.params = { fullPage: true, selector: '' };
      setProcessName('Form Input Smoke Test');
      setTargetUrl('https://httpbin.org/forms/post');
      setSteps([s1, s2, s3, s4]);
    }
    onNotify('Starter workflow loaded. Click Debug to run it on a browser profile.', 'info');
  };

  const handleSave = async () => {
    const cleanName = processName.trim() || `Process · ${new Date().toLocaleTimeString()}`;
    setSaving(true);
    try {
      const saved = await onSaveProcess({
        id: editingId ?? undefined,
        name: cleanName,
        group: processGroup,
        targetUrl: targetUrl.trim(),
        speed,
        durationSec: 0,
        onError,
        retryCount,
        afterTab,
        afterBrowser,
        targetProfileId: selectedProfileId || null,
        actions: steps,
      });
      setEditingId(saved.id);
      setProcessName(saved.name);
      onNotify(editingId ? `Updated "${saved.name}".` : `Saved "${saved.name}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save process.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportDraft = () => {
    const payload = {
      name: processName.trim() || 'routepulse-process',
      group: processGroup,
      targetUrl: targetUrl.trim(),
      speed,
      onError,
      retryCount,
      afterTab,
      afterBrowser,
      actions: steps,
      exportedAt: new Date().toISOString(),
    };
    const fileName = `${(processName.trim() || 'routepulse-process').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
    downloadTextFile(fileName, JSON.stringify(payload, null, 2), 'application/json');
    onNotify(`Exported ${steps.length} step(s) as JSON.`, 'success');
  };

  const handleApplyImport = () => {
    try {
      const parsed = JSON.parse(importJsonText) as Partial<RpaRecording> | RpaAction[];
      const incoming = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.actions)
          ? parsed.actions
          : null;
      if (!incoming) {
        throw new Error('JSON must contain an "actions" array or be an array of steps.');
      }
      const normalized: RpaAction[] = incoming.map((a, idx) => ({
        id: crypto.randomUUID(),
        type: (a.type || 'wait_time') as RpaOperationType,
        label: a.label || getOperationLabel(a.type || 'wait_time'),
        category: a.category || getOperationDef(a.type || 'wait_time')?.category || 'web',
        selector: typeof a.selector === 'string' ? a.selector : '',
        value: typeof a.value === 'string' ? a.value : '',
        timestampMs: Number(a.timestampMs) || idx * 500,
        enabled: a.enabled ?? true,
        params: a.params && typeof a.params === 'object' ? { ...a.params } : {},
        outputVar: typeof a.outputVar === 'string' ? a.outputVar : '',
        comment: typeof a.comment === 'string' ? a.comment : '',
      }));

      if (importMode === 'append') {
        setSteps((prev) => [...prev, ...normalized]);
      } else {
        setSteps(normalized);
        if (!Array.isArray(parsed)) {
          if (parsed.name) setProcessName(parsed.name);
          if (parsed.group) setProcessGroup(parsed.group);
          if (parsed.targetUrl) setTargetUrl(parsed.targetUrl);
          if (parsed.onError) setOnError(parsed.onError);
          if (parsed.afterTab) setAfterTab(parsed.afterTab);
          if (parsed.afterBrowser) setAfterBrowser(parsed.afterBrowser);
        }
      }
      setImportOpen(false);
      setImportJsonText('');
      onNotify(`${importMode === 'append' ? 'Appended' : 'Loaded'} ${normalized.length} step(s).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid process JSON.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportJsonText(text);
    } finally {
      e.target.value = '';
    }
  };

  const handleRunDebug = async (overrideRec?: RpaRecording) => {
    const runActions = overrideRec ? overrideRec.actions : steps;
    if (runActions.length === 0) {
      onNotify('Add at least one operation before running Debug.', 'error');
      return;
    }
    if (!selectedProfileId) {
      onNotify('Create a browser profile in Browsers first to execute workflows.', 'error');
      return;
    }
    setRunning(true);
    setDebugOpen(true);
    if (overrideRec) setActiveTab('builder');
    try {
      const res = await apiFetch<{ ok: boolean; run: RpaDebugRun }>('/api/rpa/run', {
        method: 'POST',
        body: JSON.stringify({
          processId: overrideRec?.id ?? editingId,
          processName: overrideRec?.name ?? (processName.trim() || 'Debug Run'),
          profileId: overrideRec?.targetProfileId && profiles.some((p) => p.id === overrideRec.targetProfileId)
            ? overrideRec.targetProfileId
            : selectedProfileId,
          targetUrl: overrideRec?.targetUrl ?? targetUrl.trim(),
          speed: overrideRec?.speed ?? speed,
          onError: overrideRec?.onError ?? onError,
          retryCount: overrideRec?.retryCount ?? retryCount,
          afterTab: overrideRec?.afterTab ?? afterTab,
          afterBrowser: overrideRec?.afterBrowser ?? afterBrowser,
          actions: runActions,
        }),
      });
      setLatestRun(res.run);
      await onStateChanged();
      await loadProfiles();
      onNotify(
        res.run.status === 'completed'
          ? `Debug completed: ${res.run.completedSteps} ok, ${res.run.failedSteps} failed.`
          : `Debug finished with status: ${res.run.status}.`,
        res.run.failedSteps === 0 && res.run.status === 'completed' ? 'success' : 'error'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Debug execution failed.', 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleStopDebug = async () => {
    try {
      await apiFetch('/api/rpa/run/stop', { method: 'POST' });
      onNotify('Stop requested for active RPA run.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not stop run.', 'error');
    }
  };

  const handleAddGroup = async () => {
    const clean = newGroupName.trim();
    if (!clean) return;
    try {
      await onCreateGroup(clean);
      setProcessGroup(clean);
      setNewGroupName('');
      setGroupModalOpen(false);
      onNotify(`Created group "${clean}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create group.', 'error');
    }
  };

  const allGroupOptions = useMemo(() => {
    const set = new Set<string>(['Ungrouped', ...groups]);
    for (const r of recordings) {
      if (r.group) set.add(r.group);
    }
    return Array.from(set);
  }, [groups, recordings]);

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0">
        <SectionIntro
          title="RPA Automation"
          description="Compose drag-and-drop browser workflows, configure error and cleanup policies, and debug live against Playwright profiles."
          actions={
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('builder')}
                className={`px-3 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'builder'
                    ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Process Builder
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('saved')}
                className={`px-3 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'saved'
                    ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Saved Processes ({recordings.length})
              </button>
            </div>
          }
        />
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
      {activeTab === 'builder' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Operations Palette */}
          <Panel className="xl:col-span-3 flex flex-col xl:max-h-[760px]">
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800/80 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Operations</h2>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">{filteredOperations.length}</span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Keyword search"
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                />
              </div>
            </div>

            <div className="p-2.5 overflow-y-auto flex-1 space-y-1.5 max-h-[420px] xl:max-h-none">
              {RPA_CATEGORIES.map((cat) => {
                const items = filteredOperations.filter((op) => op.category === cat.id);
                if (items.length === 0) return null;
                const Icon = CATEGORY_ICONS[cat.id];
                const isOpen = paletteQuery.trim().length > 0 || expandedCats[cat.id];
                return (
                  <div key={cat.id} className="rounded-lg border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/30">
                    <button
                      type="button"
                      onClick={() => setExpandedCats((prev) => ({ ...prev, [cat.id]: !isOpen }))}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span className="truncate">{cat.label}</span>
                      </span>
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-2 pb-2 space-y-1">
                        {items.map((op) => (
                          <div
                            key={op.type}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(DRAFT_DND_MIME, op.type);
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            title={op.description}
                            className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-teal-500/60 cursor-grab active:cursor-grabbing transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                {op.label}
                              </div>
                              {op.runtimeSupport === 'config-required' && (
                                <div className="text-[10px] text-amber-600 dark:text-amber-400">API config required</div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => addStepByType(op.type)}
                              aria-label={`Add ${op.label}`}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/15 shrink-0 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* Right: Process Canvas & Controls */}
          <div className="xl:col-span-9 space-y-4 min-w-0">
            <Panel>
              {/* Top Bar: Process(N) + Toolbar */}
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap font-mono tabular-nums">
                    Process({steps.length})
                  </span>
                  <div className="relative flex-1 max-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={stepFilter}
                      onChange={(e) => setStepFilter(e.target.value)}
                      placeholder="Search for operations"
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {running ? (
                    <Button size="sm" variant="danger" onClick={() => void handleStopDebug()}>
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => void handleRunDebug()}
                      disabled={steps.length === 0}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Debug
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setDebugOpen((o) => !o)}>
                    <Terminal className="w-3.5 h-3.5" />
                    Debug logs
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
                    <Upload className="w-3.5 h-3.5" />
                    Import
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleExportDraft} disabled={steps.length === 0}>
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => void handleSave()} disabled={saving}>
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </div>

              {/* Meta & Policy Controls */}
              <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/30 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <FieldLabel htmlFor="rpa-name">Process name</FieldLabel>
                    <TextInput
                      id="rpa-name"
                      placeholder="e.g. Checkout Flow Verification"
                      value={processName}
                      onChange={(e) => setProcessName(e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <FieldLabel htmlFor="rpa-group">Select group</FieldLabel>
                    <div className="flex gap-1.5">
                      <SelectInput
                        id="rpa-group"
                        value={processGroup}
                        onChange={(e) => setProcessGroup(e.target.value)}
                      >
                        {allGroupOptions.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </SelectInput>
                      <button
                        type="button"
                        onClick={() => setGroupModalOpen(true)}
                        title="Create group"
                        aria-label="Create group"
                        className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                      >
                        <FolderPlus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-3">
                    <FieldLabel htmlFor="rpa-profile">Target profile</FieldLabel>
                    {profiles.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('browsers')}
                        className="w-full h-9 px-3 rounded-lg border border-dashed border-amber-400 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-200 text-left truncate"
                      >
                        + Create profile in Browsers
                      </button>
                    ) : (
                      <SelectInput
                        id="rpa-profile"
                        value={selectedProfileId}
                        onChange={(e) => setSelectedProfileId(e.target.value)}
                      >
                        {profiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.browserId}{p.running ? ' · running' : ''})
                          </option>
                        ))}
                      </SelectInput>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-3">
                    <FieldLabel htmlFor="rpa-onerror">On-error</FieldLabel>
                    <SelectInput
                      id="rpa-onerror"
                      value={onError}
                      onChange={(e) => setOnError(e.target.value as RpaOnErrorPolicy)}
                    >
                      <option value="skip">Skip</option>
                      <option value="stop">Stop</option>
                      <option value="retry">Retry</option>
                    </SelectInput>
                  </div>
                  {onError === 'retry' && (
                    <div className="md:col-span-2">
                      <FieldLabel htmlFor="rpa-retries">Retries</FieldLabel>
                      <SelectInput
                        id="rpa-retries"
                        value={retryCount}
                        onChange={(e) => setRetryCount(Number(e.target.value))}
                      >
                        <option value={1}>1 retry</option>
                        <option value={2}>2 retries</option>
                        <option value={3}>3 retries</option>
                      </SelectInput>
                    </div>
                  )}
                  <div className={onError === 'retry' ? 'md:col-span-5' : 'md:col-span-6'}>
                    <FieldLabel>After task completes</FieldLabel>
                    <div className="grid grid-cols-2 gap-2">
                      <SelectInput
                        value={afterTab}
                        onChange={(e) => setAfterTab(e.target.value as RpaAfterTabPolicy)}
                        aria-label="Tab cleanup policy"
                      >
                        <option value="clear">Clear tab</option>
                        <option value="keep">Keep tab</option>
                      </SelectInput>
                      <SelectInput
                        value={afterBrowser}
                        onChange={(e) => setAfterBrowser(e.target.value as RpaAfterBrowserPolicy)}
                        aria-label="Browser cleanup policy"
                      >
                        <option value="quit">Quit browser</option>
                        <option value="keep">Keep browser</option>
                      </SelectInput>
                    </div>
                  </div>
                  <div className={onError === 'retry' ? 'md:col-span-2' : 'md:col-span-3'}>
                    <FieldLabel htmlFor="rpa-speed">Speed</FieldLabel>
                    <SelectInput
                      id="rpa-speed"
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                    >
                      <option value={0.5}>0.5×</option>
                      <option value={1}>1×</option>
                      <option value={2}>2×</option>
                      <option value={4}>4×</option>
                    </SelectInput>
                  </div>
                </div>
              </div>

              {/* Drag-and-Drop Process Canvas */}
              <div className="p-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCanvasDragActive(true);
                  }}
                  onDragLeave={() => setCanvasDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setCanvasDragActive(false);
                    const opType = e.dataTransfer.getData(DRAFT_DND_MIME);
                    if (opType) {
                      addStepByType(opType as RpaOperationType);
                      return;
                    }
                    const fromIdxRaw = e.dataTransfer.getData(STEP_DND_MIME);
                    if (fromIdxRaw !== '') {
                      const fromIdx = Number(fromIdxRaw);
                      if (Number.isInteger(fromIdx)) moveStep(fromIdx, steps.length - 1);
                    }
                  }}
                  className={`min-h-[340px] rounded-xl border-2 border-dashed p-3 transition-colors ${
                    canvasDragActive
                      ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/25'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                  }`}
                >
                  {steps.length === 0 ? (
                    <div className="min-h-[310px] flex flex-col items-center justify-center text-center px-6">
                      <svg
                        width="112"
                        height="68"
                        viewBox="0 0 112 68"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className="mb-3 text-slate-300 dark:text-slate-700"
                        aria-hidden="true"
                      >
                        <rect x="6" y="14" width="40" height="32" rx="4" stroke="currentColor" strokeWidth="1.5" className="fill-white dark:fill-slate-900" />
                        <rect x="6" y="14" width="40" height="8" rx="4" className="fill-slate-100 dark:fill-slate-800" />
                        <circle cx="14" cy="18" r="1.4" className="fill-slate-300 dark:fill-slate-600" />
                        <circle cx="20" cy="18" r="1.4" className="fill-slate-300 dark:fill-slate-600" />
                        <polygon points="23,28 23,38 32,33" className="fill-teal-500/70" />
                        <rect x="34" y="6" width="44" height="32" rx="4" stroke="currentColor" strokeWidth="1.5" className="fill-white dark:fill-slate-900" />
                        <rect x="34" y="6" width="44" height="8" rx="4" className="fill-slate-100 dark:fill-slate-800" />
                        <rect x="42" y="21" width="28" height="3" rx="1.5" className="fill-slate-200 dark:fill-slate-700" />
                        <rect x="42" y="27" width="18" height="3" rx="1.5" className="fill-slate-200 dark:fill-slate-700" />
                        <rect x="64" y="22" width="42" height="30" rx="4" stroke="currentColor" strokeWidth="1.5" className="fill-white dark:fill-slate-900" />
                        <rect x="72" y="34" width="26" height="9" rx="2" className="fill-teal-500/20 stroke-teal-500/60" strokeWidth="1" />
                        <path d="M90 42L96 54L92.5 53.5L90.5 57L88.5 56L90.5 52.5L87.5 52L90 42Z" className="fill-teal-600 dark:fill-teal-400" />
                      </svg>
                      <div className="text-sm font-medium text-teal-700 dark:text-teal-400">
                        Drag an operation to this area to add a step
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                        Or click the + button next to any operation on the left. Start quickly with a template below:
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                        <Button size="sm" variant="secondary" onClick={() => loadStarterTemplate('audit')}>
                          <Layers className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          Page Check + Screenshot
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => loadStarterTemplate('form')}>
                          <MousePointerClick className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          Form Smoke Test
                        </Button>
                      </div>
                    </div>
                  ) : visibleSteps.length === 0 ? (
                    <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                      No steps match "{stepFilter}".
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {visibleSteps.map(({ step, index }) => {
                        const def = getOperationDef(step.type);
                        const label = getOperationLabel(step.type, step.label);
                        const CatIcon = CATEGORY_ICONS[step.category || def?.category || 'web'];
                        const disabled = step.enabled === false;
                        return (
                          <div
                            key={step.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(STEP_DND_MIME, String(index));
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setCanvasDragActive(false);
                              const opType = e.dataTransfer.getData(DRAFT_DND_MIME);
                              if (opType) {
                                addStepByType(opType as RpaOperationType, index);
                                return;
                              }
                              const fromRaw = e.dataTransfer.getData(STEP_DND_MIME);
                              if (fromRaw !== '') {
                                const fromIdx = Number(fromRaw);
                                if (Number.isInteger(fromIdx)) moveStep(fromIdx, index);
                              }
                            }}
                            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border bg-white dark:bg-[#111827] transition-colors ${
                              disabled
                                ? 'border-slate-200/70 dark:border-slate-800/70 opacity-60'
                                : 'border-slate-200 dark:border-slate-800 hover:border-teal-500/60'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <GripVertical className="w-4 h-4 text-slate-300 dark:text-slate-600 cursor-grab shrink-0" />
                              <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                                {index + 1}
                              </span>
                              <CatIcon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                              <button
                                type="button"
                                onClick={() => setInspectedId(step.id)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {label}
                                  </span>
                                  {step.outputVar && (
                                    <span className="text-[11px] font-mono text-teal-600 dark:text-teal-400 truncate">
                                      → {`{{${step.outputVar}}}`}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                                  {summarizeAction(step)}
                                </div>
                              </button>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <Switch
                                checked={!disabled}
                                onChange={(checked) => updateStep(step.id, { enabled: checked })}
                                label={`Enable step ${index + 1}`}
                              />
                              <button
                                type="button"
                                onClick={() => moveStep(index, index - 1)}
                                disabled={index === 0}
                                title="Move up"
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveStep(index, index + 1)}
                                disabled={index === steps.length - 1}
                                title="Move down"
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setInspectedId(step.id)}
                                title="Configure step"
                                className="p-1.5 rounded-md text-slate-400 hover:text-teal-600 dark:hover:text-teal-400"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateStep(index)}
                                title="Duplicate step"
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeStep(step.id)}
                                title="Delete step"
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Bottom Action Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Button variant="primary" onClick={() => void handleSave()} disabled={saving}>
                      {editingId ? 'Save Changes' : 'Add'}
                    </Button>
                    <Button variant="ghost" onClick={resetBuilder}>
                      Cancel
                    </Button>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {steps.filter((s) => s.enabled !== false).length} active · {steps.length} total step(s)
                    {editingId ? ' · Editing saved process' : ' · New draft'}
                  </div>
                </div>
              </div>
            </Panel>

            {/* Debug Logs Panel */}
            {debugOpen && (
              <Panel>
                <PanelHeader
                  title="Debug logs"
                  subtitle={
                    latestRun
                      ? `${latestRun.processName} · ${latestRun.status} · ${latestRun.completedSteps} ok / ${latestRun.failedSteps} failed / ${latestRun.skippedSteps} skipped`
                      : 'Execute Debug to see live Playwright step results'
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => setDebugOpen(false)}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label="Close debug logs"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  }
                />
                <div className="p-4 space-y-4">
                  {!latestRun ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      No debug run recorded yet. Choose a browser profile and click Debug.
                    </div>
                  ) : (
                    <>
                      {latestRun.error && (
                        <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
                          {latestRun.error}
                        </div>
                      )}

                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg max-h-80 overflow-y-auto">
                        {latestRun.results.map((r, i) => (
                          <div key={`${r.stepId}-${i}`} className="px-3.5 py-2.5 text-xs flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-slate-400 tabular-nums">#{r.index}</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{r.label}</span>
                                <span
                                  className={`font-medium capitalize ${
                                    r.status === 'success' || r.status === 'retried'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : r.status === 'error'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {r.status}
                                </span>
                                {r.attempts && r.attempts > 1 && (
                                  <span className="text-[11px] font-mono text-slate-400">({r.attempts} tries)</span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words">
                                {r.error || r.output || '—'}
                              </div>
                              {r.screenshotBase64 && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewShot({ label: `${r.label} (#${r.index})`, base64: r.screenshotBase64! })}
                                  className="inline-flex items-center gap-2 mt-1 text-[11px] font-medium text-teal-600 dark:text-teal-400 hover:underline"
                                >
                                  View captured screenshot
                                </button>
                              )}
                            </div>
                            <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                              {r.durationMs}ms
                            </span>
                          </div>
                        ))}
                      </div>

                      {Object.keys(latestRun.variables).length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                            Extracted Variables
                          </div>
                          <div className="rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-[11px] max-h-32 overflow-y-auto space-y-1">
                            {Object.entries(latestRun.variables).map(([k, v]) => (
                              <div key={k} className="truncate">
                                <span className="text-teal-400">{k}</span>: {v}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {latestRun.exportedFiles.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {latestRun.exportedFiles.map((f, idx) => (
                            <Button
                              key={`${f.name}-${idx}`}
                              size="sm"
                              variant="secondary"
                              onClick={() => downloadTextFile(f.name, f.content, f.mime)}
                            >
                              <Download className="w-3.5 h-3.5" />
                              {f.name} ({formatBytes(f.sizeBytes)})
                            </Button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </Panel>
            )}
          </div>
        </div>
      ) : (
        /* Saved Processes Tab */
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Saved Processes" value={recordings.length} tone="accent" />
            <KpiCard label="Total Steps" value={totalSavedSteps} />
            <KpiCard label="Groups" value={groups.length} />
            <KpiCard
              label="Last Run Status"
              value={latestRun ? latestRun.status : 'Idle'}
              tone={
                latestRun?.status === 'completed'
                  ? 'success'
                  : latestRun?.status === 'failed'
                    ? 'danger'
                    : 'default'
              }
            />
          </div>

          <Panel>
            <PanelHeader
              title="Process Library"
              subtitle={`${filteredSaved.length} of ${recordings.length} workflow(s)`}
              action={
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                    placeholder="Filter processes..."
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 w-40"
                  />
                  <select
                    value={savedGroupFilter}
                    onChange={(e) => setSavedGroupFilter(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="all">All groups</option>
                    {allGroupOptions.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              }
            />

            {filteredSaved.length === 0 ? (
              <EmptyState
                title="No saved processes found"
                description="Switch to Process Builder to drag operations, configure policies, and save reusable browser workflows."
                action={
                  <Button variant="primary" size="sm" onClick={() => setActiveTab('builder')}>
                    Open Process Builder
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredSaved.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rec.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {rec.group || 'Ungrouped'} · {rec.actions.length} steps · on-error: {rec.onError || 'skip'} · after: {rec.afterTab || 'clear'}/{rec.afterBrowser || 'quit'}
                        {rec.lastPlayedAt ? ` · last run ${new Date(rec.lastPlayedAt).toLocaleString()}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <Button size="sm" variant="success" onClick={() => void handleRunDebug(rec)} disabled={running}>
                        <Play className="w-3 h-3 fill-current" />
                        Run
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => loadIntoBuilder(rec)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          downloadTextFile(
                            `${rec.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`,
                            JSON.stringify(rec, null, 2),
                            'application/json'
                          )
                        }
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void onDeleteProcess(rec.id)}>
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
            <PanelHeader title="RPA Activity Console" subtitle="Recent workflow engine events" />
            <div className="p-4">
              <div className="h-36 overflow-y-auto rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-xs leading-5">
                {rpaLogs.length === 0 ? (
                  <div className="text-slate-500">RPA engine ready. No workflow logs yet.</div>
                ) : (
                  rpaLogs.map((l) => (
                    <div key={l.id}>
                      <span className="text-slate-500">[{l.timestamp}]</span>{' '}
                      <span
                        className={
                          l.level === 'ERROR'
                            ? 'text-rose-400'
                            : l.level === 'WARNING'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }
                      >
                        {l.level}
                      </span>{' '}
                      {l.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </Panel>
        </div>
      )}
      </div>

      {/* Step Inspector Modal */}
      <Modal
        open={Boolean(inspectedStep)}
        onClose={() => setInspectedId(null)}
        title={inspectedStep ? getOperationLabel(inspectedStep.type, inspectedStep.label) : 'Step settings'}
        subtitle={inspectedStep ? getOperationDef(inspectedStep.type)?.description : undefined}
        maxWidth="max-w-lg"
      >
        {inspectedStep && (() => {
          const def = getOperationDef(inspectedStep.type);
          const params = inspectedStep.params ?? {};
          return (
            <div className="space-y-4">
              {def?.runtimeSupport === 'config-required' && (
                <div className="px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
                  This connector requires server-side API credentials configured in your environment before running live.
                </div>
              )}

              <div>
                <FieldLabel htmlFor="step-label">Display label</FieldLabel>
                <TextInput
                  id="step-label"
                  value={inspectedStep.label ?? getOperationLabel(inspectedStep.type)}
                  onChange={(e) => updateStep(inspectedStep.id, { label: e.target.value })}
                />
              </div>

              {(def?.fields ?? []).map((f) => {
                const current = params[f.key] ?? f.defaultValue ?? (f.type === 'checkbox' ? false : '');
                if (f.type === 'checkbox') {
                  return (
                    <div key={f.key} className="flex items-center justify-between gap-3 py-1">
                      <div>
                        <div className="text-xs font-medium text-slate-700 dark:text-slate-200">{f.label}</div>
                        {f.hint && <div className="text-[11px] text-slate-500">{f.hint}</div>}
                      </div>
                      <Switch
                        checked={Boolean(current)}
                        onChange={(checked) => updateStepParam(inspectedStep.id, f.key, checked)}
                        label={f.label}
                      />
                    </div>
                  );
                }
                if (f.type === 'select') {
                  return (
                    <div key={f.key}>
                      <FieldLabel>{f.label}</FieldLabel>
                      <SelectInput
                        value={String(current)}
                        onChange={(e) => updateStepParam(inspectedStep.id, f.key, e.target.value)}
                      >
                        {(f.options ?? []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </SelectInput>
                      {f.hint && <p className="text-[11px] text-slate-500 mt-1">{f.hint}</p>}
                    </div>
                  );
                }
                if (f.type === 'textarea') {
                  return (
                    <div key={f.key}>
                      <FieldLabel>{f.label}</FieldLabel>
                      <textarea
                        rows={4}
                        value={String(current)}
                        placeholder={f.placeholder}
                        onChange={(e) => updateStepParam(inspectedStep.id, f.key, e.target.value)}
                        className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                      />
                      {f.hint && <p className="text-[11px] text-slate-500 mt-1">{f.hint}</p>}
                    </div>
                  );
                }
                return (
                  <div key={f.key}>
                    <FieldLabel>{f.label}</FieldLabel>
                    <TextInput
                      type={f.type === 'number' ? 'number' : 'text'}
                      value={String(current)}
                      placeholder={f.placeholder}
                      onChange={(e) =>
                        updateStepParam(
                          inspectedStep.id,
                          f.key,
                          f.type === 'number' ? Number(e.target.value) : e.target.value
                        )
                      }
                      className={f.type === 'number' ? 'font-mono tabular-nums' : ''}
                    />
                    {f.hint && <p className="text-[11px] text-slate-500 mt-1">{f.hint}</p>}
                  </div>
                );
              })}

              {def?.supportsOutputVar && (
                <div>
                  <FieldLabel htmlFor="step-outvar">Save result to variable (optional)</FieldLabel>
                  <TextInput
                    id="step-outvar"
                    placeholder="e.g. heading_text (use later as {{heading_text}})"
                    value={inspectedStep.outputVar ?? ''}
                    onChange={(e) =>
                      updateStep(inspectedStep.id, {
                        outputVar: e.target.value.replace(/[^a-zA-Z0-9_]/g, ''),
                      })
                    }
                    className="font-mono"
                  />
                </div>
              )}

              <div>
                <FieldLabel htmlFor="step-comment">Comment (optional)</FieldLabel>
                <TextInput
                  id="step-comment"
                  placeholder="Why this step exists..."
                  value={inspectedStep.comment ?? ''}
                  onChange={(e) => updateStep(inspectedStep.id, { comment: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button variant="primary" onClick={() => setInspectedId(null)}>
                  Done
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Import JSON Modal (Append / Replace) */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import"
        subtitle="Paste a process JSON payload or load a JSON file from disk."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <FieldLabel htmlFor="import-json">Process JSON</FieldLabel>
              <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
              >
                Load JSON file
              </button>
            </div>
            <textarea
              id="import-json"
              rows={7}
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder="Please paste the JSON of the corresponding process here"
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
            />
          </div>

          <div className="flex items-center gap-6">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Imported content</span>
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="import-mode"
                checked={importMode === 'append'}
                onChange={() => setImportMode('append')}
                className="text-teal-600 focus:ring-teal-500"
              />
              Append
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="import-mode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
                className="text-teal-600 focus:ring-teal-500"
              />
              Replace
            </label>
          </div>

          <div className="flex items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button variant="primary" onClick={handleApplyImport}>
              OK
            </Button>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      {/* New Group Modal */}
      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title="New Process Group"
        subtitle="Organize reusable workflows by project or environment."
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <div>
            <FieldLabel htmlFor="new-group-name">Group name</FieldLabel>
            <TextInput
              id="new-group-name"
              placeholder="e.g. Regression Suite"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleAddGroup()}>
              Create Group
            </Button>
          </div>
        </div>
      </Modal>

      {/* Screenshot Preview Modal */}
      <Modal
        open={Boolean(previewShot)}
        onClose={() => setPreviewShot(null)}
        title={previewShot?.label ?? 'Screenshot'}
        subtitle="Captured directly from the active Playwright browser page."
        maxWidth="max-w-3xl"
      >
        {previewShot && (
          <div className="space-y-3">
            <img
              src={`data:image/png;base64,${previewShot.base64}`}
              alt={previewShot.label}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900"
            />
            <div className="flex justify-end">
              <a
                href={`data:image/png;base64,${previewShot.base64}`}
                download="routepulse-rpa-screenshot.png"
                className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
