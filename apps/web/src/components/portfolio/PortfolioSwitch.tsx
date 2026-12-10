'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeftRight, Repeat } from 'lucide-react';

import { AutoTradingIcon } from '@/components/icons/product-icons';

import { cn } from '@sic-ai/ui';

import { TradeWorkspace } from '@/components/trade/TradeWorkspace';

type PortfolioMode = 'trade' | 'swap' | 'auto';

function readMode(value: string | null): PortfolioMode {
  if (value === 'swap' || value === 'auto') return value;
  return 'trade';
}

function AutoTradeSoon() {
  return (
    <div className="flex h-full min-h-[50vh] flex-col items-center justify-center px-6 text-center">
      <p className="border border-sic-primary/40 bg-sic-primary-muted px-2 py-1 font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">
        Coming soon
      </p>
      <h1 className="mt-4 font-display text-2xl tracking-wide text-sic-foreground">Auto Trade</h1>
      <p className="mt-2 max-w-md text-sm text-sic-muted">
        Rules that place trades for you are not available yet. Trade and Swap stay manual until this ships.
      </p>
    </div>
  );
}

export function PortfolioSwitch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = readMode(searchParams.get('mode'));

  useEffect(() => {
    if (searchParams.get('mode') !== 'conviction') return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('mode');
    const qs = params.toString();
    router.replace(qs ? `/app/portfolio?${qs}` : '/app/portfolio', { scroll: false });
  }, [router, searchParams]);

  function selectMode(next: PortfolioMode) {
    if (next === mode) return;
    const params = new URLSearchParams();
    if (next !== 'trade') params.set('mode', next);
    const chain = searchParams.get('chain');
    if (chain && (next === 'trade' || next === 'swap')) params.set('chain', chain);
    const qs = params.toString();
    void router.replace(qs ? `/app/portfolio?${qs}` : '/app/portfolio', { scroll: false });
  }

  const tabClass = (active: boolean) =>
    cn(
      'flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight md:gap-1 md:px-2 md:py-2.5 md:text-[10px] lg:text-xs',
      active
        ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
        : 'text-sic-muted hover:text-sic-foreground',
    );

  const fills = mode === 'trade' || mode === 'swap';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        data-tour="portfolio-tabs"
        role="tablist"
        aria-label="Specko Portfolio"
        className="grid shrink-0 grid-cols-3 divide-x divide-sic-border border-b border-sic-border bg-sic-background lg:hidden"
      >
        <button type="button" role="tab" aria-selected={mode === 'trade'} onClick={() => selectMode('trade')} className={tabClass(mode === 'trade')}>
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" strokeWidth={1.7} />
          Trade
        </button>
        <button type="button" role="tab" aria-selected={mode === 'swap'} onClick={() => selectMode('swap')} className={tabClass(mode === 'swap')}>
          <Repeat className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" strokeWidth={1.7} />
          Swap
        </button>
        <button type="button" role="tab" aria-selected={mode === 'auto'} onClick={() => selectMode('auto')} className={tabClass(mode === 'auto')}>
          <AutoTradingIcon className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" />
          Auto Trade
        </button>
      </div>
      <div className={cn('min-h-0 flex-1', fills ? 'flex flex-col' : 'overflow-y-auto')}>
        {mode === 'swap' ? (
          <TradeWorkspace desk="swap" />
        ) : mode === 'auto' ? (
          <AutoTradeSoon />
        ) : (
          <TradeWorkspace desk="ai" />
        )}
      </div>
    </div>
  );
}
