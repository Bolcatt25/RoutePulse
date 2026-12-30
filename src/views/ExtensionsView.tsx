import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  FolderOpen,
  Lock,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ExtensionCategory, ExtensionRecord } from '../../shared/types.ts';
import type { RecommendedExtensionTemplate } from '../../shared/extensionsCatalog.ts';
import { apiFetch } from '../lib/api.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  Modal,
  Panel,
  SectionIntro,
  SelectInput,
  Switch,
  TextInput,
} from '../components/ui.tsx';

interface ExtensionsPayload {
  categories: ('All' | ExtensionCategory)[];
  recommended: RecommendedExtensionTemplate[];
  team: ExtensionRecord[];
}

const ACCENT_OPTIONS = ['#0D9488', '#0284C7', '#2563EB', '#4F46E5', '#059669', '#EA580C', '#DC2626', '#334155'];

function ExtensionLogo({
  iconUrl,
  name,
  shortCode,
  accent,
}: {
  iconUrl?: string;
  name: string;
  shortCode: string;
  accent?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (iconUrl && !failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-sm">
        <img
          src={iconUrl}
          alt={`${name} logo`}
          className="w-full h-full object-contain rounded-lg"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-xs font-bold font-mono shrink-0 shadow-sm"
      style={{ backgroundColor: accent || '#0D9488' }}
    >
      {shortCode}
    </div>
  );
}

export function ExtensionsView({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'team' | 'recommended'>('recommended');
  const [categories, setCategories] = useState<('All' | ExtensionCategory)[]>(['All']);
  const [recommended, setRecommended] = useState<RecommendedExtensionTemplate[]>([]);
  const [team, setTeam] = useState<ExtensionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | ExtensionCategory>('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add / Edit extension modal
  const [modalOpen, setModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'cws' | 'upload'>('cws');
  const [cwsUrl, setCwsUrl] = useState('');
  const [editing, setEditing] = useState<ExtensionRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<ExtensionCategory>('Tools');
  const [formUrl, setFormUrl] = useState('');
  const [formLocalPath, setFormLocalPath] = useState('');
  const [formAccent, setFormAccent] = useState('#0D9488');
  const [saving, setSaving] = useState(false);

  const loadExtensions = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await apiFetch<ExtensionsPayload>('/api/extensions');
      setCategories(data.categories);
      setRecommended(data.recommended);
      setTeam(data.team);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load extensions.', 'error');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadExtensions();
  }, [loadExtensions]);

  const teamIds = useMemo(() => new Set(team.map((e) => e.id)), [team]);

  const filteredRecommended = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recommended.filter((ext) => {
      if (category !== 'All' && ext.category !== category) return false;
      if (!q) return true;
      return (
        ext.name.toLowerCase().includes(q) ||
        ext.description.toLowerCase().includes(q) ||
        ext.category.toLowerCase().includes(q)
      );
    });
  }, [recommended, search, category]);

  const filteredTeam = useMemo(() => {
    const q = search.trim().toLowerCase();
    return team.filter((ext) => {
      if (category !== 'All' && ext.category !== category) return false;
      if (!q) return true;
      return (
        ext.name.toLowerCase().includes(q) ||
        ext.description.toLowerCase().includes(q) ||
        ext.category.toLowerCase().includes(q)
      );
    });
  }, [team, search, category]);

  const selectableCategories = categories.filter((c): c is ExtensionCategory => c !== 'All');

  const handleAddRecommended = async (ext: RecommendedExtensionTemplate) => {
    setBusyId(ext.id);
    try {
      await apiFetch<ExtensionRecord>('/api/extensions/team', {
        method: 'POST',
        body: JSON.stringify({ recommendedId: ext.id }),
      });
      await loadExtensions(true);
      onNotify(`Added "${ext.name}" to Team extensions.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add extension.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (ext: ExtensionRecord, enabled: boolean) => {
    setBusyId(ext.id);
    try {
      await apiFetch<ExtensionRecord>(`/api/extensions/team/${ext.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await loadExtensions(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update extension.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (ext: ExtensionRecord) => {
    setBusyId(ext.id);
    try {
      await apiFetch(`/api/extensions/team/${ext.id}`, { method: 'DELETE' });
      await loadExtensions(true);
      onNotify(`Removed "${ext.name}" from Team extensions.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove extension.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openCreateModal = () => {
    setEditing(null);
    setAddMode('cws');
    setCwsUrl('');
    setFormName('');
    setFormDesc('');
    setFormCategory('Tools');
    setFormUrl('');
    setFormLocalPath('');
    setFormAccent('#0D9488');
    setModalOpen(true);
  };

  const openEditModal = (ext: ExtensionRecord) => {
    setEditing(ext);
    setAddMode('upload');
    setFormName(ext.name);
    setFormDesc(ext.description);
    setFormCategory(ext.category);
    setFormUrl(ext.providerUrl ?? '');
    setFormLocalPath(ext.localPath ?? '');
    setFormAccent(ext.accent || '#0D9488');
    setModalOpen(true);
  };

  const handleManifestFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; description?: string };
      if (parsed.name && typeof parsed.name === 'string') setFormName(parsed.name.slice(0, 100));
      if (parsed.description && typeof parsed.description === 'string') {
        setFormDesc(parsed.description.slice(0, 320));
      }
      onNotify(`Loaded metadata from ${file.name}.`, 'success');
    } catch {
      onNotify('Could not read manifest.json. Make sure it is valid JSON.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveModal = async () => {
    if (!editing && addMode === 'cws') {
      const trimmed = cwsUrl.trim();
      if (!trimmed) {
        onNotify('Enter a Chrome Web Store extension URL.', 'error');
        return;
      }
      setSaving(true);
      try {
        const added = await apiFetch<ExtensionRecord>('/api/extensions/from-cws', {
          method: 'POST',
          body: JSON.stringify({ url: trimmed, category: formCategory }),
        });
        onNotify(`Added "${added.name}" from Chrome Web Store.`, 'success');
        setTab('team');
        setModalOpen(false);
        await loadExtensions(true);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to add extension from Chrome Web Store.', 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!formName.trim() && !editing?.builtIn) {
      onNotify('Enter an extension name.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/extensions/team/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: editing.builtIn ? undefined : formName.trim(),
            description: editing.builtIn ? undefined : formDesc.trim(),
            category: editing.builtIn ? undefined : formCategory,
            providerUrl: formUrl.trim(),
            localPath: formLocalPath.trim(),
          }),
        });
        onNotify(`Updated "${editing.name}".`, 'success');
      } else {
        await apiFetch('/api/extensions/team', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            description: formDesc.trim(),
            category: formCategory,
            providerUrl: formUrl.trim(),
            localPath: formLocalPath.trim(),
            accent: formAccent,
          }),
        });
        onNotify(`Added custom extension "${formName.trim()}".`, 'success');
        setTab('team');
      }
      setModalOpen(false);
      await loadExtensions(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save extension.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0 space-y-4">
        <SectionIntro
        title="Extensions"
        description="Manage built-in, recommended, and custom browser extensions loaded across your profiles."
        actions={
          <>
            <a
              href="https://chromewebstore.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Chrome Web Store
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <Button size="sm" variant="primary" onClick={openCreateModal}>
              <Plus className="w-3.5 h-3.5" />
              Add Extension
            </Button>
          </>
        }
      />

      {/* Tabs: Team / Recommended */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6">
        {(
          [
            { id: 'team', label: 'Team', count: team.length },
            { id: 'recommended', label: 'Recommended', count: recommended.length },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative pb-2.5 text-sm font-medium transition-colors flex items-center gap-2 ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
              <span
                className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                  active
                    ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {item.count}
              </span>
              {active && (
                <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-teal-600 dark:bg-teal-400 rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* Search + Chrome Web Store helper */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keyword search"
            className="pl-9"
          />
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Didn&apos;t find extensions you want?{' '}
          <a
            href="https://chromewebstore.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-600 dark:text-teal-400 hover:underline font-medium"
          >
            Look up in Chrome Web Store.
          </a>
        </div>
      </div>

      {/* Category Filter Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors border ${
                active
                  ? 'bg-teal-50 border-teal-600 text-teal-700 dark:bg-teal-500/15 dark:border-teal-500 dark:text-teal-300'
                  : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 overscroll-contain">
      {/* Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : tab === 'recommended' ? (
        filteredRecommended.length === 0 ? (
          <Panel className="p-8">
            <EmptyState
              title="No matching extensions"
              description="Try another keyword or category, or add your own custom extension."
              action={
                <Button size="sm" variant="primary" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  Add Custom Extension
                </Button>
              }
            />
          </Panel>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredRecommended.map((ext) => {
              const added = teamIds.has(ext.id);
              const busy = busyId === ext.id;
              return (
                <Panel
                  key={ext.id}
                  className="p-4 flex flex-col justify-between gap-4 hover:border-teal-500/40 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <ExtensionLogo
                          iconUrl={ext.iconUrl}
                          name={ext.name}
                          shortCode={ext.shortCode}
                          accent={ext.accent}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                            {ext.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">{ext.category}</div>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={added ? 'secondary' : 'primary'}
                        disabled={added || busy}
                        onClick={() => void handleAddRecommended(ext)}
                        className="shrink-0 h-7 px-2.5 text-xs"
                      >
                        {added ? (
                          <>
                            <Check className="w-3 h-3" />
                            Added
                          </>
                        ) : busy ? (
                          '...'
                        ) : (
                          'Add'
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3">
                      {ext.description}
                    </p>
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <span>Provider:</span>
                    {ext.providerUrl ? (
                      <a
                        href={ext.providerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-600 dark:text-teal-400 hover:underline truncate"
                      >
                        {ext.provider}
                      </a>
                    ) : (
                      <span className="font-medium text-teal-700 dark:text-teal-400 truncate">
                        {ext.provider}
                      </span>
                    )}
                  </div>
                </Panel>
              );
            })}
          </div>
        )
      ) : filteredTeam.length === 0 ? (
        <Panel className="p-8">
          <EmptyState
            title="No team extensions found"
            description="Add extensions from the Recommended tab or upload/link your own custom unpacked extension folder."
            action={
              <Button size="sm" variant="primary" onClick={() => setTab('recommended')}>
                Browse Recommended
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTeam.map((ext) => {
            const busy = busyId === ext.id;
            return (
              <Panel
                key={ext.id}
                className="p-4 flex flex-col justify-between gap-4 hover:border-teal-500/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <ExtensionLogo
                        iconUrl={ext.iconUrl}
                        name={ext.name}
                        shortCode={ext.shortCode}
                        accent={ext.accent}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                          {ext.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">{ext.category}</div>
                      </div>
                    </div>
                    <Switch
                      checked={ext.enabled}
                      onChange={(next) => void handleToggleEnabled(ext, next)}
                      label={`Toggle ${ext.name}`}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3">
                    {ext.description}
                  </p>
                  {ext.localPath && (
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-800/60 rounded-lg px-2 py-1 truncate">
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      <span className="truncate" title={ext.localPath}>{ext.localPath}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {ext.builtIn ? 'Built-in' : ext.provider}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(ext)}
                      disabled={busy}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title={ext.builtIn ? 'View details / local path' : 'Edit extension'}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {!ext.builtIn && (
                      <button
                        type="button"
                        onClick={() => void handleRemove(ext)}
                        disabled={busy}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        title="Remove from team extensions"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
      </div>

      {/* Add / Edit Extension Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add extension'}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          {!editing && (
            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-2 sm:gap-4 items-center">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:text-right">
                Type
              </div>
              <div className="inline-flex w-fit rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => setAddMode('upload')}
                  className={`px-3.5 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    addMode === 'upload'
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-sm border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Upload file
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('cws')}
                  className={`px-3.5 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    addMode === 'cws'
                      ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Chrome Web Store
                </button>
              </div>
            </div>
          )}

          {!editing && addMode === 'cws' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-2 sm:gap-4 items-start">
                <label
                  htmlFor="cws-url"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:text-right sm:pt-2.5 leading-snug"
                >
                  <span className="text-rose-500 mr-1">*</span>
                  URL of extension
                </label>
                <div className="space-y-3 min-w-0">
                  <TextInput
                    id="cws-url"
                    placeholder="Chrome Web Store URL"
                    value={cwsUrl}
                    onChange={(e) => setCwsUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveModal();
                      }
                    }}
                  />

                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3">
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">Note:</div>
                      <div>1. Please use a network that can access the Chrome Web Store to add the extension.</div>
                      <div>2. This extension is provided by a third party; all rights are reserved by them.</div>
                      <div>
                        3. Visit{' '}
                        <a
                          href="https://chromewebstore.google.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-600 dark:text-teal-400 hover:underline font-medium"
                        >
                          Chrome Web Store
                        </a>
                        , and copy the link of the extension you want to add.
                      </div>
                    </div>

                    {/* Visual example of Chrome Web Store URL */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden shadow-xs">
                      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <RotateCw className="w-3 h-3 shrink-0 text-slate-400" />
                        <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                          <Lock className="w-3 h-3 shrink-0 text-slate-400" />
                          <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                            chromewebstore.google.com/detail/volume-master/jghecgabfgfdldnmbfkhmffcabddioke
                          </span>
                        </div>
                      </div>
                      <div className="px-4 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          chrome web store
                        </span>
                        <div className="flex items-center gap-4 text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">Discover</span>
                          <span className="font-semibold text-teal-600 dark:text-teal-400 border-b-2 border-teal-600 dark:border-teal-400 pb-0.5">
                            Extensions
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">Themes</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {!editing?.builtIn && (
                <>
                  {!editing && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2.5">
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        Have an unpacked extension? Load its <code>manifest.json</code> to auto-fill name &amp; description.
                      </div>
                      <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-teal-700 dark:text-teal-400 cursor-pointer shrink-0 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        Choose manifest
                        <input
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={(e) => void handleManifestFile(e)}
                        />
                      </label>
                    </div>
                  )}

                  <div>
                    <FieldLabel htmlFor="ext-name">Extension Name</FieldLabel>
                    <TextInput
                      id="ext-name"
                      placeholder="e.g. JSON Viewer Pro"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                    />
                  </div>

                  <div>
                    <FieldLabel htmlFor="ext-category">Category</FieldLabel>
                    <SelectInput
                      id="ext-category"
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value as ExtensionCategory)}
                    >
                      {selectableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </SelectInput>
                  </div>

                  <div>
                    <FieldLabel htmlFor="ext-desc">Description</FieldLabel>
                    <textarea
                      id="ext-desc"
                      rows={2}
                      placeholder="What does this extension do?"
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                    />
                  </div>

                  {!editing && (
                    <div>
                      <FieldLabel>Badge Color</FieldLabel>
                      <div className="flex flex-wrap items-center gap-2">
                        {ACCENT_OPTIONS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setFormAccent(hex)}
                            className={`w-7 h-7 rounded-lg transition-transform ${
                              formAccent === hex ? 'ring-2 ring-offset-2 ring-teal-500 scale-105' : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                            aria-label={`Select color ${hex}`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <FieldLabel htmlFor="ext-url">Store / Reference URL (optional)</FieldLabel>
                <TextInput
                  id="ext-url"
                  placeholder="https://chromewebstore.google.com/detail/..."
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="ext-local">Local Unpacked Extension Folder (optional)</FieldLabel>
                <TextInput
                  id="ext-local"
                  placeholder="e.g. C:\Extensions\my-extension"
                  value={formLocalPath}
                  onChange={(e) => setFormLocalPath(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  When running on your desktop, any enabled extension with a valid unpacked folder containing <code>manifest.json</code> is automatically loaded into Chromium profiles.
                </p>
              </div>
            </div>
          )}

          <div
            className={`flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 ${
              !editing && addMode === 'cws' ? 'sm:pl-[136px]' : 'justify-start'
            }`}
          >
            <Button variant="primary" onClick={() => void handleSaveModal()} disabled={saving} className="min-w-[84px]">
              {saving ? 'Adding...' : 'OK'}
            </Button>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
