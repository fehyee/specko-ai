'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';

import { cn } from '@sic-ai/ui';

import {
  listInvestigations,
  maxConfidenceScore,
} from '@/lib/investigations';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function ConfidenceRing({ score }: { score: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, score)) * 100);
  const r = 14;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  const stroke =
    pct >= 85 ? 'var(--sic-success)' : pct >= 65 ? 'var(--sic-primary)' : 'var(--sic-warning)';

  return (
    <div className="relative h-10 w-10 shrink-0">
      <svg viewBox="0 0 36 36" className="h-10 w-10 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--sic-border)" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="3"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] text-sic-foreground">
        {pct}%
      </span>
    </div>
  );
}

export function RecentInvestigationsPanel() {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.investigations,
    queryFn: listInvestigations,
    staleTime: queryStaleTime.investigations,
  });
  const items = isLoading ? null : (data ?? []).slice(0, 6);

  return (
    <section data-tour="recent" className="border border-sic-border bg-sic-surface/40">
      <div className="flex items-center justify-between gap-2 border-b border-sic-border px-4 py-3">
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Cases</p>
          <h2 className="font-display text-sm tracking-wide text-sic-foreground">
            Recent Investigations
          </h2>
        </div>
        <Link
          href="/app/investigations"
          className="font-mono text-[10px] tracking-wide text-sic-primary hover:text-sic-foreground"
        >
          Open workspace →
        </Link>
      </div>

      {!items ? (
        <div className="m-4 h-32 animate-pulse bg-sic-surface-elevated/50" />
      ) : items.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="text-sm text-sic-muted">No investigations yet.</p>
          <Link
            href="/app/investigations"
            className="mt-2 inline-block text-sm text-sic-primary hover:text-sic-foreground"
          >
            Start one →
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-sic-border">
          {items.map((item) => {
            const score = maxConfidenceScore(item);
            const kind = item.type?.toLowerCase() || 'general';
            return (
              <li key={item.id}>
                <Link
                  href={`/app/investigations?id=${encodeURIComponent(item.id)}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sic-primary-muted/30"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-sic-foreground">{item.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'border px-1.5 py-0.5 font-mono text-[9px] tracking-wide uppercase',
                          kind.includes('wallet')
                            ? 'border-sic-success/30 text-sic-success'
                            : 'border-sic-primary/30 text-sic-primary',
                        )}
                      >
                        {kind}
                      </span>
                      <span className="font-mono text-[10px] text-sic-muted">
                        {timeAgo(item.updatedAt)}
                      </span>
                    </div>
                  </div>
                  {score != null ? <ConfidenceRing score={score} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
