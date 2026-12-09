'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import {
  confidenceTone,
  severityTone,
  timeAgo,
} from '@/components/investigate/investigate-ui';
import type { InvestigationDetail } from '@/lib/investigations';

type RailTab = 'findings' | 'evidence';

export function EvidencePane({
  detail,
  loading,
}: {
  detail: InvestigationDetail | null;
  loading: boolean;
}) {
  const [tab, setTab] = useState<RailTab>('findings');
  const [expanded, setExpanded] = useState<string | null>(null);

  const findings = detail?.findings ?? [];
  const evidence = detail?.evidence ?? [];

  const evidenceById = useMemo(() => {
    const map = new Map<string, (typeof evidence)[number]>();
    for (const item of evidence) map.set(item.id, item);
    return map;
  }, [evidence]);

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-sic-border bg-sic-surface/30">
      <div className="shrink-0 border-b border-sic-border px-3 py-3">
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Evidence</p>
        <h2 className="font-display text-sm tracking-wide text-sic-foreground">Findings rail</h2>
        <div className="mt-3 flex gap-1">
          {(
            [
              { id: 'findings', label: `Findings (${findings.length})` },
              { id: 'evidence', label: `Evidence (${evidence.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'px-2 py-1 font-mono text-[10px] tracking-wide uppercase transition-colors',
                tab === item.id
                  ? 'bg-sic-primary-muted text-sic-primary'
                  : 'text-sic-muted hover:text-sic-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading && !detail ? (
          <div className="space-y-2" aria-hidden>
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse bg-sic-surface-elevated/60" />
            ))}
          </div>
        ) : !detail ? (
          <p className="px-1 py-8 text-center text-sm text-sic-muted">
            Findings and evidence appear after a case starts.
          </p>
        ) : tab === 'findings' ? (
          findings.length === 0 ? (
            <p className="px-1 py-8 text-center text-sm text-sic-muted">
              No findings yet
              {detail.status === 'FAILED'
                ? ' — collection failed.'
                : detail.status === 'COMPLETED' || detail.status === 'PARTIAL'
                  ? ' for this target.'
                  : '.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {findings.map((finding) => (
                <li
                  key={finding.id}
                  className="border border-sic-border/80 bg-sic-background/40 px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-sic-foreground">{finding.title}</p>
                    <span
                      className={cn(
                        'shrink-0 font-mono text-[9px] tracking-wide uppercase',
                        severityTone(finding.severity),
                      )}
                    >
                      {finding.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-sic-muted">{finding.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className={confidenceTone(finding.confidence)}>
                      {finding.confidence}
                      {typeof finding.confidenceScore === 'number'
                        ? ` · ${Math.round(finding.confidenceScore * 100)}%`
                        : ''}
                    </span>
                    <span className="text-sic-muted">{timeAgo(finding.createdAt)}</span>
                    {finding.evidenceIds.length > 0 ? (
                      <span className="text-sic-muted">
                        {finding.evidenceIds.length} linked evidence
                      </span>
                    ) : null}
                  </div>
                  {finding.evidenceIds.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      {finding.evidenceIds.map((id) => {
                        const linked = evidenceById.get(id);
                        if (!linked) return null;
                        return (
                          <p key={id} className="truncate font-mono text-[10px] text-sic-muted">
                            → {linked.title ?? linked.type}
                          </p>
                        );
                      })}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : evidence.length === 0 ? (
          <p className="px-1 py-8 text-center text-sm text-sic-muted">No evidence collected yet.</p>
        ) : (
          <ul className="space-y-2">
            {evidence.map((item) => {
              const open = expanded === item.id;
              return (
                <li
                  key={item.id}
                  className="border border-sic-border/80 bg-sic-background/40"
                >
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left"
                  >
                    {open ? (
                      <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sic-muted" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sic-muted" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-sic-foreground">
                        {item.title ?? item.type}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-sic-muted">
                        {item.type} · {timeAgo(item.createdAt)}
                      </p>
                      {item.summary ? (
                        <p className="mt-1 text-xs text-sic-muted">{item.summary}</p>
                      ) : null}
                    </div>
                  </button>
                  {open ? (
                    <pre className="max-h-56 overflow-auto border-t border-sic-border bg-sic-background/80 px-3 py-2 font-mono text-[10px] leading-relaxed text-sic-muted">
                      {JSON.stringify(item.normalizedData ?? item.rawData, null, 2)}
                    </pre>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {detail?.summary ? (
        <div className="shrink-0 border-t border-sic-border px-3 py-2">
          <p className="font-mono text-[9px] tracking-wide text-sic-muted uppercase">Summary</p>
          <p className="mt-1 line-clamp-4 text-xs text-sic-foreground">{detail.summary}</p>
        </div>
      ) : null}
    </aside>
  );
}
