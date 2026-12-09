'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function QueuesPage() {
  const qc = useQueryClient();
  const queues = useQuery({
    queryKey: ['admin', 'queues'],
    queryFn: () => adminFetch<any>('/admin/queues'),
  });
  const jobs = useQuery({
    queryKey: ['admin', 'jobs'],
    queryFn: () => adminFetch<any>('/admin/jobs?take=100'),
  });

  const retry = useMutation({
    mutationFn: (id: string) => adminFetch(`/admin/jobs/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'jobs'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'queues'] });
    },
  });

  const cancel = useMutation({
    mutationFn: (id: string) => adminFetch(`/admin/jobs/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'jobs'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'queues'] });
    },
  });

  return (
    <AdminShell title="Queues">
      <div className="space-y-4">
        <Panel
          eyebrow="Backend"
          title={queues.data?.bullEnabled ? 'BullMQ' : 'JobRun fallback'}
        >
          <SimpleTable
            headers={['Queue', 'Active', 'Waiting', 'Delayed', 'Failed', 'Completed']}
            rows={(queues.data?.stats ?? []).map((q: any) => [
              q.name,
              q.active,
              q.waiting,
              q.delayed,
              q.failed,
              q.completed,
            ])}
          />
        </Panel>
        <Panel title="Recent jobs">
          <SimpleTable
            headers={['Queue', 'Job', 'Status', 'Attempts', 'Started', 'Actions']}
            rows={(jobs.data?.items ?? []).map((j: any) => [
              j.queue,
              j.jobName,
              j.status,
              j.attempts,
              new Date(j.startedAt).toLocaleString(),
              <div key={j.id} className="flex gap-1">
                <button
                  type="button"
                  className="border border-sic-border px-2 py-1 text-[11px]"
                  onClick={() => retry.mutate(j.id)}
                >
                  Retry
                </button>
                <button
                  type="button"
                  className="border border-sic-border px-2 py-1 text-[11px]"
                  onClick={() => cancel.mutate(j.id)}
                >
                  Cancel
                </button>
              </div>,
            ])}
          />
        </Panel>
      </div>
    </AdminShell>
  );
}
