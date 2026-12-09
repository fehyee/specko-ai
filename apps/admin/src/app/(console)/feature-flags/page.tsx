'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel, SimpleTable } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function FeatureFlagsPage() {
  const qc = useQueryClient();
  const [key, setKey] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'flags'],
    queryFn: () => adminFetch<{ items: any[] }>('/admin/feature-flags'),
  });

  const create = useMutation({
    mutationFn: () =>
      adminFetch('/admin/feature-flags', {
        method: 'POST',
        body: JSON.stringify({ key, enabled: false, rolloutPercent: 0 }),
      }),
    onSuccess: () => {
      setKey('');
      void qc.invalidateQueries({ queryKey: ['admin', 'flags'] });
    },
  });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      adminFetch(`/admin/feature-flags/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'flags'] }),
  });

  return (
    <AdminShell title="Feature Flags">
      <Panel
        title="Flags"
        actions={
          <div className="flex gap-2">
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="new_flag_key"
              className="h-9 w-44 border border-sic-border bg-sic-background px-3 text-sm"
            />
            <button
              type="button"
              disabled={!key.trim()}
              className="border border-sic-border px-3 text-xs disabled:opacity-50"
              onClick={() => create.mutate()}
            >
              Add
            </button>
          </div>
        }
      >
        {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
        {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
        <SimpleTable
          headers={['Key', 'Enabled', 'Rollout %', 'Internal', 'Actions']}
          rows={(data?.items ?? []).map((f) => [
            <div key="k">
              <p>{f.key}</p>
              <p className="text-xs text-sic-muted">{f.description || '—'}</p>
            </div>,
            f.enabled ? 'on' : 'off',
            f.rolloutPercent,
            f.internalOnly ? 'yes' : 'no',
            <div key="a" className="flex flex-wrap gap-1">
              <button
                type="button"
                className="border border-sic-border px-2 py-1 text-[11px]"
                onClick={() => patch.mutate({ id: f.id, body: { enabled: !f.enabled } })}
              >
                Toggle
              </button>
              <button
                type="button"
                className="border border-sic-border px-2 py-1 text-[11px]"
                onClick={() =>
                  patch.mutate({
                    id: f.id,
                    body: { internalOnly: !f.internalOnly },
                  })
                }
              >
                {f.internalOnly ? 'Open to all' : 'Internal only'}
              </button>
              <button
                type="button"
                className="border border-sic-border px-2 py-1 text-[11px]"
                onClick={() =>
                  patch.mutate({
                    id: f.id,
                    body: { rolloutPercent: Math.min(100, f.rolloutPercent + 10) },
                  })
                }
              >
                +10%
              </button>
            </div>,
          ])}
        />
      </Panel>
    </AdminShell>
  );
}
