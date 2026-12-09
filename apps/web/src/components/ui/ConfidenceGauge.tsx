'use client';

import { useEffect, useState } from 'react';

import { cn } from '@sic-ai/ui';

type Props = {
  /** 0–1 */
  value: number;
  /** Epoch ms when the score was produced */
  updatedAt?: number;
  className?: string;
  /** Tighter sizing for side column layout */
  compact?: boolean;
};

function confidenceMeta(value: number) {
  if (value >= 0.85) {
    return {
      label: 'High',
      stroke: 'var(--sic-success)',
      track: 'color-mix(in oklab, var(--sic-success) 22%, transparent)',
      badge: 'border-sic-success/35 bg-sic-success/10 text-sic-success',
    };
  }
  if (value >= 0.65) {
    return {
      label: 'Moderate',
      stroke: 'var(--sic-primary)',
      track: 'color-mix(in oklab, var(--sic-primary) 22%, transparent)',
      badge: 'border-sic-primary/35 bg-sic-primary-muted text-sic-primary',
    };
  }
  return {
    label: 'Low',
    stroke: 'var(--sic-warning)',
    track: 'color-mix(in oklab, var(--sic-warning) 22%, transparent)',
    badge: 'border-sic-warning/35 bg-sic-warning/10 text-sic-warning',
  };
}

function formatUpdated(updatedAt?: number) {
  if (!updatedAt) return 'now';
  const seconds = Math.max(0, Math.floor((Date.now() - updatedAt) / 1000));
  if (seconds < 45) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

/** Semi-circle overall confidence gauge — SIC chrome, no vendor branding. */
export function ConfidenceGauge({ value, updatedAt, className, compact }: Props) {
  const clamped = Math.min(1, Math.max(0, value));
  const pct = Math.round(clamped * 100);
  const meta = confidenceMeta(clamped);
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const width = compact ? 72 : 120;
  const stroke = compact ? 5 : 8;
  const r = compact ? 28 : 48;
  const cx = width / 2;
  const cy = r + stroke / 2;
  const d = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const length = Math.PI * r;
  const dashOffset = length * (1 - clamped);

  return (
    <div
      className={cn(
        'flex flex-col items-center border border-sic-border/80 bg-sic-background/50',
        compact ? 'px-1.5 py-1.5' : 'px-3 py-3',
        className,
      )}
    >
      <p
        className={cn(
          'font-mono tracking-[0.16em] text-sic-muted uppercase',
          compact ? 'text-[7px]' : 'text-[9px] tracking-[0.2em]',
        )}
      >
        {compact ? 'Conf.' : 'Overall confidence'}
      </p>

      <div className={cn('relative', compact ? 'mt-0.5 w-[64px]' : 'mt-1.5 w-[110px]')}>
        <svg
          viewBox={`0 0 ${width} ${cy + stroke / 2 + 2}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Overall confidence ${pct} percent`}
        >
          <path d={d} fill="none" stroke={meta.track} strokeWidth={stroke} strokeLinecap="butt" />
          <path
            d={d}
            fill="none"
            stroke={meta.stroke}
            strokeWidth={stroke}
            strokeLinecap="butt"
            strokeDasharray={length}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
          <p
            className={cn(
              'font-display leading-none tracking-wide text-sic-foreground tabular-nums',
              compact ? 'text-sm' : 'text-2xl',
            )}
          >
            {pct}
            <span className={cn('text-sic-muted', compact ? 'text-[9px]' : 'text-sm')}>%</span>
          </p>
        </div>
      </div>

      <span
        className={cn(
          'border text-center font-mono tracking-wide',
          compact ? 'mt-0.5 px-1 py-px text-[7px]' : 'mt-1.5 px-2 py-0.5 text-[9px]',
          meta.badge,
        )}
      >
        {meta.label}
      </span>

      {!compact ? (
        <p className="mt-1.5 font-mono text-[8px] tracking-wide text-sic-muted/80">
          Updated {formatUpdated(updatedAt)}
        </p>
      ) : (
        <p className="mt-0.5 font-mono text-[6px] tracking-wide text-sic-muted/70">
          {formatUpdated(updatedAt)}
        </p>
      )}
    </div>
  );
}
