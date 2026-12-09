'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search, Star, TrendingUp } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { GraphMapsIcon } from '@/components/icons/product-icons';
import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { useToast } from '@/components/ui/toast';
import { useFeatureFlag } from '@/lib/use-feature-flags';
import { useBubbleMapWorkspaceOptional } from '@/lib/bubblemap-workspace';
import { isBubblemapsSupported } from '@/lib/bubblemaps-embeds';
import { useChartWorkspaceOptional } from '@/lib/chart-workspace';
import { createInvestigation } from '@/lib/investigations';
import { checkWatchlisted, toggleWatchlistItem } from '@/lib/watchlists-api';

export function EntityHubActions({
  kind,
  chain,
  address,
  title,
}: {
  kind: 'token' | 'wallet';
  chain: string;
  address: string;
  title: string;
}) {
  const router = useRouter();
  const charts = useChartWorkspaceOptional();
  const maps = useBubbleMapWorkspaceOptional();
  const { push: pushToast } = useToast();
  const { enabled: tradeEnabled } = useFeatureFlag('trade_execution');
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mapSupported = kind === 'token' && isBubblemapsSupported(chain);

  const askHref = `/app/ask?q=${encodeURIComponent(
    kind === 'token'
      ? `Analyze token ${title} (${address}) on ${chain}: holders, flows, and risks`
      : `Profile wallet ${address} on ${chain}: balances, counterparties, and PnL`,
  )}`;

  const tradeHref =
    kind === 'token'
      ? `/app/trade?chain=${encodeURIComponent(chain)}&token=${encodeURIComponent(address)}&side=buy`
      : `/app/trade?chain=${encodeURIComponent(chain)}&wallet=${encodeURIComponent(address)}&action=copy`;

  const graphHref = `/app/graph?kind=${encodeURIComponent(kind)}&chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}`;

  useEffect(() => {
    let cancelled = false;
    void checkWatchlisted({ kind, address, title })
      .then((value) => {
        if (!cancelled) setWatching(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [kind, address, title]);

  async function onWatch() {
    setBusy(true);
    setError(null);
    try {
      const result = await toggleWatchlistItem({
        kind,
        title,
        subtitle: chain,
        address,
        chainId: chain,
      });
      setWatching(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Watchlist failed');
    } finally {
      setBusy(false);
    }
  }

  async function onInvestigate() {
    setBusy(true);
    setError(null);
    try {
      const inv = await createInvestigation({
        query: title,
        title: `${kind === 'token' ? 'Token' : 'Wallet'}: ${title}`,
        target: address,
        selectedAddress: address,
        selectedChain: chain,
        type: kind === 'token' ? 'TOKEN' : 'WALLET',
      });
      router.push(`/app/investigations?id=${encodeURIComponent(inv.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open investigation');
      setBusy(false);
    }
  }

  function onOpenMap() {
    if (!maps) return;
    if (!isBubblemapsSupported(chain)) {
      pushToast({
        tone: 'warning',
        title: 'Map unavailable',
        description: `Bubblemaps does not support ${chain} yet.`,
      });
      return;
    }
    maps.openBubbleMap({ chain, address, symbol: title });
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        {kind === 'token' && charts ? (
          <button
            type="button"
            onClick={() => charts.openChart({ chain, address, symbol: title })}
            className={cn(
              'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
              'font-mono text-[11px] tracking-wide text-sic-foreground uppercase hover:border-sic-primary/40',
            )}
          >
            Chart
          </button>
        ) : null}
        {kind === 'token' && maps && mapSupported ? (
          <button
            type="button"
            onClick={onOpenMap}
            className={cn(
              'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
              'font-mono text-[11px] tracking-wide text-sic-foreground uppercase hover:border-sic-primary/40',
            )}
          >
            Map
          </button>
        ) : null}
        <Link
          href={graphHref}
          className={cn(
            'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
            'font-mono text-[11px] tracking-wide text-sic-foreground uppercase hover:border-sic-primary/40',
          )}
        >
          <GraphMapsIcon className="size-3.5" />
          Graph maps
        </Link>
        <Link
          href={askHref}
          className={cn(
            'inline-flex items-center gap-1.5 border border-sic-primary/40 bg-sic-primary/10 px-3 py-1.5',
            'font-mono text-[11px] tracking-wide text-sic-primary uppercase hover:bg-sic-primary/20',
          )}
        >
          <SparklesIcon className="size-3.5" />
          Ask Specko AI
        </Link>
        {tradeEnabled ? (
          <Link
            href={tradeHref}
            className={cn(
              'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
              'font-mono text-[11px] tracking-wide text-sic-foreground uppercase hover:border-sic-primary/40',
            )}
          >
            <TrendingUp className="size-3.5" />
            Trade
          </Link>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onInvestigate()}
          className={cn(
            'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
            'font-mono text-[11px] tracking-wide text-sic-foreground uppercase hover:border-sic-primary/40',
            'disabled:opacity-50',
          )}
        >
          <Search className="size-3.5" />
          Investigate
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onWatch()}
          className={cn(
            'inline-flex items-center gap-1.5 border px-3 py-1.5 font-mono text-[11px] tracking-wide uppercase',
            watching
              ? 'border-sic-primary/50 text-sic-primary'
              : 'border-sic-border text-sic-muted hover:text-sic-foreground',
            'disabled:opacity-50',
          )}
        >
          <Star className={cn('size-3.5', watching && 'fill-current')} />
          {watching ? 'Watching' : 'Watch'}
        </button>
        {kind === 'wallet' ? (
          <button
            type="button"
            disabled
            title="Copy trading coming soon"
            className={cn(
              'inline-flex items-center gap-1.5 border border-sic-border bg-sic-surface px-3 py-1.5',
              'font-mono text-[11px] tracking-wide text-sic-muted uppercase opacity-80',
            )}
          >
            <TrendingUp className="size-3.5" />
            Copy trading
            <span className="border border-sic-primary/40 bg-sic-primary-muted px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
              Coming soon
            </span>
          </button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
    </div>
  );
}
