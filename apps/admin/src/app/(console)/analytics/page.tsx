'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable, StatCard } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => adminFetch<any>(`/admin/analytics?days=${days}`),
  });

  return (
    <AdminShell title="Analytics">
      <div className="mb-4 flex gap-2">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={`border px-3 py-1.5 text-xs ${
              days === d ? 'border-sic-primary text-sic-primary' : 'border-sic-border text-sic-muted'
            }`}
          >
            {d}d
          </button>
        ))}
      </div>
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      {data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard label="New users" value={data.totals.users} />
            <StatCard label="Investigations" value={data.totals.investigations} />
            <StatCard label="AI requests" value={data.totals.aiRequests} />
            <StatCard label="AI cost" value={`$${(data.totals.aiCostUsd ?? 0).toFixed(4)}`} />
          </div>
          <Panel title="User growth">
            <SimpleTable
              headers={['Date', 'Signups']}
              rows={(data.userGrowth ?? []).map((r: any) => [r.date, r.count])}
            />
          </Panel>
          <Panel title="Investigation volume">
            <SimpleTable
              headers={['Date', 'Count']}
              rows={(data.investigationVolume ?? []).map((r: any) => [r.date, r.count])}
            />
          </Panel>
          <Panel title="AI usage">
            <SimpleTable
              headers={['Date', 'Requests', 'Tokens', 'Cost']}
              rows={(data.aiUsage ?? []).map((r: any) => [
                r.date,
                r.count,
                r.tokens,
                `$${(r.costUsd ?? 0).toFixed(4)}`,
              ])}
            />
          </Panel>
        </div>
      ) : null}
    </AdminShell>
  );
}
