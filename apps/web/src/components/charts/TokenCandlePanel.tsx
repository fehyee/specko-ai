'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { CandleChart } from '@/components/charts/CandleChart';
import { publicDataNote } from '@/lib/public-copy';
import {
  CHART_TIMEFRAMES,
  chartTimeframe,
  dateRangeForDays,
  fetchTokenOhlcv,
  type ChartTimeframeId,
} from '@/lib/token-ohlcv';

type Props = {
  chain: string;
  address: string;
  className?: string;
};

/** Poll forming candle so the chart keeps moving. */
function livePollMs(timeframe: ChartTimeframeId): number {
  switch (timeframe) {
    case '1m':
      return 12_000;
    case '5m':
      return 20_000;
    case '15m':
      return 30_000;
    case '1h':
      return 45_000;
    case '4h':
      return 90_000;
    case '1d':
      return 180_000;
    default:
      return 45_000;
  }
}

export function TokenCandlePanel({ chain, address, className }: Props) {
  const [timeframe, setTimeframe] = useState<ChartTimeframeId>('1h');
  const frame = chartTimeframe(timeframe);

  const query = useQuery({
    queryKey: ['token-ohlcv', chain, address, timeframe, frame.days],
    queryFn: () => {
      const liveRange = dateRangeForDays(frame.days);
      return fetchTokenOhlcv(chain, address, { ...liveRange, timeframe: frame.id });
    },
    staleTime: livePollMs(timeframe) / 2,
    refetchInterval: livePollMs(timeframe),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
    retry: 1,
  });

  const candles = query.data?.candles ?? [];
  const apiError =
    query.data && !query.data.ok ? query.data.error || 'No candles for this token' : null;
  const loadError =
    query.error instanceof Error ? query.error.message : query.isError ? 'Chart failed' : null;
  const showBootLoader = query.isLoading && !candles.length;

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-2">
        {CHART_TIMEFRAMES.map((item) => {
          const on = timeframe === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTimeframe(item.id)}
              className={cn(
                'border px-2.5 py-1 font-mono text-[10px] tracking-wide uppercase',
                on
                  ? 'border-sic-primary/50 bg-sic-primary/10 text-sic-primary'
                  : 'border-sic-border text-sic-muted hover:text-sic-foreground',
              )}
            >
              {item.label}
            </button>
          );
        })}
        {query.isFetching && candles.length ? (
          <span className="ml-auto font-mono text-[9px] tracking-wide text-sic-muted uppercase">
            Live
          </span>
        ) : null}
      </div>

      <div className="relative min-h-0 flex-1">
        {showBootLoader ? (
          <div className="flex h-full items-center justify-center text-sic-muted">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : loadError || (apiError && !candles.length) ? (
          <div className="flex h-full items-center justify-center px-6 text-center font-mono text-xs text-sic-muted">
            {publicDataNote(loadError ?? apiError, 'No data')}
          </div>
        ) : !candles.length ? (
          <div className="flex h-full items-center justify-center px-6 text-center font-mono text-xs text-sic-muted">
            No candles for this token
          </div>
        ) : (
          <CandleChart
            key={`${chain}:${address}:${timeframe}`}
            candles={candles}
            className="h-full w-full"
          />
        )}
      </div>
    </div>
  );
}
