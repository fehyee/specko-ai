'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@sic-ai/ui';

import { TradeChainOptionLabel } from '@/components/trade/TradeChainIcon';
import { TradeTokenIcon } from '@/components/trade/TradeTokenIcon';
import { CallOutButton } from '@/components/conviction/ConvictionComposer';
import { SicSelect } from '@/components/ui/SicSelect';
import { queryKeys } from '@/lib/query-keys';
import { fetchTradePositions, type TradePositionsResponse } from '@/lib/trade';
import { chainBadgeLabel, formatTradeUsd } from '@/lib/trade-token-ui';

function chainLabel(chain: string) {
  return chainBadgeLabel(chain);
}

function pnlTone(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return 'text-sic-muted';
  return value > 0 ? 'text-emerald-400' : 'text-sic-danger';
}

function formatQty(qty: number) {
  if (!Number.isFinite(qty)) return '—';
  if (qty >= 1000) return qty.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (qty >= 1) return qty.toLocaleString(undefined, { maximumFractionDigits: 4 });
  return qty.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

function PositionsBody({ data }: { data: TradePositionsResponse }) {
  const { positions, cash, totals, chain } = data;
  const u = totals.unrealizedUsd;
  const pct = totals.unrealizedPct;

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-end justify-between gap-2 border border-sic-border px-2.5 py-2">
        <div>
          <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
            Unrealized
          </p>
          <p className={cn('mt-0.5 font-mono text-base font-semibold', pnlTone(u))}>
            {u == null ? '—' : formatTradeUsd(u) || '—'}
            {pct != null ? (
              <span className="ml-1.5 text-xs font-normal">
                ({pct > 0 ? '+' : ''}
                {pct.toFixed(2)}%)
              </span>
            ) : null}
          </p>
        </div>
        <p className="font-mono text-[10px] text-sic-muted">
          Value {formatTradeUsd(totals.positionsValueUsd) ?? '—'}
        </p>
      </div>

      {cash.length > 0 ? (
        <div className="border border-sic-border/70 px-2.5 py-2">
          <p className="font-mono text-[9px] tracking-[0.12em] text-sic-muted uppercase">Cash</p>
          <ul className="mt-1.5 space-y-1">
            {cash.map((c) => (
              <li key={c.mint} className="flex items-center gap-2 text-xs">
                <TradeTokenIcon
                  address={c.mint}
                  symbol={c.symbol}
                  chain={chain}
                  logo={c.logo}
                  size={20}
                />
                <span className="min-w-0 flex-1 truncate text-sic-foreground">{c.symbol}</span>
                <span className="shrink-0 text-right font-mono text-sic-muted">
                  <span className="block text-sic-foreground">{formatQty(c.qty)}</span>
                  {c.valueUsd != null ? (
                    <span className="block text-[10px]">{formatTradeUsd(c.valueUsd)}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {positions.length === 0 ? (
        <p className="text-xs text-sic-muted">Buy a token to open a position.</p>
      ) : (
        <ul className="max-h-80 space-y-1.5 overflow-y-auto">
          {positions.map((p) => (
            <li key={p.mint} className="border border-sic-border px-2.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <TradeTokenIcon
                  address={p.mint}
                  symbol={p.symbol}
                  chain={chain}
                  logo={p.logo}
                  size={26}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-sic-foreground">{p.symbol}</p>
                  <p className="font-mono text-[10px] text-sic-muted">
                    {formatQty(p.qty)} · mark {formatTradeUsd(p.markUsd) ?? '—'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn('font-mono text-sm font-semibold', pnlTone(p.unrealizedUsd))}>
                    {p.unrealizedUsd == null
                      ? (formatTradeUsd(p.valueUsd) ?? '—')
                      : (formatTradeUsd(p.unrealizedUsd) ?? '—')}
                  </p>
                  <p className="font-mono text-[10px] text-sic-muted">
                    {p.basis === 'avg_cost' && p.avgEntryUsd != null
                      ? `entry ${formatTradeUsd(p.avgEntryUsd)}`
                      : 'no cost basis'}
                    {p.unrealizedPct != null
                      ? ` · ${p.unrealizedPct > 0 ? '+' : ''}${p.unrealizedPct.toFixed(1)}%`
                      : ''}
                  </p>
                </div>
              </div>
              {p.basis === 'avg_cost' ? (
                <div className="mt-2 flex justify-end">
                  <CallOutButton
                    compact
                    draft={{
                      chain,
                      tokenMint: p.mint,
                      tokenSymbol: p.symbol,
                      tokenName: p.name,
                    }}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TradePositionsPanel({
  enabled,
  chains = ['robinhood'],
}: {
  enabled: boolean;
  chains?: string[];
}) {
  const options = (chains.length > 0 ? chains : ['robinhood']).map((c) => ({
    value: c,
    label: <TradeChainOptionLabel chain={c} label={chainLabel(c)} />,
  }));
  const [chain, setChain] = useState(
    () =>
      options.find((o) => o.value === 'robinhood')?.value ??
      options[0]?.value ??
      'robinhood',
  );
  const selected =
    options.some((o) => o.value === chain) ? chain : options[0]?.value ?? 'robinhood';

  const query = useQuery({
    queryKey: queryKeys.tradePositions(selected),
    queryFn: () => fetchTradePositions(selected),
    enabled,
    refetchInterval: enabled ? 5_000 : false,
    staleTime: 2_000,
  });

  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
          Positions
        </p>
        {query.isFetching ? (
          <span className="font-mono text-[9px] text-sic-muted">live</span>
        ) : query.data?.updatedAt ? (
          <span className="font-mono text-[9px] text-sic-muted">5s</span>
        ) : null}
      </div>
      {options.length > 1 ? (
        <SicSelect
          className="mt-2 w-full"
          buttonClassName="h-9 px-2.5 text-xs"
          aria-label="Positions chain"
          value={selected}
          onChange={setChain}
          options={options}
        />
      ) : null}
      {query.isLoading ? (
        <p className="mt-2 text-xs text-sic-muted">Loading positions…</p>
      ) : query.isError ? (
        <p className="mt-2 text-xs text-sic-danger">
          {query.error instanceof Error ? query.error.message : 'Failed to load positions'}
        </p>
      ) : query.data ? (
        <PositionsBody data={query.data} />
      ) : null}
    </section>
  );
}
