'use client';

import { MessageSquarePlus, Trash2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { StatusPill, timeAgo, typeTone } from '@/components/investigate/investigate-ui';
import {
  maxConfidenceScore,
  type InvestigationListItem,
} from '@/lib/investigations';

export function CaseListPane({
  items,
  activeId,
  loading,
  busyId,
  onSelect,
  onDelete,
  onNew,
}: {
  items: InvestigationListItem[];
  activeId: string | null;
  loading: boolean;
  busyId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <aside
      data-tour="investigate-cases"
      className="flex h-full min-h-0 flex-col border-r border-sic-border bg-sic-surface/30"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-sic-border px-3 py-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">History</p>
          <h2 className="font-display text-sm tracking-wide text-sic-foreground">Investigations</h2>
        </div>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex items-center gap-1 border border-sic-primary/40 bg-sic-primary-muted px-2 py-1 font-mono text-[10px] tracking-wide text-sic-primary uppercase hover:bg-sic-primary hover:text-sic-background"
        >
          <MessageSquarePlus className="h-3 w-3" />
          New
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && items.length === 0 ? (
          <ul className="space-y-2 p-3" aria-hidden>
            {Array.from({ length: 6 }).map((_, index) => (
              <li key={index} className="h-14 animate-pulse bg-sic-surface-elevated/60" />
            ))}
          </ul>
        ) : items.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm text-sic-muted">No investigations yet.</p>
            <button
              type="button"
              onClick={onNew}
              className="mt-2 text-sm text-sic-primary hover:text-sic-foreground"
            >
              Start an investigation →
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-sic-border/80">
            {items.map((item) => {
              const active = item.id === activeId;
              const score = maxConfidenceScore(item);
              const kind = String(item.type || 'GENERAL').toLowerCase();
              return (
                <li key={item.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={cn(
                      'flex w-full flex-col gap-1.5 px-3 py-3 text-left transition-colors',
                      active
                        ? 'bg-sic-primary-muted/50'
                        : 'hover:bg-sic-primary-muted/25',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm text-sic-foreground">{item.title}</p>
                      {score != null ? (
                        <span className="shrink-0 font-mono text-[10px] text-sic-muted">
                          {Math.round(score * 100)}%
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'border px-1.5 py-0.5 font-mono text-[9px] tracking-wide uppercase',
                          typeTone(kind),
                        )}
                      >
                        {kind}
                      </span>
                      <StatusPill
                        status={String(item.status)}
                        pulse={item.status === 'COLLECTING' || item.status === 'ANALYZING'}
                      />
                      <span className="font-mono text-[10px] text-sic-muted">
                        {timeAgo(item.updatedAt)}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-sic-muted">
                      {item._count.findings} findings · {item._count.evidence} evidence
                    </p>
                  </button>
                  <button
                    type="button"
                    title="Delete investigation"
                    disabled={busyId === item.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      onDelete(item.id);
                    }}
                    className="absolute top-2 right-2 inline-flex border border-sic-border bg-sic-background/90 p-1 text-sic-muted transition-opacity hover:border-sic-danger/40 hover:text-sic-danger disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.8} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
