import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { VisitTimingConfig } from '../../shared/types.ts';
import { Button, FieldLabel, Modal, TextInput } from './ui.tsx';

const PRESET_SECONDS = [10, 20, 30, 60];

export function VisitTimingModal({
  open,
  onClose,
  value,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  value: VisitTimingConfig;
  onSave: (next: VisitTimingConfig) => Promise<void>;
}) {
  const [draft, setDraft] = useState<VisitTimingConfig>(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  const setNum = (key: keyof VisitTimingConfig, raw: string) => {
    const n = Math.max(0, Number(raw) || 0);
    setDraft((prev) => ({ ...prev, [key]: Math.floor(n) }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Visit Time Control"
      subtitle="Configure page dwell durations, internal link pacing, and Maps step timings."
      maxWidth="max-w-xl"
    >
      <div className="space-y-6">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Main Page Visit Time</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
            Duration spent on the landing page per session.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {PRESET_SECONDS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, mainPageSeconds: sec }))}
                className={`h-8 px-3 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                  draft.mainPageSeconds === sec
                    ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {sec}s
              </button>
            ))}
            <div className="flex items-center gap-2 ml-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Custom (s):</span>
              <TextInput
                type="number"
                min={1}
                max={3600}
                value={draft.mainPageSeconds}
                onChange={(e) => setNum('mainPageSeconds', e.target.value)}
                className="w-24 h-8 font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Internal Link Visit Time</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
            Duration spent on each subsequent internal page.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {PRESET_SECONDS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, internalLinkSeconds: sec }))}
                className={`h-8 px-3 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                  draft.internalLinkSeconds === sec
                    ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {sec}s
              </button>
            ))}
            <div className="flex items-center gap-2 ml-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Custom (s):</span>
              <TextInput
                type="number"
                min={1}
                max={3600}
                value={draft.internalLinkSeconds}
                onChange={(e) => setNum('internalLinkSeconds', e.target.value)}
                className="w-24 h-8 font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Maps Timing Control</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
            Step delays and retry cadence for local business lookup mode.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Maps Load Wait (sec)</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={300}
                value={draft.mapsLoadWaitSec}
                onChange={(e) => setNum('mapsLoadWaitSec', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Search Result Wait (sec)</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={300}
                value={draft.searchResultWaitSec}
                onChange={(e) => setNum('searchResultWaitSec', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Website Load Wait (sec)</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={300}
                value={draft.websiteLoadWaitSec}
                onChange={(e) => setNum('websiteLoadWaitSec', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Typing Speed (ms/key)</FieldLabel>
              <TextInput
                type="number"
                min={10}
                max={1000}
                value={draft.typingSpeedMs}
                onChange={(e) => setNum('typingSpeedMs', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Retry Attempts</FieldLabel>
              <TextInput
                type="number"
                min={0}
                max={10}
                value={draft.retryAttempts}
                onChange={(e) => setNum('retryAttempts', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div>
              <FieldLabel>Retry Delay (sec)</FieldLabel>
              <TextInput
                type="number"
                min={1}
                max={300}
                value={draft.retryDelaySec}
                onChange={(e) => setNum('retryDelaySec', e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Main {draft.mainPageSeconds}s · Internal {draft.internalLinkSeconds}s · Maps {draft.mapsLoadWaitSec}/{draft.searchResultWaitSec}/{draft.websiteLoadWaitSec}s
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSave} disabled={saving}>
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
