'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import type { SuggestionSource } from '@/lib/dashboard-prefs';
import {
  fetchWatchlists,
  migrateLocalWatchlistIfNeeded,
  type ServerWatchlist,
} from '@/lib/watchlists-api';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import { fetchSmartMoney } from '@/lib/smart-money';

type DashboardSideRailProps = {
  pinnedWatchlistId?: string | null;
  suggestionSource?: SuggestionSource;
  compact?: boolean;
};

export function DashboardSideRail({
  pinnedWatchlistId = null,
  suggestionSource = 'smart_money',
  compact = false,
}: DashboardSideRailProps) {
  const watchlistsQuery = useQuery({
    queryKey: queryKeys.watchlists,
    queryFn: async () => {
      await migrateLocalWatchlistIfNeeded();
      return fetchWatchlists().catch(() => [] as ServerWatchlist[]);
    },
    staleTime: queryStaleTime.watchlists,
  });

  const smartMoneyQuery = useQuery({
    queryKey: queryKeys.smartMoney,
    queryFn: fetchSmartMoney,
    staleTime: queryStaleTime.smartMoney,
  });

  const lists = watchlistsQuery.isLoading ? null : (watchlistsQuery.data ?? []);

  const visibleLists = useMemo(() => {
    if (!lists) return null;
    if (!pinnedWatchlistId) return lists;
    const pinned = lists.filter((list) => list.id === pinnedWatchlistId);
    return pinned.length ? pinned : lists;
  }, [lists, pinnedWatchlistId]);

  const pinnedList = useMemo(() => {
    if (!lists || !pinnedWatchlistId) return null;
    return lists.find((list) => list.id === pinnedWatchlistId) ?? null;
  }, [lists, pinnedWatchlistId]);

  const suggestions = useMemo(() => {
    if (suggestionSource === 'watchlist') {
      const source = pinnedList ?? lists?.[0];
      const items = source?.items ?? [];
      return items.slice(0, 3).map((item, index) => ({
        key: item.id || `watchlist-${index}`,
        title: item.title,
        detail: [item.chainId, item.subtitle].filter(Boolean).join(' · ') || 'On your watchlist',
        href: `/app/ask?q=${encodeURIComponent(
          `Research ${item.title}${item.address ? ` (${item.address})` : ''}`,
        )}`,
        chain: item.chainId,
        address: item.address,
      }));
    }

    return (smartMoneyQuery.data?.items ?? []).slice(0, 3).map((item, index) => ({
      key: `${item.chainId}-${item.address || item.symbol || 'token'}-${index}`,
      title: item.symbol,
      detail: `Smart money balance ${
        typeof item.change24hPct === 'number'
          ? `${item.change24hPct >= 0 ? '+' : ''}${item.change24hPct.toFixed(0)}%`
          : 'shift'
      } on ${item.chainId}${item.holdersCount != null ? ` · ${item.holdersCount} holders` : ''}.`,
      href: `/app/ask?q=${encodeURIComponent(
        `Research ${item.symbol} on ${item.chainId}${item.address ? ` (${item.address})` : ''}`,
      )}`,
      chain: item.chainId,
      address: item.address,
    }));
  }, [suggestionSource, pinnedList, lists, smartMoneyQuery.data?.items]);

  const pad = compact ? 'px-3 py-2.5' : 'px-4 py-3';

  return (
    <aside className={cn(compact ? 'space-y-3' : 'space-y-4')}>
      <section className="border border-sic-border bg-sic-surface/40">
        <div className={cn('flex items-center justify-between border-b border-sic-border', pad)}>
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Track</p>
            <h2 className="font-display text-sm tracking-wide text-sic-foreground">
              {pinnedWatchlistId && pinnedList ? pinnedList.name : 'Watchlists'}
            </h2>
          </div>
          <Link href="/app/watchlists" className="text-sic-primary hover:text-sic-foreground">
            <Plus className="h-4 w-4" />
          </Link>
        </div>
        {!visibleLists ? (
          <div className="m-3 h-24 animate-pulse bg-sic-surface-elevated/50" />
        ) : visibleLists.length === 0 ? (
          <p className={cn('text-sm text-sic-muted', compact ? 'px-3 py-4' : 'px-4 py-6')}>No lists yet</p>
        ) : pinnedWatchlistId && pinnedList ? (
          pinnedList.items.length === 0 ? (
            <p className={cn('text-sm text-sic-muted', compact ? 'px-3 py-4' : 'px-4 py-6')}>
              No items in this list
            </p>
          ) : (
            <ul className="divide-y divide-sic-border">
              {pinnedList.items.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <Link
                    href={
                      item.address
                        ? `/app/investigations?q=${encodeURIComponent(item.address)}`
                        : '/app/watchlists'
                    }
                    className={cn(
                      'flex items-center justify-between gap-2 hover:bg-sic-primary-muted/30',
                      compact ? 'px-3 py-2.5' : 'px-4 py-3',
                    )}
                  >
                    <span className="truncate text-sm text-sic-foreground">{item.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-sic-muted">
                      {item.chainId ?? item.kind}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : (
          <ul className="divide-y divide-sic-border">
            {visibleLists.map((list) => (
              <li key={list.id}>
                <Link
                  href="/app/watchlists"
                  className={cn(
                    'flex items-center justify-between gap-2 hover:bg-sic-primary-muted/30',
                    compact ? 'px-3 py-2.5' : 'px-4 py-3',
                  )}
                >
                  <span className="truncate text-sm text-sic-foreground">{list.name}</span>
                  <span className="font-mono text-[10px] text-sic-muted">
                    {list._count.items} items
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section data-tour="suggestions" className="border border-sic-border bg-sic-surface/40">
        <div className={cn('border-b border-sic-border', pad)}>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Suggest</p>
          <h2 className="font-display text-sm tracking-wide text-sic-foreground">
            AI Suggested Investigations
          </h2>
          <p className="mt-1 font-mono text-[10px] text-sic-muted">
            From {suggestionSource === 'watchlist' ? 'pinned watchlist' : 'smart money'}
          </p>
        </div>
        {suggestions.length === 0 ? (
          <p className={cn('text-sm text-sic-muted', compact ? 'px-3 py-4' : 'px-4 py-6')}>
            {suggestionSource === 'watchlist'
              ? 'Pin a watchlist with items to get suggestions.'
              : 'Suggestions appear when smart money signals are live.'}
          </p>
        ) : (
          <ul className={cn(compact ? 'space-y-1.5 p-2' : 'space-y-2 p-3')}>
            {suggestions.map((item) => (
              <li key={item.key} className="border border-sic-border bg-sic-background/40 p-3">
                {'chain' in item && item.chain && 'address' in item && item.address ? (
                  <TokenChartAnchor
                    token={{
                      chain: String(item.chain),
                      address: String(item.address),
                      symbol: item.title,
                    }}
                  >
                    <p className="text-sm text-sic-foreground">{item.title}</p>
                  </TokenChartAnchor>
                ) : (
                  <p className="text-sm text-sic-foreground">{item.title}</p>
                )}
                <p className="mt-1 text-xs leading-relaxed text-sic-muted">{item.detail}</p>
                <Link
                  href={item.href}
                  className={cn(
                    'sic-btn-noise mt-3 inline-flex h-8 items-center bg-sic-primary px-3 text-xs font-medium text-sic-background',
                    'hover:bg-sic-primary/90',
                  )}
                >
                  <span className="relative z-[1]">Research</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className={cn(
          'border border-dashed border-sic-border bg-sic-surface/20',
          compact ? 'px-3 py-3' : 'px-4 py-4',
        )}
      >
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Alerts</p>
        <p className="mt-2 text-sm text-sic-muted">
          Alert rules engine not shipped yet — watchlists are live; notifications come next.
        </p>
      </section>
    </aside>
  );
}
