'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

export type DateRangeValue = { from: string; to: string };

export function defaultDateRange(days = 30): DateRangeValue {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { from, to };
}

export function EntityDateRangeBar({
  value,
  onApply,
  busy,
  presets,
}: {
  value: DateRangeValue;
  onApply: (next: DateRangeValue) => void;
  busy?: boolean;
  presets?: Array<{ label: string; days: number }>;
}) {
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);

  useEffect(() => {
    setFrom(value.from);
    setTo(value.to);
  }, [value.from, value.to]);

  function apply(event?: FormEvent) {
    event?.preventDefault();
    if (!from || !to || busy) return;
    onApply(from <= to ? { from, to } : { from: to, to: from });
  }

  function applyPreset(days: number) {
    const next = defaultDateRange(days);
    setFrom(next.from);
    setTo(next.to);
    onApply(next);
  }

  return (
    <form
      onSubmit={apply}
      className="mb-3 flex flex-wrap items-end gap-2 border-b border-sic-border/60 pb-3"
    >
      <label className="flex flex-col gap-1 font-mono text-[9px] tracking-wide text-sic-muted uppercase">
        From
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="border border-sic-border bg-sic-background px-2 py-1 font-mono text-[11px] text-sic-foreground"
        />
      </label>
      <label className="flex flex-col gap-1 font-mono text-[9px] tracking-wide text-sic-muted uppercase">
        To
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="border border-sic-border bg-sic-background px-2 py-1 font-mono text-[11px] text-sic-foreground"
        />
      </label>
      <button
        type="submit"
        disabled={busy || !from || !to}
        className={cn(
          'inline-flex items-center gap-1.5 border border-sic-primary/40 bg-sic-primary/10 px-2.5 py-1',
          'font-mono text-[10px] tracking-wide text-sic-primary uppercase disabled:opacity-50',
        )}
      >
        {busy ? <Loader2 className="size-3 animate-spin" /> : null}
        Apply
      </button>
      {(presets ?? [
        { label: '7d', days: 7 },
        { label: '30d', days: 30 },
        { label: '90d', days: 90 },
      ]).map((preset) => (
        <button
          key={preset.label}
          type="button"
          disabled={busy}
          onClick={() => applyPreset(preset.days)}
          className="border border-sic-border px-2 py-1 font-mono text-[10px] text-sic-muted uppercase hover:text-sic-foreground disabled:opacity-50"
        >
          {preset.label}
        </button>
      ))}
    </form>
  );
}
