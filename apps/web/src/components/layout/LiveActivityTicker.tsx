'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { cn } from '@sic-ai/ui';

import { fetchMarketMovers } from '@/lib/classify-target';
import type { MarketPulse, PulseItem } from '@/lib/market-pulse';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

type ActivityLine = {
  id: string;
  text: string;
  href: string;
};

function shortAddr(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function formatChange(change: number) {
  const abs = Math.abs(change);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return `${change > 0 ? '+' : ''}${change.toFixed(digits)}%`;
}

function linesFromPulse(pulse: MarketPulse): ActivityLine[] {
  const fromHot = pulse.hotTokens.slice(0, 8).map((item) => {
    const name = item.name || item.label;
    const change =
      typeof item.change24h === 'number' ? ` ${formatChange(item.change24h)} 24h` : '';
    const chain = item.chainId ? ` on ${item.chainId}` : '';
    return {
      id: `hot-${item.id}`,
      text: `${name} trending${chain}${change}`,
      href: item.href.startsWith('/app?q=')
        ? `/app/investigations?q=${encodeURIComponent(item.tokenAddress || item.label)}`
        : item.href,
    };
  });

  const fromFlow = pulse.smartMoney
    .filter((item) => item.tag === 'LIVE' || item.kind === 'wallet')
    .slice(0, 6)
    .map((item: PulseItem) => {
      const addr = shortAddr(item.label);
      const meta = item.meta ? ` · ${item.meta}` : '';
      return {
        id: `flow-${item.id}`,
        text: `Active signer ${addr}${meta}`,
        href: item.href.startsWith('/app?q=')
          ? `/app/investigations?q=${encodeURIComponent(item.label)}`
          : item.href,
      };
    });

  const fromSmart = pulse.smartMoney
    .filter((item) => item.kind === 'token')
    .slice(0, 6)
    .map((item) => {
      const meta = item.meta ? ` · ${item.meta}` : '';
      return {
        id: `sm-${item.id}`,
        text: `Smart money interest in ${item.label}${meta}`,
        href: item.href.startsWith('/app?q=')
          ? `/app/investigations?q=${encodeURIComponent(item.tokenAddress || item.label)}`
          : item.href,
      };
    });

  return [...fromFlow, ...fromHot, ...fromSmart];
}

async function loadPulse(): Promise<MarketPulse | null> {
  const res = await fetch('/api/market-pulse');
  if (!res.ok) return null;
  const json = (await res.json()) as { success: boolean; data: MarketPulse };
  return json.success ? json.data : null;
}

function buildActivityLines(
  movers: Awaited<ReturnType<typeof fetchMarketMovers>> | null,
  pulseRes: MarketPulse | null,
): ActivityLine[] {
  const lines: ActivityLine[] = [];

  if (movers?.items?.length) {
    for (const item of movers.items.slice(0, 6)) {
      const change =
        typeof item.change24h === 'number' ? ` ${formatChange(item.change24h)}` : '';
      lines.push({
        id: `mover-${item.address}`,
        text: `${item.symbol || item.name} moved${change} on ${movers.chainName}`,
        href: `/app/investigations?q=${encodeURIComponent(item.address)}`,
      });
    }
  }

  if (pulseRes) lines.push(...linesFromPulse(pulseRes));

  const unique = lines.filter((line, index, arr) => arr.findIndex((x) => x.text === line.text) === index);
  return unique.slice(0, 24);
}

export function LiveActivityTicker({ embedded = false }: { embedded?: boolean }) {
  const moversQuery = useQuery({
    queryKey: queryKeys.marketMovers('gainers', 'solana'),
    queryFn: () => fetchMarketMovers('gainers', 'solana'),
    staleTime: queryStaleTime.marketMovers,
  });

  const pulseQuery = useQuery({
    queryKey: ['market-pulse'] as const,
    queryFn: loadPulse,
    staleTime: queryStaleTime.marketMovers,
  });

  const lines = useMemo(
    () =>
      buildActivityLines(
        moversQuery.data ?? null,
        pulseQuery.data ?? null,
      ),
    [moversQuery.data, pulseQuery.data],
  );
  const loading = moversQuery.isLoading || pulseQuery.isLoading;

  const track = useMemo(() => {
    if (!lines.length) return [] as ActivityLine[];
    return [...lines, ...lines];
  }, [lines]);

  return (
    <div
      className={cn(
        'overflow-hidden',
        embedded ? 'min-w-0 flex-1' : 'border-b border-sic-border bg-sic-surface/40',
      )}
    >
      <div className={cn('flex min-w-0 items-center gap-3', embedded ? 'h-10' : 'px-4 py-2 sm:px-6')}>
        <div className="flex shrink-0 items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sic-success/50 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-sic-success" />
          </span>
          <p className="hidden font-mono text-[10px] font-bold tracking-[0.18em] uppercase sm:block">
            <span className="animate-sic-live-shine bg-[linear-gradient(90deg,var(--sic-success)_0%,#fff_45%,var(--sic-success)_55%,var(--sic-success)_100%)] bg-[length:200%_100%] bg-clip-text text-transparent">
              Live on-chain activity
            </span>
          </p>
          <p className="font-mono text-[10px] font-bold tracking-[0.18em] uppercase sm:hidden">
            <span className="animate-sic-live-shine bg-[linear-gradient(90deg,var(--sic-success)_0%,#fff_45%,var(--sic-success)_55%,var(--sic-success)_100%)] bg-[length:200%_100%] bg-clip-text text-transparent">
              Live
            </span>
          </p>
        </div>

        <div className="sic-marquee relative min-w-0 flex-1 overflow-hidden">
          {loading && !lines.length ? (
            <p className="font-mono text-[11px] text-sic-muted">Syncing market signals…</p>
          ) : lines.length ? (
            <div
              className="sic-marquee-track sic-marquee-left flex w-max items-center gap-6"
              style={{ ['--marquee-duration' as string]: '55s' }}
            >
              {track.map((line, index) => (
                <Link
                  key={`${line.id}-${index}`}
                  href={line.href}
                  className="shrink-0 font-mono text-[11px] tracking-wide text-sic-muted transition-colors hover:text-sic-primary"
                >
                  {line.text}
                  <span className="mx-3 text-sic-border-strong">·</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="font-mono text-[11px] text-sic-muted">No live signals right now</p>
          )}
        </div>

        <Link
          href="/app/smart-money"
          className={cn(
            'hidden shrink-0 font-mono text-[10px] tracking-wide text-sic-primary transition-colors sm:inline',
            'hover:text-sic-foreground',
          )}
        >
          View live feed →
        </Link>
      </div>
    </div>
  );
}
