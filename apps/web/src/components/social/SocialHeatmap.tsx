'use client';

import { cn } from '@sic-ai/ui';

import { formatPctHeat, formatPctSigned } from '@/lib/social-desk';
import type { SocialBoardRow } from '@/lib/social-desk';

type Props = {
  items: SocialBoardRow[];
  activeTopic?: string;
  onSelect: (topic: string) => void;
  className?: string;
};

function heatTone(change?: number) {
  if (change == null || !Number.isFinite(change)) {
    return 'border-sic-border bg-sic-surface/30 text-sic-muted';
  }
  const clamped = Math.max(-100, Math.min(100, change));
  if (clamped >= 50) return 'border-sic-success/50 bg-sic-success/25 text-sic-success';
  if (clamped >= 20) return 'border-sic-success/35 bg-sic-success/15 text-sic-foreground';
  if (clamped >= 5) return 'border-sic-success/20 bg-sic-success/8 text-sic-foreground';
  if (clamped <= -20) return 'border-sic-danger/40 bg-sic-danger/15 text-sic-danger';
  if (clamped <= -5) return 'border-sic-danger/25 bg-sic-danger/8 text-sic-foreground';
  return 'border-sic-border bg-sic-surface/40 text-sic-foreground';
}

function tileTitle(row: SocialBoardRow) {
  const parts = [row.name, formatPctSigned(row.percentChange24h)];
  if (row.chainId) parts.push(row.chainId);
  if (row.sentiment != null) parts.push(`sentiment ${row.sentiment.toFixed(0)}%`);
  return parts.filter(Boolean).join(' · ');
}

/** Grid heat map colored by 24h DEX move. */
export function SocialHeatmap({ items, activeTopic, onSelect, className }: Props) {
  if (!items.length) {
    return (
      <p className="px-3 py-10 text-center text-sm text-sic-muted">
        No hot tokens returned from DEX rankings.
      </p>
    );
  }

  const top = items.slice(0, 30);

  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
        className,
      )}
    >
      {top.map((row) => {
        const selected = (activeTopic ?? '').toLowerCase();
        const active =
          Boolean(selected) &&
          (selected === row.topic.toLowerCase() || selected === row.symbol.toLowerCase());
        return (
          <button
            key={`${row.chainId}:${row.address}:${row.symbol}`}
            type="button"
            title={tileTitle(row)}
            onClick={() => onSelect(row.symbol || row.topic)}
            className={cn(
              'flex h-[4.5rem] min-w-0 flex-col justify-center gap-1.5 overflow-hidden border px-2.5 py-2 text-left transition hover:brightness-110',
              heatTone(row.percentChange24h),
              active && 'ring-2 ring-sic-primary ring-offset-1 ring-offset-sic-background',
            )}
          >
            <span className="block w-full truncate text-xs leading-none font-semibold">
              {row.symbol}
            </span>
            <span className="block w-full truncate font-mono text-[11px] leading-none font-medium tabular-nums">
              {formatPctHeat(row.percentChange24h)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
