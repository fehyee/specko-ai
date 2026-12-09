'use client';

import { cn } from '@sic-ai/ui';

type Props = {
  values: number[];
  className?: string;
  stroke?: string;
};

/** Tiny trend line from real numeric buckets — no axes, no fake history. */
export function MiniSparkline({ values, className, stroke = 'var(--sic-primary)' }: Props) {
  const width = 72;
  const height = 28;
  const pad = 2;

  if (!values.length || values.every((v) => v === 0)) {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className={cn('overflow-visible', className)} aria-hidden>
        <path
          d={`M ${pad} ${height - pad} L ${width - pad} ${height - pad}`}
          fill="none"
          stroke={stroke}
          strokeOpacity={0.35}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = Math.max(max - min, 1);
  const step = (width - pad * 2) / Math.max(values.length - 1, 1);

  const points = values.map((value, index) => {
    const x = pad + index * step;
    const y = height - pad - ((value - min) / range) * (height - pad * 2);
    return `${x},${y}`;
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cn('overflow-visible', className)} aria-hidden>
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
