'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

type FeedbackRow = {
  id: string;
  kind: string;
  status: string;
  rating: number | null;
  message: string;
  context: Record<string, unknown> | null;
  createdAt: string;
  user: { id: string; email: string; username: string | null };
};

export default function FeedbackPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'feedback', status, kind, q],
    queryFn: () => {
      const params = new URLSearchParams({ take: '100' });
      if (status) params.set('status', status);
      if (kind) params.set('kind', kind);
      if (q.trim()) params.set('q', q.trim());
      return adminFetch<{ items: FeedbackRow[]; total: number }>(`/admin/feedback?${params}`);
    },
  });

  const patch = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) =>
      adminFetch(`/admin/feedback/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'feedback'] }),
  });

  return (
    <AdminShell title="Feedback">
      <Panel
        eyebrow="UserFeedback"
        title="Reports & feature feedback"
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-9 border border-sic-border bg-sic-background px-2 text-sm"
            >
              <option value="">All status</option>
              {['OPEN', 'REVIEWED', 'CLOSED'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="h-9 border border-sic-border bg-sic-background px-2 text-sm"
            >
              <option value="">All kinds</option>
              {['ANSWER_REPORT', 'FEATURE', 'ESCALATION'].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search message / email"
              className="h-9 w-48 border border-sic-border bg-sic-background px-3 text-sm"
            />
          </div>
        }
      >
        {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
        {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
        <p className="mb-3 font-mono text-[11px] text-sic-muted">
          {data?.total ?? 0} total · showing {data?.items?.length ?? 0}
        </p>
        <SimpleTable
          headers={['When', 'User', 'Kind', 'Status', 'Message', 'Actions']}
          rows={(data?.items ?? []).map((row) => [
            new Date(row.createdAt).toLocaleString(),
            row.user.username || row.user.email,
            row.kind,
            row.status,
            <div key={`${row.id}-msg`} className="max-w-md space-y-1">
              <p className="whitespace-pre-wrap text-sm text-sic-foreground">{row.message}</p>
              {row.context ? (
                <p className="font-mono text-[10px] text-sic-muted">
                  {typeof row.context.source === 'string' ? `src=${row.context.source}` : null}
                  {typeof row.context.threadId === 'string' ? ` · thread=${row.context.threadId}` : null}
                  {typeof row.context.messageId === 'string' ? ` · msg=${row.context.messageId}` : null}
                </p>
              ) : null}
            </div>,
            <div key={`${row.id}-act`} className="flex flex-wrap gap-1">
              {(['OPEN', 'REVIEWED', 'CLOSED'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={row.status === s || patch.isPending}
                  onClick={() => patch.mutate({ id: row.id, next: s })}
                  className="border border-sic-border px-1.5 py-0.5 font-mono text-[10px] uppercase disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>,
          ])}
        />
        {!isLoading && (data?.items?.length ?? 0) === 0 ? (
          <div className="mt-6 flex flex-col items-center gap-2 py-8 text-sic-muted">
            <MessageSquareWarning className="h-8 w-8 opacity-50" />
            <p className="text-sm">No feedback yet.</p>
          </div>
        ) : null}
      </Panel>
    </AdminShell>
  );
}
