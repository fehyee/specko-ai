'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { MOVERS_CHAINS } from '@/lib/chains';
import {
  DEFAULT_DASHBOARD_PREFS,
  type DashboardPrefs,
  useDashboardPrefs,
} from '@/lib/dashboard-prefs';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import {
  fetchWatchlists,
  migrateLocalWatchlistIfNeeded,
  type ServerWatchlist,
} from '@/lib/watchlists-api';
import { SicSelect } from '@/components/ui/SicSelect';

type Props = {
  open: boolean;
  onClose: () => void;
};

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 border border-sic-border bg-sic-background/40 px-3 py-2.5">
      <span className="min-w-0">
        <span className="block text-sm text-sic-foreground">{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-sic-muted">{description}</span> : null}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--sic-primary)]"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">{label}</span>
      <SicSelect
        value={value}
        onChange={onChange}
        options={options}
        className="block w-full"
        aria-label={label}
      />
    </label>
  );
}

export function DashboardLayoutSheet({ open, onClose }: Props) {
  const { prefs, setPrefs } = useDashboardPrefs();
  const [draft, setDraft] = useState<DashboardPrefs>(prefs);
  const [mounted, setMounted] = useState(false);

  const watchlistsQuery = useQuery({
    queryKey: queryKeys.watchlists,
    queryFn: async () => {
      await migrateLocalWatchlistIfNeeded();
      return fetchWatchlists().catch(() => [] as ServerWatchlist[]);
    },
    staleTime: queryStaleTime.watchlists,
    enabled: open,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) setDraft(prefs);
  }, [open, prefs]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const lists = watchlistsQuery.data ?? [];

  return createPortal(
    <div className="fixed inset-0 z-[200] flex justify-end" role="presentation">
      <button
        type="button"
        aria-label="Close layout settings"
        className="absolute inset-0 bg-sic-background/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-layout-title"
        className="relative flex h-full w-full max-w-md flex-col border-l border-sic-border bg-sic-surface shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-sic-border px-4 py-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Dashboard</p>
            <h2 id="dashboard-layout-title" className="font-display text-sm tracking-wide text-sic-foreground">
              Customize
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-sic-muted hover:text-sic-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4">
          <section className="space-y-2">
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Modules</p>
            <div className="space-y-2">
              <ToggleRow
                label="KPI strip"
                checked={draft.modules.kpis}
                onChange={(kpis) => setDraft((d) => ({ ...d, modules: { ...d.modules, kpis } }))}
              />
              <ToggleRow
                label="Market Overview"
                checked={draft.modules.marketOverview}
                onChange={(marketOverview) =>
                  setDraft((d) => ({ ...d, modules: { ...d.modules, marketOverview } }))
                }
              />
              <ToggleRow
                label="Smart Money"
                checked={draft.modules.smartMoney}
                onChange={(smartMoney) =>
                  setDraft((d) => ({ ...d, modules: { ...d.modules, smartMoney } }))
                }
              />
              <ToggleRow
                label="Recent Investigations"
                checked={draft.modules.recentInvestigations}
                onChange={(recentInvestigations) =>
                  setDraft((d) => ({ ...d, modules: { ...d.modules, recentInvestigations } }))
                }
              />
              <ToggleRow
                label="Watchlists rail"
                description="Side column with lists and suggestions"
                checked={draft.modules.sideRail}
                onChange={(sideRail) =>
                  setDraft((d) => ({ ...d, modules: { ...d.modules, sideRail } }))
                }
              />
            </div>
          </section>

          <section className="space-y-3">
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Default focus
            </p>
            <SelectField
              label="Movers tab"
              value={draft.moversDefaultTab}
              onChange={(moversDefaultTab) =>
                setDraft((d) => ({
                  ...d,
                  moversDefaultTab: moversDefaultTab as DashboardPrefs['moversDefaultTab'],
                }))
              }
              options={[
                { value: 'overview', label: 'Overview' },
                { value: 'gainers', label: 'Top Gainers' },
                { value: 'losers', label: 'Top Losers' },
              ]}
            />
            <SelectField
              label="Default chain"
              value={draft.moversDefaultChain}
              onChange={(moversDefaultChain) =>
                setDraft((d) => ({
                  ...d,
                  moversDefaultChain: moversDefaultChain as DashboardPrefs['moversDefaultChain'],
                }))
              }
              options={MOVERS_CHAINS.map((c) => ({ value: c.id, label: c.name }))}
            />
            <SelectField
              label="Smart Money sort"
              value={draft.smartMoneySort}
              onChange={(smartMoneySort) =>
                setDraft((d) => ({
                  ...d,
                  smartMoneySort: smartMoneySort as DashboardPrefs['smartMoneySort'],
                }))
              }
              options={[
                { value: 'change24h', label: '24h change %' },
                { value: 'valueUsd', label: 'Value (USD)' },
              ]}
            />
          </section>

          <section className="space-y-3">
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Watchlist rail
            </p>
            <SelectField
              label="Pinned list"
              value={draft.pinnedWatchlistId ?? ''}
              onChange={(value) =>
                setDraft((d) => ({
                  ...d,
                  pinnedWatchlistId: value || null,
                }))
              }
              options={[
                { value: '', label: 'All lists' },
                ...lists.map((list) => ({
                  value: list.id,
                  label: `${list.name} (${list._count.items})`,
                })),
              ]}
            />
            <SelectField
              label="Suggestions from"
              value={draft.suggestionSource}
              onChange={(suggestionSource) =>
                setDraft((d) => ({
                  ...d,
                  suggestionSource: suggestionSource as DashboardPrefs['suggestionSource'],
                }))
              }
              options={[
                { value: 'smart_money', label: 'Smart Money signals' },
                { value: 'watchlist', label: 'Pinned watchlist' },
              ]}
            />
          </section>

          <section className="space-y-3">
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Density & layout
            </p>
            <SelectField
              label="Density"
              value={draft.density}
              onChange={(density) =>
                setDraft((d) => ({
                  ...d,
                  density: density as DashboardPrefs['density'],
                }))
              }
              options={[
                { value: 'comfortable', label: 'Roomy' },
                { value: 'compact', label: 'Compact' },
              ]}
            />
            <SelectField
              label="Main area"
              value={draft.mainLayout}
              onChange={(mainLayout) =>
                setDraft((d) => ({
                  ...d,
                  mainLayout: mainLayout as DashboardPrefs['mainLayout'],
                }))
              }
              options={[
                { value: 'withRail', label: '2-column (main + rail)' },
                { value: 'singleColumn', label: '1-column (stacked)' },
              ]}
            />
          </section>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-sic-border px-4 py-3">
          <button
            type="button"
            onClick={() => {
              setDraft({
                ...DEFAULT_DASHBOARD_PREFS,
                modules: { ...DEFAULT_DASHBOARD_PREFS.modules },
              });
            }}
            className="h-9 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground"
          >
            Reset
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="h-9 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setPrefs(draft);
              onClose();
            }}
            className={cn(
              'sic-btn-noise h-9 bg-sic-primary px-3 text-sm font-medium text-sic-background',
              'hover:bg-sic-primary/90',
            )}
          >
            <span className="relative z-[1]">Save</span>
          </button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
