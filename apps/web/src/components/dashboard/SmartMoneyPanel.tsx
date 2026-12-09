'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { cn } from '@sic-ai/ui';

import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import type { SmartMoneySort } from '@/lib/dashboard-prefs';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import { fetchSmartMoney } from '@/lib/smart-money';

function formatUsd(value?: number) {
  if (value == null || !Number.isFinite(value)) return null;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function formatChange(value?: number) {
  if (value == null || !Number.isFinite(value)) return null;
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

type SmartMoneyPanelProps = {
  sortBy?: SmartMoneySort;
  compact?: boolean;
};

export function SmartMoneyPanel({ sortBy = 'change24h', compact = false }: SmartMoneyPanelProps) {
  const { data = null, isLoading: loading } = useQuery({
    queryKey: queryKeys.smartMoney,
    queryFn: fetchSmartMoney,
    staleTime: queryStaleTime.smartMoney,
  });

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (!list.length) return list;
    const sorted = [...list];
    if (sortBy === 'valueUsd') {
      sorted.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
    } else {
      sorted.sort((a, b) => (b.change24hPct ?? Number.NEGATIVE_INFINITY) - (a.change24hPct ?? Number.NEGATIVE_INFINITY));
    }
    return sorted;
  }, [data?.items, sortBy]);

  return (
    <section
      className={cn(
        'flex min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden border border-sic-border bg-sic-surface/40',
        compact ? 'h-[360px]' : 'h-[450px]',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center justify-between gap-2 border-b border-sic-border',
          compact ? 'px-3 py-2' : 'px-4 py-3',
        )}
      >
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Signals</p>
          <h2 className="font-display text-sm tracking-wide text-sic-foreground">
            Smart Money Activity
          </h2>
        </div>
        <Link
          href="/app/smart-money"
          className="font-mono text-[10px] tracking-wide text-sic-primary hover:text-sic-foreground"
        >
          View all →
        </Link>
      </div>

      <div className={cn('min-h-0 flex-1 overflow-y-auto', compact ? 'p-1.5' : 'p-2')}>
        {loading ? (
          <ul className="divide-y divide-sic-border/80" aria-hidden>
            {Array.from({ length: 6 }).map((_, index) => (
              <li key={index} className="flex items-center gap-3 px-2 py-2.5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-3.5 w-20 animate-pulse bg-sic-surface-elevated" />
                  <div className="h-2.5 w-28 animate-pulse bg-sic-surface-elevated/70" />
                </div>
                <div className="space-y-1.5">
                  <div className="ml-auto h-3 w-10 animate-pulse bg-sic-surface-elevated" />
                  <div className="ml-auto h-2.5 w-8 animate-pulse bg-sic-surface-elevated/70" />
                </div>
              </li>
            ))}
          </ul>
        ) : items.length ? (
          <ul className="divide-y divide-sic-border/80">
            {items.map((item, index) => {
              const change = formatChange(item.change24hPct);
              const usd = formatUsd(item.valueUsd);
              return (
                <li
                  key={`${item.chainId}-${item.address || item.symbol || 'token'}-${index}`}
                >
                  <TokenChartAnchor
                    token={{
                      chain: item.chainId,
                      address: item.address,
                      symbol: item.symbol,
                    }}
                    className="block w-full"
                  >
                    <Link
                      href={`/app/tokens/${encodeURIComponent(item.chainId)}/${encodeURIComponent(item.address)}`}
                      className="flex items-center gap-3 px-2 py-2.5 transition-colors hover:bg-sic-primary-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-sic-foreground">{item.symbol}</p>
                        <p className="truncate font-mono text-[10px] text-sic-muted">
                          {item.chainId}
                          {item.holdersCount != null ? ` · ${item.holdersCount} SM holders` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        {usd ? <p className="font-mono text-[11px] text-sic-foreground">{usd}</p> : null}
                        {change ? (
                          <p
                            className={cn(
                              'font-mono text-[11px]',
                              (item.change24hPct ?? 0) >= 0 ? 'text-sic-success' : 'text-sic-danger',
                            )}
                          >
                            {change}
                          </p>
                        ) : null}
                      </div>
                    </Link>
                  </TokenChartAnchor>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-3 py-10 text-center text-sm text-sic-muted">No smart money signals</p>
        )}
      </div>
      {data?.degraded ? (
        <p className="shrink-0 border-t border-sic-border px-4 py-2 font-mono text-[10px] text-sic-warning">
          Degraded feed
        </p>
      ) : null}
    </section>
  );
}
