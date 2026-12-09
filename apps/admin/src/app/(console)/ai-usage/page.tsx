'use client';

import { useQuery } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable, StatCard } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function AiUsagePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'ai-usage'],
    queryFn: () => adminFetch<any>('/admin/ai-usage?days=30&take=100'),
  });

  return (
    <AdminShell title="AI Usage">
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      {data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Requests (30d)" value={data.metrics.requests} />
            <StatCard label="Cost USD" value={`$${(data.metrics.costUsd ?? 0).toFixed(4)}`} />
            <StatCard label="Tokens" value={data.metrics.tokens} />
            <StatCard
              label="Avg latency"
              value={
                data.metrics.avgLatencyMs != null
                  ? `${Math.round(data.metrics.avgLatencyMs)}ms`
                  : '—'
              }
            />
          </div>
          <Panel title="By model">
            <SimpleTable
              headers={['Model', 'Tier', 'Requests', 'Tokens', 'Cost']}
              rows={(data.byModel ?? []).map((r: any) => [
                r.model,
                r.tier,
                r._count,
                r._sum?.totalTokens ?? 0,
                `$${(r._sum?.costUsd ?? 0).toFixed(4)}`,
              ])}
            />
          </Panel>
          <Panel title="Recent events">
            <SimpleTable
              headers={['When', 'Job', 'Model', 'Tokens', 'Cost', 'Status']}
              rows={(data.items ?? []).map((r: any) => [
                new Date(r.createdAt).toLocaleString(),
                r.job,
                r.model,
                r.totalTokens,
                `$${(r.costUsd ?? 0).toFixed(5)}`,
                r.status,
              ])}
            />
          </Panel>
        </div>
      ) : null}
    </AdminShell>
  );
}
