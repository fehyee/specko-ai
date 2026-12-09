'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, ClipboardList, ShieldCheck, type LucideIcon } from 'lucide-react';

import { SmartMoneyIcon } from '@/components/icons/product-icons';

import { cn } from '@sic-ai/ui';

import { MiniSparkline } from '@/components/dashboard/MiniSparkline';
import {
  countHighConfidenceFindings,
  countInvestigationsToday,
  highConfidenceSparkSeries,
  investigationSparkSeries,
  listInvestigations,
} from '@/lib/investigations';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import { fetchSmartMoney } from '@/lib/smart-money';
import { fetchWatchlistCount, migrateLocalWatchlistIfNeeded } from '@/lib/watchlists-api';
import { listWatchlist } from '@/lib/watchlist';

type KpiCard = {
  key: string;
  label: string;
  value: string;
  hint: string;
  href: string;
  icon: LucideIcon | typeof SmartMoneyIcon;
  accent: 'ice' | 'ok' | 'warn' | 'muted';
  series: number[];
  stroke: string;
};

const accentIcon: Record<KpiCard['accent'], string> = {
  ice: 'border-sic-primary/30 bg-sic-primary-muted text-sic-primary',
  ok: 'border-sic-success/30 bg-sic-success/10 text-sic-success',
  warn: 'border-sic-warning/30 bg-sic-warning/10 text-sic-warning',
  muted: 'border-sic-border bg-sic-surface-elevated text-sic-muted',
};

export function DashboardKpis() {
  const investigationsQuery = useQuery({
    queryKey: queryKeys.investigations,
    queryFn: listInvestigations,
    staleTime: queryStaleTime.investigations,
  });

  const smartMoneyQuery = useQuery({
    queryKey: queryKeys.smartMoney,
    queryFn: fetchSmartMoney,
    staleTime: queryStaleTime.smartMoney,
  });

  const watchlistQuery = useQuery({
    queryKey: [...queryKeys.watchlists, 'count'] as const,
    queryFn: async () => {
      await migrateLocalWatchlistIfNeeded();
      return fetchWatchlistCount().catch(() => listWatchlist().length);
    },
    staleTime: queryStaleTime.watchlists,
  });

  const cards = useMemo((): KpiCard[] | null => {
    if (
      investigationsQuery.isLoading ||
      smartMoneyQuery.isLoading ||
      watchlistQuery.isLoading
    ) {
      return null;
    }

    const investigations = investigationsQuery.data ?? [];
    const smartMoney = smartMoneyQuery.data ?? null;
    const watchlistCount = watchlistQuery.data ?? 0;
    const today = countInvestigationsToday(investigations);
    const high = countHighConfidenceFindings(investigations);
    const smartCount = smartMoney?.signalCount ?? 0;
    const accumulating = smartMoney?.accumulatingCount ?? 0;

    return [
      {
        key: 'investigations',
        label: 'Total Investigations',
        value: String(investigations.length),
        hint: today > 0 ? `+${today} today` : 'None created today',
        href: '/app/investigations',
        icon: ClipboardList,
        accent: 'ice',
        series: investigationSparkSeries(investigations),
        stroke: 'var(--sic-primary)',
      },
      {
        key: 'confidence',
        label: 'High Confidence',
        value: String(high),
        hint: high > 0 ? 'Findings ≥ 85% / HIGH' : 'No high-confidence findings yet',
        href: '/app/investigations',
        icon: ShieldCheck,
        accent: 'ok',
        series: highConfidenceSparkSeries(investigations),
        stroke: 'var(--sic-success)',
      },
      {
        key: 'watchlist',
        label: 'Watchlist',
        value: String(watchlistCount),
        hint: watchlistCount > 0 ? 'Synced to your account' : 'No tracked targets yet',
        href: '/app/watchlists',
        icon: Bell,
        accent: 'warn',
        series: watchlistCount
          ? Array.from({ length: Math.min(7, watchlistCount) }, (_, index) => index + 1)
          : [0],
        stroke: 'var(--sic-warning)',
      },
      {
        key: 'smart-money',
        label: 'Smart Money',
        value: String(smartCount),
        hint: smartMoney
          ? smartMoney.degraded
            ? `${accumulating} flow signals · degraded`
            : accumulating > 0
              ? `↑ ${accumulating} accumulating`
              : smartMoney.subtitle
          : 'Signals unavailable',
        href: '/app/smart-money',
        icon: SmartMoneyIcon,
        accent: smartCount ? 'ice' : 'muted',
        series: smartMoney?.series?.length ? smartMoney.series : [0],
        stroke: 'var(--sic-primary)',
      },
    ];
  }, [
    investigationsQuery.data,
    investigationsQuery.isLoading,
    smartMoneyQuery.data,
    smartMoneyQuery.isLoading,
    watchlistQuery.data,
    watchlistQuery.isLoading,
  ]);

  const error =
    investigationsQuery.isError && smartMoneyQuery.isError && watchlistQuery.isError
      ? 'Failed to load KPIs'
      : null;

  if (error && !cards) {
    return (
      <section className="border border-sic-danger/30 bg-sic-danger/5 px-4 py-3 text-sm text-sic-danger">
        {error}
      </section>
    );
  }

  if (!cards) {
    return (
      <section className="grid grid-cols-2 gap-6 sm:gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-[108px] animate-pulse border border-sic-border bg-sic-surface/40"
            aria-hidden
          />
        ))}
      </section>
    );
  }

  return (
    <section className="grid grid-cols-2 gap-6 sm:gap-3 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.key}
            href={card.href}
            className={cn(
              'group border border-sic-border bg-sic-surface/50 px-3 py-3 transition-colors sm:px-4 sm:py-3.5',
              'hover:border-sic-primary/35 hover:bg-sic-surface',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
            )}
          >
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[10px] leading-snug tracking-[0.14em] text-sic-muted uppercase sm:tracking-[0.16em]">
                  {card.label}
                </p>
                <p className="mt-1.5 font-display text-2xl tracking-wide text-sic-foreground sm:mt-2 sm:text-3xl">
                  {card.value}
                </p>
                <p className="mt-1 text-xs leading-snug text-sic-muted">{card.hint}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2 sm:gap-3">
                <span
                  className={cn(
                    'inline-flex h-7 w-7 items-center justify-center border sm:h-8 sm:w-8',
                    accentIcon[card.accent],
                  )}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
                </span>
                <MiniSparkline values={card.series} stroke={card.stroke} className="h-6 w-12 sm:h-7 sm:w-[72px]" />
              </div>
            </div>
          </Link>
        );
      })}
    </section>
  );
}
