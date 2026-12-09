'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { cn } from '@sic-ai/ui';

import { fetchMarketMovers } from '@/lib/classify-target';
import { MOVERS_CHAINS, chainLogoUrl, type MoversChainId } from '@/lib/chains';
import { fetchMarketOverview, formatPct, formatUsdTrillions } from '@/lib/market-overview';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import { TokenIdentity } from '@/components/tokens/TokenIdentity';

type Tab = 'overview' | 'gainers' | 'losers';

function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const drag = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  function onPointerDown(event: React.PointerEvent<T>) {
    const el = ref.current;
    if (!el || event.button !== 0) return;
    // Don't capture yet — capture only after a real drag so clicks reach pills.
    drag.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  }

  function onPointerMove(event: React.PointerEvent<T>) {
    const el = ref.current;
    if (!el || !drag.current.active) return;
    const delta = event.clientX - drag.current.startX;
    if (!drag.current.moved && Math.abs(delta) > 8) {
      drag.current.moved = true;
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      el.style.cursor = 'grabbing';
    }
    if (!drag.current.moved) return;
    el.scrollLeft = drag.current.scrollLeft - delta;
  }

  function endDrag(event: React.PointerEvent<T>) {
    const el = ref.current;
    if (!el || !drag.current.active) return;
    const wasDragging = drag.current.moved;
    drag.current.active = false;
    drag.current.pointerId = null;
    el.style.cursor = 'grab';
    try {
      if (wasDragging) el.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  }

  function onClickCapture(event: React.MouseEvent<T>) {
    // Suppress click only after an actual drag (not micro-jitter from a tap).
    if (drag.current.moved) {
      event.preventDefault();
      event.stopPropagation();
    }
    drag.current.moved = false;
  }

  return {
    ref,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onClickCapture,
    },
  };
}

function FearGreedGauge({ value, label }: { value: number; label: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  const angle = -90 + (clamped / 100) * 180;
  const tone =
    clamped >= 55 ? 'text-sic-success' : clamped >= 45 ? 'text-sic-primary' : 'text-sic-warning';

  return (
    <div className="flex flex-col items-center justify-center px-2 py-1">
      <div className="relative h-16 w-28">
        <svg viewBox="0 0 120 70" className="h-full w-full" aria-hidden>
          <path
            d="M 10 60 A 50 50 0 0 1 110 60"
            fill="none"
            stroke="var(--sic-border)"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 10 60 A 50 50 0 0 1 110 60"
            fill="none"
            stroke="var(--sic-primary)"
            strokeOpacity="0.35"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${(clamped / 100) * 157} 157`}
          />
          <line
            x1="60"
            y1="60"
            x2="60"
            y2="22"
            stroke="var(--sic-foreground)"
            strokeWidth="2"
            strokeLinecap="round"
            transform={`rotate(${angle} 60 60)`}
          />
          <circle cx="60" cy="60" r="3.5" fill="var(--sic-foreground)" />
        </svg>
      </div>
      <p className={cn('font-display text-xl tabular-nums', tone)}>{clamped}</p>
      <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">{label}</p>
    </div>
  );
}

function Metric({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change?: string | null;
}) {
  const up = change?.startsWith('+');
  const down = change?.startsWith('-');
  return (
    <div className="flex h-auto min-w-0 flex-col border border-sic-border/80 bg-sic-background/40 px-3 py-3 sm:h-full">
      <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase break-words">{label}</p>
      <p className="mt-2 font-display text-xl tracking-wide text-sic-foreground truncate">{value}</p>
      {change ? (
        <p
          className={cn(
            'mt-1 font-mono text-[11px]',
            up ? 'text-sic-success' : down ? 'text-sic-danger' : 'text-sic-muted',
          )}
        >
          {change}
        </p>
      ) : (
        <p className="mt-1 font-mono text-[11px] text-sic-muted">24h</p>
      )}
    </div>
  );
}

function BtcDominanceCard({
  pct,
  change,
}: {
  pct?: number;
  change?: string | null;
}) {
  const btc = pct != null && Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : null;
  const others = btc != null ? 100 - btc : null;
  const up = change?.startsWith('+');
  const down = change?.startsWith('-');

  return (
    <div className="flex h-auto min-w-0 flex-col border border-sic-border/80 bg-sic-background/40 px-3 py-3 sm:h-full">
      <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase break-words">
        BTC Dominance
      </p>
      <p className="mt-2 font-display text-xl tracking-wide text-sic-foreground truncate">
        {btc != null ? `${btc.toFixed(1)}%` : '—'}
      </p>
      {change ? (
        <p
          className={cn(
            'mt-1 font-mono text-[11px]',
            up ? 'text-sic-success' : down ? 'text-sic-danger' : 'text-sic-muted',
          )}
        >
          {change}
        </p>
      ) : (
        <p className="mt-1 font-mono text-[11px] text-sic-muted">24h</p>
      )}

      {btc != null ? (
        <div className="mt-auto space-y-1.5 pt-3">
          <div
            className="flex h-2 w-full overflow-hidden border border-sic-border/60 bg-sic-surface"
            role="img"
            aria-label={`Bitcoin ${btc.toFixed(1)} percent, others ${others!.toFixed(1)} percent`}
          >
            <span className="h-full bg-sic-primary" style={{ width: `${btc}%` }} />
            <span className="h-full bg-sic-border-strong" style={{ width: `${others}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 font-mono text-[10px] tracking-wide text-sic-muted">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="h-1.5 w-1.5 shrink-0 bg-sic-primary" aria-hidden />
              <span className="truncate">BTC {btc.toFixed(1)}%</span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="truncate">Others {others!.toFixed(1)}%</span>
              <span className="h-1.5 w-1.5 shrink-0 bg-sic-border-strong" aria-hidden />
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-4 sm:h-full sm:grid-rows-2 sm:gap-3 [&>*]:min-w-0" aria-hidden>
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="flex h-full min-h-0 flex-col gap-2 border border-sic-border bg-sic-background/40 px-3 py-3"
        >
          <div className="h-2.5 w-16 animate-pulse bg-sic-surface-elevated" />
          <div className="mt-1 h-6 w-20 animate-pulse bg-sic-surface-elevated" />
          <div className="mt-auto h-2 w-full animate-pulse bg-sic-surface-elevated/70" />
        </div>
      ))}
    </div>
  );
}

