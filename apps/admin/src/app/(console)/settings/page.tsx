'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { AdminShell } from '@/components/layout/AdminShell';
import { Panel } from '@/components/ui/DataTable';
import { adminFetch } from '@/lib/api';

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => adminFetch<{ items: Array<{ key: string; value: any }> }>('/admin/settings'),
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data?.items) return;
    const next: Record<string, string> = {};
    for (const item of data.items) {
      next[item.key] = JSON.stringify(item.value, null, 2);
    }
    setDrafts(next);
  }, [data]);

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: Record<string, unknown> }) =>
      adminFetch('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ key, value }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'settings'] }),
  });

  const audit = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => adminFetch<{ items: any[] }>('/admin/audit?take=30'),
  });

  return (
    <AdminShell title="System Settings">
      {isLoading ? <p className="text-sm text-sic-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-sic-danger">{(error as Error).message}</p> : null}
      <div className="space-y-4">
        {(data?.items ?? []).map((item) => (
          <Panel
            key={item.key}
            eyebrow="PlatformSetting"
            title={item.key}
            actions={
              <button
                type="button"
                className="border border-sic-border px-3 py-1.5 text-xs"
                onClick={() => {
                  try {
                    const value = JSON.parse(drafts[item.key] || '{}');
                    save.mutate({ key: item.key, value });
                  } catch {
                    alert('Invalid JSON');
                  }
                }}
              >
                Save
              </button>
            }
          >
            <textarea
              value={drafts[item.key] ?? ''}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))}
              rows={8}
              className="w-full border border-sic-border bg-sic-background p-3 font-mono text-xs outline-none"
            />
          </Panel>
        ))}

        <Panel title="Audit log (recent)">
          <ul className="space-y-2 text-sm">
            {(audit.data?.items ?? []).map((a) => (
              <li key={a.id} className="border border-sic-border/70 px-3 py-2">
                <p className="font-mono text-[10px] text-sic-muted">
                  {new Date(a.createdAt).toLocaleString()} · {a.actor?.email || 'system'}
                </p>
                <p>
                  {a.action} → {a.targetType}
                  {a.targetId ? `:${a.targetId}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </AdminShell>
  );
}
