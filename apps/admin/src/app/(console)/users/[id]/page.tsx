'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable, StatCard } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function UserDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () => adminFetch<any>(`/admin/users/${id}`),
  });

  const reset = useMutation({
    mutationFn: () => adminFetch(`/admin/users/${id}/reset-password`, { method: 'POST' }),
  });

  const remove = useMutation({
    mutationFn: () => adminFetch(`/admin/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      window.location.href = '/users';
    },
  });

  return (
    <AdminShell title="User detail">
      <p className="mb-4 text-sm">
        <Link href="/users" className="text-sic-primary hover:underline">
          ← Users
        </Link>
      </p>
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      {data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Email" value={data.email} />
            <StatCard label="Role" value={`${data.role}${data.adminTier ? ` / ${data.adminTier}` : ''}`} />
            <StatCard
              label="AI usage"
              value={data.aiUsage?.requests ?? 0}
              hint={`$${(data.aiUsage?.costUsd ?? 0).toFixed(4)} · ${data.aiUsage?.tokens ?? 0} tok`}
            />
          </div>
          <Panel
            title="Actions"
            actions={
              <div className="flex gap-2">
                <button
                  type="button"
                  className="border border-sic-border px-3 py-1.5 text-xs"
                  onClick={() => reset.mutate()}
                >
                  Reset password email
                </button>
                <button
                  type="button"
                  className="border border-sic-danger/50 px-3 py-1.5 text-xs text-sic-danger"
                  onClick={() => {
                    if (confirm('Delete this user permanently?')) remove.mutate();
                  }}
                >
                  Delete
                </button>
              </div>
            }
          >
            <p className="text-sm text-sic-muted">
              Status {data.status} · created {new Date(data.createdAt).toLocaleString()}
            </p>
            {reset.isSuccess ? (
              <p className="mt-2 text-sm text-sic-primary">Reset email queued.</p>
            ) : null}
          </Panel>
          <Panel title="Investigations">
            <SimpleTable
              headers={['Title', 'Type', 'Status', 'Created']}
              rows={(data.investigations ?? []).map((inv: any) => [
                <Link key={inv.id} href={`/investigations/${inv.id}`} className="text-sic-primary">
                  {inv.title}
                </Link>,
                inv.type,
                inv.status,
                new Date(inv.createdAt).toLocaleString(),
              ])}
            />
          </Panel>
          <Panel title="Watchlists">
            <SimpleTable
              headers={['Name', 'Items']}
              rows={(data.watchlists ?? []).map((w: any) => [w.name, w._count?.items ?? 0])}
              empty="No watchlists"
            />
          </Panel>
        </div>
      ) : null}
    </AdminShell>
  );
}
