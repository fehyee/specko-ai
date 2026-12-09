'use client';

import { cn } from '@sic-ai/ui';

import type { SocialSeriesPoint } from '@/lib/social-desk';

type Props = {
  points: SocialSeriesPoint[];
  className?: string;
};

function niceMax(value: number) {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / pow) * pow;
}

/** Dual-axis line chart: sentiment (%) vs price (USD). */
export function SentimentPriceChart({ points, className }: Props) {
  const usable = points.filter((p) => p.sentiment != null || p.price != null);
  if (usable.length < 2) {
    return (
      <p className="px-3 py-8 text-center text-sm text-sic-muted">
        Not enough history to plot sentiment vs price.
      </p>
    );
  }

  const width = 640;
  const height = 220;
  const pad = { top: 16, right: 48, bottom: 28, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const sentiments = usable.map((p) => p.sentiment).filter((v): v is number => v != null);
  const prices = usable.map((p) => p.price).filter((v): v is number => v != null);
  const sMin = 0;
  const sMax = 100;
  const pMin = prices.length ? Math.min(...prices) : 0;
  const pMax = prices.length ? niceMax(Math.max(...prices)) : 1;
  const pRange = Math.max(pMax - pMin, pMax * 0.04, 1);

  const x = (index: number) => pad.left + (index / Math.max(usable.length - 1, 1)) * innerW;
  const yS = (value: number) => pad.top + innerH - ((value - sMin) / (sMax - sMin)) * innerH;
  const yP = (value: number) => pad.top + innerH - ((value - pMin) / pRange) * innerH;

  const sentPath = usable
    .map((point, index) => {
      if (point.sentiment == null) return null;
      const cmd = index === 0 || usable[index - 1]?.sentiment == null ? 'M' : 'L';
      return `${cmd}${x(index).toFixed(1)},${yS(point.sentiment).toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');

  const pricePath = usable
    .map((point, index) => {
      if (point.price == null) return null;
      const cmd = index === 0 || usable[index - 1]?.price == null ? 'M' : 'L';
      return `${cmd}${x(index).toFixed(1)},${yP(point.price).toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');

  const first = usable[0];
  const last = usable[usable.length - 1];
  const startLabel = first ? formatDay(first.time) : '';
  const endLabel = last ? formatDay(last.time) : '';

  return (
    <figure className={cn('px-3 py-3', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[220px] w-full"
        role="img"
        aria-label="Sentiment versus price over the last 7 days"
      >
        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yS(tick)}
              y2={yS(tick)}
              stroke="var(--sic-border)"
              strokeWidth={1}
            />
            <text
              x={pad.left - 6}
              y={yS(tick) + 3}
              textAnchor="end"
              fill="var(--sic-muted)"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {tick}
            </text>
          </g>
        ))}
        <text
          x={width - pad.right + 6}
          y={yP(pMax) + 3}
          fill="var(--sic-muted)"
          fontSize="10"
          fontFamily="ui-monospace, monospace"
        >
          {formatAxisPrice(pMax)}
        </text>
        <text
          x={width - pad.right + 6}
          y={yP(pMin) + 3}
          fill="var(--sic-muted)"
          fontSize="10"
          fontFamily="ui-monospace, monospace"
        >
          {formatAxisPrice(pMin)}
        </text>
        {pricePath ? (
          <path
            d={pricePath}
            fill="none"
            stroke="var(--sic-foreground)"
            strokeOpacity={0.45}
            strokeWidth={1.6}
          />
        ) : null}
        {sentPath ? (
          <path d={sentPath} fill="none" stroke="var(--sic-primary)" strokeWidth={2} />
        ) : null}
        <text
          x={pad.left}
          y={height - 8}
          fill="var(--sic-muted)"
          fontSize="10"
          fontFamily="ui-monospace, monospace"
        >
          {startLabel}
        </text>
        <text
          x={width - pad.right}
          y={height - 8}
          textAnchor="end"
          fill="var(--sic-muted)"
          fontSize="10"
          fontFamily="ui-monospace, monospace"
        >
          {endLabel}
        </text>
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
          Sentiment vs price · last 7 days
        </span>
        <span className="flex items-center gap-3 font-mono text-[10px] text-sic-muted">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-px w-3 bg-sic-primary" /> Sentiment (%)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-px w-3 bg-sic-foreground/50" /> Price (USD)
          </span>
        </span>
      </figcaption>
    </figure>
  );
}

function formatDay(unix: number) {
  const ms = unix > 10_000_000_000 ? unix : unix * 1000;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatAxisPrice(value: number) {
  if (value >= 1000) return `$${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  if (value >= 1) return `$${value.toFixed(value >= 100 ? 0 : 2)}`;
  return `$${value.toFixed(4)}`;
}
