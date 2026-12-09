'use client';

import { cn } from '@sic-ai/ui';

export function Panel({
  title,
  eyebrow,
  children,
  className,
  actions,
}: {
  title?: string;
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section className={cn('border border-sic-border bg-sic-surface/40', className)}>
      {(title || eyebrow || actions) && (
        <div className="flex items-start justify-between gap-3 border-b border-sic-border px-4 py-3">
          <div>
            {eyebrow ? (
              <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2 className="mt-0.5 font-display text-base tracking-wide text-sic-foreground">
                {title}
              </h2>
            ) : null}
          </div>
          {actions}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="border border-sic-border bg-sic-surface/40 px-4 py-3">
      <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">{label}</p>
      <p className="mt-2 font-display text-2xl tracking-wide text-sic-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-sic-muted">{hint}</p> : null}
    </div>
  );
}

export function SimpleTable({
  headers,
  rows,
  empty = 'No rows',
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty?: string;
}) {
  if (!rows.length) {
    return <p className="text-sm text-sic-muted">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-sic-border font-mono text-[10px] tracking-wider text-sic-muted uppercase">
            {headers.map((h) => (
              <th key={h} className="px-2 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-sic-border/70 text-sic-foreground">
              {row.map((cell, j) => (
                <td key={j} className="px-2 py-2.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
