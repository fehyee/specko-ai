'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable, StatCard } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function InvestigationInspectorPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'investigation', id],
    queryFn: () => adminFetch<any>(`/admin/investigations/${id}`),
  });

  const retry = useMutation({
    mutationFn: () => adminFetch(`/admin/investigations/${id}/retry`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'investigation', id] }),
  });

  const remove = useMutation({
    mutationFn: () => adminFetch(`/admin/investigations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      window.location.href = '/investigations';
    },
  });

  const inv = data?.investigation;

  return (
    <AdminShell title="Investigation inspector">
      <p className="mb-4 text-sm">
        <Link href="/investigations" className="text-sic-primary hover:underline">
          ← Investigations
        </Link>
      </p>
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      {inv ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl">{inv.title}</h2>
              <p className="mt-1 font-mono text-xs text-sic-muted">
                {inv.status} · {inv.type} · {inv.user?.email}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="border border-sic-border px-3 py-1.5 text-xs"
                onClick={() => retry.mutate()}
              >
                Retry
              </button>
              <button
                type="button"
                className="border border-sic-danger/50 px-3 py-1.5 text-xs text-sic-danger"
                onClick={() => {
                  if (confirm('Delete investigation?')) remove.mutate();
                }}
              >
                Delete
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard label="Messages" value={inv.messages?.length ?? 0} />
            <StatCard label="Evidence" value={inv.evidence?.length ?? 0} />
            <StatCard label="Findings" value={inv.findings?.length ?? 0} />
            <StatCard label="AI events" value={data.aiUsage?.length ?? 0} />
          </div>

          <Panel title="Conversation">
            <div className="space-y-3">
              {(inv.messages ?? []).map((m: any) => (
                <div key={m.id} className="border border-sic-border/70 px-3 py-2">
                  <p className="font-mono text-[10px] text-sic-muted uppercase">{m.role}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{m.content}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Evidence">
            <SimpleTable
              headers={['Provider', 'Type', 'Title', 'Created']}
              rows={(inv.evidence ?? []).map((e: any) => [
                e.provider,
                e.type,
                e.title || e.summary || '—',
                new Date(e.createdAt).toLocaleString(),
              ])}
            />
          </Panel>

          <Panel title="Findings">
            <SimpleTable
              headers={['Severity', 'Title', 'Confidence']}
              rows={(inv.findings ?? []).map((f: any) => [
                f.severity,
                f.title,
                f.confidence,
              ])}
            />
          </Panel>

          <Panel title="Reports">
            <SimpleTable
              headers={['Version', 'Created', 'Preview']}
              rows={(inv.reports ?? []).map((r: any) => [
                r.version,
                new Date(r.createdAt).toLocaleString(),
                <span key={r.id} className="line-clamp-2 text-xs text-sic-muted">
                  {r.markdown?.slice(0, 160)}
                </span>,
              ])}
              empty="No reports"
            />
          </Panel>

          <Panel title="AI cost timeline">
            <SimpleTable
              headers={['Job', 'Model', 'Tokens', 'Cost', 'Latency']}
              rows={(data.aiUsage ?? []).map((a: any) => [
                a.job,
                a.model,
                a.totalTokens,
                `$${(a.costUsd ?? 0).toFixed(5)}`,
                a.latencyMs != null ? `${a.latencyMs}ms` : '—',
              ])}
              empty="No AI usage recorded for this investigation"
            />
          </Panel>

          <Panel title="Timeline">
            <SimpleTable
              headers={['When', 'Kind', 'Label']}
              rows={(data.timeline ?? []).map((t: any) => [
                new Date(t.at).toLocaleString(),
                t.kind,
                t.label,
              ])}
            />
          </Panel>
        </div>
      ) : null}
    </AdminShell>
  );
}