function ChainIcon({ chainId, name }: { chainId: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-sic-primary-muted font-mono text-[8px] text-sic-primary">
        {name.slice(0, 1)}
      </span>
    );
  }
  return (
    <Image
      src={chainLogoUrl(chainId)}
      alt=""
      width={16}
      height={16}
      className="h-4 w-4 rounded-sm"
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}

type MarketOverviewPanelProps = {
  defaultTab?: Tab;
  defaultChain?: MoversChainId;
  compact?: boolean;
};

export function MarketOverviewPanel({
  defaultTab = 'overview',
  defaultChain = 'robinhood',
  compact = false,
}: MarketOverviewPanelProps) {
  const [tab, setTab] = useState<Tab>(defaultTab);
  const [chain, setChain] = useState<MoversChainId>(defaultChain);
  const chainStrip = useDragScroll<HTMLDivElement>();

  const overviewQuery = useQuery({
    queryKey: queryKeys.marketOverview,
    queryFn: fetchMarketOverview,
    staleTime: queryStaleTime.marketOverview,
    enabled: tab === 'overview',
  });

  const moversQuery = useQuery({
    queryKey: queryKeys.marketMovers(tab, chain),
    queryFn: () => fetchMarketMovers(tab as 'gainers' | 'losers', chain),
    staleTime: queryStaleTime.marketMovers,
    enabled: tab === 'gainers' || tab === 'losers',
  });

  const overview = overviewQuery.data ?? null;
  const movers = moversQuery.data ?? null;
  const loading = tab === 'overview' ? overviewQuery.isLoading : moversQuery.isLoading;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'gainers', label: 'Top Gainers' },
    { id: 'losers', label: 'Top Losers' },
  ];

  const chainName = MOVERS_CHAINS.find((c) => c.id === chain)?.name ?? chain;

  return (
    <section
      data-tour="market"
      className={cn(
        'flex w-full min-w-0 max-w-full flex-col border border-sic-border bg-sic-surface/40',
        compact ? 'sm:h-[360px] sm:overflow-hidden' : 'sm:h-[450px] sm:overflow-hidden',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 flex-col gap-2 border-b border-sic-border sm:flex-row sm:items-center sm:justify-between',
          compact ? 'px-3 py-2' : 'px-4 py-3',
        )}
      >
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Market</p>
          <h2 className="font-display text-sm tracking-wide text-sic-foreground">Market Overview</h2>
        </div>
        <div
          className={cn(
            'flex min-w-0 items-center gap-1 overflow-x-auto',
            '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          )}
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'shrink-0 px-2.5 py-1 font-mono text-[10px] tracking-wide uppercase transition-colors whitespace-nowrap',
                tab === item.id
                  ? 'bg-sic-primary-muted text-sic-primary'
                  : 'text-sic-muted hover:text-sic-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-w-0 shrink-0 overflow-hidden border-b border-sic-border px-4 py-2">
        <div
          ref={chainStrip.ref}
          {...chainStrip.handlers}
          className={cn(
            'flex w-full min-w-0 max-w-full cursor-grab items-center gap-2 overflow-x-auto select-none',
            '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          )}
        >
          <span className="shrink-0 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
            Chain
          </span>
          {MOVERS_CHAINS.map((item) => {
            const active = chain === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.name}
                onClick={() => {
                  setChain(item.id);
                  if (tab === 'overview') setTab('gainers');
                }}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 border px-2 py-1 text-xs transition-colors',
                  active
                    ? 'border-sic-primary/40 bg-sic-primary-muted text-sic-foreground'
                    : 'border-sic-border text-sic-muted hover:border-sic-border-strong hover:text-sic-foreground',
                )}
              >
                <ChainIcon chainId={item.id} name={item.name} />
                <span className="hidden sm:inline">{item.name}</span>
              </button>
            );
          })}
        </div>
        {tab !== 'overview' ? (
          <p className="mt-1.5 font-mono text-[10px] text-sic-muted">
            {tab === 'gainers' ? 'Top gainers' : 'Top losers'} · {chainName} · 24h
          </p>
        ) : null}
      </div>

      <div className="min-w-0 p-4 sm:min-h-0 sm:flex-1 sm:overflow-x-hidden sm:overflow-y-auto">
        {loading ? (
          tab === 'overview' ? (
            <OverviewSkeleton />
          ) : (
            <ul className="divide-y divide-sic-border" aria-hidden>
              {Array.from({ length: 6 }).map((_, index) => (
                <li key={index} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="h-3 w-5 animate-pulse rounded-sm bg-sic-surface-elevated" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3.5 w-24 animate-pulse rounded-sm bg-sic-surface-elevated" />
                    <div className="h-2.5 w-16 animate-pulse rounded-sm bg-sic-surface-elevated/70" />
                  </div>
                  <span className="h-3 w-12 animate-pulse rounded-sm bg-sic-surface-elevated" />
                </li>
              ))}
            </ul>
          )
        ) : tab === 'overview' && overview ? (
          <div className="h-full min-w-0">
            <div className="grid min-w-0 grid-cols-2 gap-4 sm:h-full sm:grid-rows-2 sm:gap-3 [&>*]:min-w-0">
              <Metric
                label="Total Market Cap"
                value={formatUsdTrillions(overview.marketCapUsd)}
                change={formatPct(overview.marketCapChange24hPct)}
              />
              <Metric
                label="24h Volume"
                value={formatUsdTrillions(overview.volume24hUsd)}
                change={formatPct(overview.volumeChange24hPct)}
              />
              <BtcDominanceCard
                pct={overview.btcDominancePct}
                change={formatPct(overview.btcDominanceChangePct, 2)}
              />
              <div className="flex h-auto min-w-0 flex-col border border-sic-border/80 bg-sic-background/40 px-3 py-2 sm:h-full sm:min-h-0">
                <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
                  Fear & Greed
                </p>
                {overview.fearGreed ? (
                  <div className="flex items-center justify-center sm:min-h-0 sm:flex-1 sm:overflow-hidden">
                    <FearGreedGauge value={overview.fearGreed.value} label={overview.fearGreed.label} />
                  </div>
                ) : (
                  <p className="mt-6 text-center text-sm text-sic-muted">Unavailable</p>
                )}
              </div>
            </div>
          </div>
        ) : tab !== 'overview' && movers ? (
          <ul className="divide-y divide-sic-border">
            {movers.items.slice(0, 6).map((item) => (
              <li key={item.address} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="w-5 shrink-0 font-mono text-[10px] text-sic-muted">{item.rank}</span>
                <TokenChartAnchor
                  token={{
                    chain,
                    address: item.address,
                    symbol: item.symbol,
                  }}
                  className="min-w-0 flex-1"
                >
                  <Link
                    href={`/app/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(item.address)}`}
                    className="block min-w-0 hover:opacity-90"
                  >
                    <TokenIdentity
                      chain={chain}
                      address={item.address}
                      symbol={item.symbol}
                      size={36}
                      subtitle={
                        <span className="inline-flex items-center gap-2 font-mono text-[12px]">
                          <span className="text-sic-muted">{item.priceUsd || '—'}</span>
                          <span
                            className={cn(
                              (item.change24h ?? 0) >= 0 ? 'text-sic-success' : 'text-sic-danger',
                            )}
                          >
                            {item.changeLabel}
                          </span>
                        </span>
                      }
                    />
                  </Link>
                </TokenChartAnchor>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-sic-muted">Market data unavailable</p>
        )}
      </div>
    </section>
  );
}
