import React, { useEffect, useState } from 'react';
import { Check, XCircle } from 'lucide-react';
import type { InternalLinksConfig } from '../../shared/types.ts';
import { Button, FieldLabel, Modal, TextInput } from './ui.tsx';

export function InternalLinksModal({
  open,
  onClose,
  value,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  value: InternalLinksConfig;
  onSave: (next: InternalLinksConfig) => Promise<void>;
}) {
  const [linksToOpen, setLinksToOpen] = useState(value.linksToOpen);
  const [openDelayMs, setOpenDelayMs] = useState(value.openDelayMs);
  const [readingTimeMs, setReadingTimeMs] = useState(value.readingTimeMs);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setLinksToOpen(value.linksToOpen);
      setOpenDelayMs(value.openDelayMs);
      setReadingTimeMs(value.readingTimeMs);
    }
  }, [open, value]);

  const submit = async (enabled: boolean) => {
    setSaving(true);
    try {
      await onSave({
        enabled,
        linksToOpen: Math.max(1, Math.min(20, Number(linksToOpen) || 1)),
        openDelayMs: Math.max(100, Math.min(60000, Number(openDelayMs) || 1000)),
        readingTimeMs: Math.max(500, Math.min(300000, Number(readingTimeMs) || 3000)),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Internal Links Navigator"
      subtitle="Control how many same-origin links are followed after page scroll completes."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div>
          <FieldLabel>How many internal links to open</FieldLabel>
          <TextInput
            type="number"
            min={1}
            max={20}
            value={linksToOpen}
            onChange={(e) => setLinksToOpen(Number(e.target.value))}
            className="text-center text-lg font-semibold font-mono tabular-nums h-12"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            After scrolling finishes, up to this many unique internal links are visited.
          </p>
        </div>

        <div>
          <FieldLabel>Link Open Delay (ms)</FieldLabel>
          <TextInput
            type="number"
            min={100}
            max={60000}
            value={openDelayMs}
            onChange={(e) => setOpenDelayMs(Number(e.target.value))}
            className="font-mono tabular-nums"
          />
        </div>

        <div>
          <FieldLabel>Reading Time per Link (ms)</FieldLabel>
          <TextInput
            type="number"
            min={500}
            max={300000}
            value={readingTimeMs}
            onChange={(e) => setReadingTimeMs(Number(e.target.value))}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <Button variant="primary" onClick={() => submit(true)} disabled={saving}>
            <Check className="w-4 h-4" />
            Enable
          </Button>
          <Button variant="danger" onClick={() => submit(false)} disabled={saving}>
            <XCircle className="w-4 h-4" />
            Disable
          </Button>
        </div>

        <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
          Current status:{' '}
          <span className={value.enabled ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-600 dark:text-rose-400 font-medium'}>
            {value.enabled ? 'Enabled' : 'Disabled'}
          </span>
        </p>
      </div>
    </Modal>
  );
}
