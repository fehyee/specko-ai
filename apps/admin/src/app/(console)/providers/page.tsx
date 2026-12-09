'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function ProvidersPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'providers'],
    queryFn: () => adminFetch<any>('/admin/providers'),
  });

  const test = useMutation({
    mutationFn: (id: string) =>
      adminFetch(`/admin/providers/${id}/test`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'providers'] }),
  });

  return (
    <AdminShell title="Providers">
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      <div className="space-y-4">
        <Panel eyebrow="Health" title="Provider matrix">
          <SimpleTable
            headers={['Provider', 'Env', 'Configured', 'OK', 'Latency', 'Actions']}
            rows={(data?.providers ?? []).map((p: any) => [
              p.name,
              p.env,
              p.configured ? 'yes' : 'no',
              p.ok ? 'ok' : 'down',
              p.latencyMs != null ? `${p.latencyMs}ms` : '—',
              <button
                key={p.id}
                type="button"
                className="border border-sic-border px-2 py-1 text-[11px]"
                onClick={() => test.mutate(p.id)}
              >
                Test
              </button>,
            ])}
          />
          <p className="mt-3 text-xs text-sic-muted">
            API keys stay in Railway env vars. Admin never stores secrets.
          </p>
        </Panel>
        <Panel title="Recent provider errors">
          <SimpleTable
            headers={['When', 'Provider', 'Message']}
            rows={(data?.recentErrors ?? []).map((e: any) => [
              new Date(e.createdAt).toLocaleString(),
              e.provider || '—',
              e.message,
            ])}
            empty="No recent provider errors"
          />
        </Panel>
      </div>
    </AdminShell>
  );
}
