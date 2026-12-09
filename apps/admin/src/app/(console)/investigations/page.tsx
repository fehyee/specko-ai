'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function InvestigationsPage() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'investigations', status, q],
    queryFn: () => {
      const params = new URLSearchParams({ take: '100' });
      if (status) params.set('status', status);
      if (q) params.set('q', q);
      return adminFetch<{ items: any[] }>(`/admin/investigations?${params}`);
    },
  });

  return (
    <AdminShell title="Investigations">
      <Panel
        eyebrow="Platform"
        title="All investigations"
        actions={
          <div className="flex gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-9 border border-sic-border bg-sic-background px-2 text-sm"
            >
              <option value="">All statuses</option>
              {['PENDING', 'COLLECTING', 'ANALYZING', 'COMPLETED', 'FAILED', 'PARTIAL'].map(
                (s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ),
              )}
            </select>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              className="h-9 w-40 border border-sic-border bg-sic-background px-3 text-sm"
            />
          </div>
        }
      >
        {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
        {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
        <SimpleTable
          headers={['Title', 'User', 'Type', 'Status', 'Evidence', 'Created']}
          rows={(data?.items ?? []).map((inv) => [
            <Link
              key={inv.id}
              href={`/investigations/${inv.id}`}
              className="text-sic-primary hover:underline"
            >
              {inv.title}
            </Link>,
            inv.user?.email ?? inv.userId,
            inv.type,
            inv.status,
            inv._count?.evidence ?? 0,
            new Date(inv.createdAt).toLocaleString(),
          ])}
        />
      </Panel>
    </AdminShell>
  );
}
