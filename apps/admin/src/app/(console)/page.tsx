'use client';

import { useQuery } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable, StatCard } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

type Overview = {
  widgets: {
    usersTotal: number;
    usersActive24h: number;
    investigationsToday: number;
    investigationsTotal: number;
    aiRequestsToday: number;
    aiCostTodayUsd: number;
    failedInvestigations24h: number;
    systemErrors24h: number;
    avgInvestigationMs: number | null;
    providerHealthy: number;
    providerTotal: number;
  };
  queues: Array<{ name: string; active: number; waiting: number; failed: number }>;
  series: {
    investigations: Array<{ date: string; count: number }>;
    aiCost: Array<{ date: string; cost: number; count: number }>;
  };
  providers: Array<{ id: string; name: string; ok: boolean; configured: boolean }>;
};

export default function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => adminFetch<Overview>('/admin/overview'),
  });

  const w = data?.widgets;

  return (
    <AdminShell title="Dashboard">
      {isLoading ? <p className="text-sm text-sic-muted">Loading overview…</p> : null}
      {error ? (
        <p className="text-sm text-sic-danger">{(error as Error).message}</p>
      ) : null}

      {w ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Users" value={w.usersTotal} hint={`${w.usersActive24h} active 24h`} />
            <StatCard
              label="Investigations today"
              value={w.investigationsToday}
              hint={`${w.investigationsTotal} total`}
            />
            <StatCard
              label="AI requests today"
              value={w.aiRequestsToday}
              hint={`$${w.aiCostTodayUsd.toFixed(4)} est.`}
            />
            <StatCard
              label="Provider health"
              value={`${w.providerHealthy}/${w.providerTotal}`}
              hint={`${w.systemErrors24h} errors · ${w.failedInvestigations24h} failed inv.`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel eyebrow="Series" title="Investigations (7d)">
              <SimpleTable
                headers={['Date', 'Count']}
                rows={(data?.series.investigations ?? []).map((r) => [r.date, r.count])}
              />
            </Panel>
            <Panel eyebrow="Series" title="AI cost (7d)">
              <SimpleTable
                headers={['Date', 'Requests', 'Cost']}
                rows={(data?.series.aiCost ?? []).map((r) => [
                  r.date,
                  r.count,
                  `$${r.cost.toFixed(4)}`,
                ])}
              />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel eyebrow="Queues" title="Status">
              <SimpleTable
                headers={['Queue', 'Active', 'Waiting', 'Failed']}
                rows={(data?.queues ?? []).map((q) => [
                  q.name,
                  q.active,
                  q.waiting,
                  q.failed,
                ])}
              />
            </Panel>
            <Panel eyebrow="Providers" title="Configured">
              <SimpleTable
                headers={['Provider', 'Configured', 'OK']}
                rows={(data?.providers ?? []).map((p) => [
                  p.name,
                  p.configured ? 'yes' : 'no',
                  p.ok ? 'ok' : 'down',
                ])}
              />
            </Panel>
          </div>

          {w.avgInvestigationMs != null ? (
            <p className="font-mono text-[11px] text-sic-muted">
              Avg investigation duration (7d completed):{' '}
              {Math.round(w.avgInvestigationMs / 1000)}s
            </p>
          ) : null}
        </div>
      ) : null}
    </AdminShell>
  );
}
