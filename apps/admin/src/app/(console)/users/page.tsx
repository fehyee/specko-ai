'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

type UserRow = {
  id: string;
  email: string;
  username: string | null;
  role: string;
  adminTier: string | null;
  status: string;
  investigationCount: number;
  lastActiveAt: string | null;
  createdAt: string;
};

export default function UsersPage() {
  const [q, setQ] = useState('');
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'users', q],
    queryFn: () =>
      adminFetch<{ items: UserRow[] }>(`/admin/users?take=100${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, string> }) =>
      adminFetch(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  return (
    <AdminShell title="Users">
      <Panel
        eyebrow="Directory"
        title="Platform users"
        actions={
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search email / username"
            className="h-9 w-56 border border-sic-border bg-sic-background px-3 text-sm outline-none"
          />
        }
      >
        {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
        {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
        <SimpleTable
          headers={['Email', 'Role', 'Status', 'Investigations', 'Last active', 'Actions']}
          rows={(data?.items ?? []).map((u) => [
            <div key="e">
              <Link href={`/users/${u.id}`} className="text-sic-primary hover:underline">
                {u.email}
              </Link>
              <p className="font-mono text-[10px] text-sic-muted">{u.username || '—'}</p>
            </div>,
            `${u.role}${u.adminTier ? `/${u.adminTier}` : ''}`,
            u.status,
            u.investigationCount,
            u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : '—',
            <div key="a" className="flex flex-wrap gap-1">
              <button
                type="button"
                className="border border-sic-border px-2 py-1 text-[11px]"
                onClick={() =>
                  patch.mutate({
                    id: u.id,
                    body: { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' },
                  })
                }
              >
                {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
              </button>
              {u.role !== 'ADMIN' ? (
                <button
                  type="button"
                  className="border border-sic-border px-2 py-1 text-[11px]"
                  onClick={() =>
                    patch.mutate({ id: u.id, body: { role: 'ADMIN', adminTier: 'SUPPORT' } })
                  }
                >
                  Make admin
                </button>
              ) : null}
            </div>,
          ])}
        />
      </Panel>
    </AdminShell>
  );
}
