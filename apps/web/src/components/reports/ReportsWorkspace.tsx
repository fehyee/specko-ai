'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Trash2,
} from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { ChatMarkdown } from '@/components/investigate/ChatMarkdown';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import {
  deleteReport,
  downloadMarkdown,
  getReport,
  listReports,
  reportFilename,
} from '@/lib/reports';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

function previewText(markdown: string, max = 140) {
  const plain = markdown
    .replace(/^#+\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/\n+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  return `${plain.slice(0, max - 1)}…`;
}

export function ReportsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const selectedId = searchParams.get('id');
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const listQuery = useQuery({
    queryKey: queryKeys.reports,
    queryFn: listReports,
    staleTime: queryStaleTime.reports,
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.report(selectedId ?? ''),
    queryFn: () => getReport(selectedId!),
    enabled: Boolean(selectedId),
    staleTime: queryStaleTime.reports,
  });

  const selected = useMemo(() => {
    if (detailQuery.data) return detailQuery.data;
    return listQuery.data?.find((r) => r.id === selectedId) ?? null;
  }, [detailQuery.data, listQuery.data, selectedId]);

  const remove = useMutation({
    mutationFn: deleteReport,
    onSuccess: async (_data, id) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.reports });
      if (selectedId === id) {
        router.replace('/app/reports');
      }
      setStatus('Report deleted');
    },
    onError: (error) => {
      setStatus(error instanceof Error ? error.message : 'Delete failed');
    },
  });

  function openReport(id: string) {
    router.replace(`/app/reports?id=${encodeURIComponent(id)}`);
  }

  async function onCopy(markdown: string) {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setStatus('Copied markdown');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setStatus('Copy failed');
    }
  }

  const items = listQuery.data ?? [];

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col gap-4">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
            Export
          </p>
          <h1 className="mt-1 font-display text-2xl tracking-wide text-sic-foreground">
            Reports
          </h1>
          <p className="mt-1 text-sm text-sic-muted">
            Saved investigation deliverables — view, copy, or download Markdown. Generate from a
            case in Investigate.
          </p>
        </div>
        <Link
          href="/app/investigations"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground"
        >
          <FileText className="h-3.5 w-3.5" />
          Open Investigation
        </Link>
      </section>

      {status ? <p className="text-xs text-sic-muted">{status}</p> : null}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col border border-sic-border bg-sic-surface/20">
          <div className="flex items-center justify-between border-b border-sic-border px-3 py-2">
            <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
              Library
            </p>
            <span className="font-mono text-[10px] text-sic-muted">{items.length}</span>
          </div>

          {listQuery.isLoading ? (
            <div className="flex flex-1 items-center justify-center py-16 text-sic-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : !items.length ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-16 text-center">
              <p className="text-sm text-sic-muted">No reports yet.</p>
              <p className="text-[11px] text-sic-muted/80">
                Open a case → <span className="text-sic-foreground">Save report</span>
              </p>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-sic-border overflow-y-auto">
              {items.map((report) => (
                <li key={report.id}>
                  <button
                    type="button"
                    onClick={() => openReport(report.id)}
                    className={cn(
                      'w-full px-3 py-3 text-left transition-colors hover:bg-sic-surface-elevated',
                      selectedId === report.id && 'bg-sic-primary-muted/40',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm text-sic-foreground">
                        {report.investigation.title}
                      </p>
                      <span className="shrink-0 font-mono text-[9px] text-sic-muted uppercase">
                        v{report.version}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-sic-muted">
                      {previewText(report.markdown)}
                    </p>
                    <p className="mt-1.5 font-mono text-[9px] tracking-wide text-sic-muted uppercase">
                      {String(report.investigation.type).toLowerCase()} ·{' '}
                      {new Date(report.createdAt).toLocaleString()}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex min-h-0 flex-col border border-sic-border bg-sic-surface/20">
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
              <FileText className="mb-3 h-8 w-8 text-sic-muted/50" strokeWidth={1.4} />
              <p className="text-sm text-sic-muted">Select a report from the library</p>
            </div>
          ) : detailQuery.isLoading && !selected ? (
            <div className="flex flex-1 items-center justify-center text-sic-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : detailQuery.isError ? (
            <div className="flex flex-1 items-center justify-center px-4 text-sm text-sic-danger">
              {detailQuery.error instanceof Error
                ? detailQuery.error.message
                : 'Failed to load report'}
            </div>
          ) : selected ? (
            <>
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-sic-border px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                    Report v{selected.version}
                  </p>
                  <h2 className="mt-0.5 truncate font-display text-lg tracking-wide text-sic-foreground">
                    {selected.investigation.title}
                  </h2>
                  <p className="mt-1 font-mono text-[10px] text-sic-muted">
                    {new Date(selected.createdAt).toLocaleString()}
                    {selected.investigation.target
                      ? ` · ${selected.investigation.target.slice(0, 18)}${selected.investigation.target.length > 18 ? '…' : ''}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Link
                    href={`/app/investigations?id=${encodeURIComponent(selected.investigationId)}`}
                    className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-foreground"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Case
                  </Link>
                  <button
                    type="button"
                    onClick={() => void onCopy(selected.markdown)}
                    className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-foreground"
                  >
                    <Copy className="h-3 w-3" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMarkdown(reportFilename(selected), selected.markdown)
                    }
                    className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-foreground"
                  >
                    <Download className="h-3 w-3" />
                    .md
                  </button>
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() => {
                      void (async () => {
                        const ok = await confirm({
                          title: 'Delete this report?',
                          description: 'This cannot be undone.',
                          confirmLabel: 'Delete report',
                        });
                        if (ok) remove.mutate(selected.id);
                      })();
                    }}
                    className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:border-sic-danger/40 hover:text-sic-danger disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                <ChatMarkdown content={selected.markdown} />
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
