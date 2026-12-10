'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Globe, Loader2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import {
  defaultDateRange,
  EntityDateRangeBar,
  type DateRangeValue,
} from '@/components/entities/EntityDateRangeBar';
import { EntityHubActions } from '@/components/entities/EntityHubActions';
import { TelegramIcon } from '@/components/icons/TelegramIcon';
import { XIcon } from '@/components/icons/XIcon';
import { AppShell } from '@/components/layout/AppShell';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { PageLoader } from '@/components/ui/PageLoader';
import { toSpeckoPath } from '@/lib/product-links';
import { publicDataNote } from '@/lib/public-copy';
import {
  fetchTokenProfile,
  fetchTokenWhoBoughtSold,
  formatUsd,
  pushRecentEntity,
  shortAddress,
  type NansenSection,
  type TokenProfile,
} from '@/lib/entities';

function Section({
  title,
  ok,
  error,
  dateFilter,
  children,
}: {
  title: string;
  ok?: boolean;
  error?: string | null;
  dateFilter?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border border-sic-border bg-sic-surface/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">{title}</h2>
        {ok === false ? (
          <span className="font-mono text-[10px] text-red-400">Unavailable</span>
        ) : null}
      </div>
      {dateFilter}
      {error ? <p className="mb-2 text-xs text-sic-muted">{publicDataNote(error)}</p> : null}
      {children}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-sic-border/60 bg-sic-background/40 px-3 py-2">
      <p className="font-mono text-[9px] tracking-wide text-sic-muted uppercase">{label}</p>
      <p className="mt-1 font-mono text-sm text-sic-foreground tabular-nums">{value}</p>
    </div>
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function extractArray(data: unknown): Array<Record<string, unknown>> {
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.data)) return obj.data as Array<Record<string, unknown>>;
  if (Array.isArray(obj.holders)) return obj.holders as Array<Record<string, unknown>>;
  if (Array.isArray(obj.traders)) return obj.traders as Array<Record<string, unknown>>;
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  return [];
}

function flowTone(value: number | null) {
  if (value == null) return 'text-sic-muted';
  if (value > 0) return 'text-emerald-400';
  if (value < 0) return 'text-red-400';
  return 'text-sic-muted';
}

function TokenInfoView({ data }: { data: unknown }) {
  const root = asRecord(data);
  const payload = asRecord(root?.data) ?? root;
  if (!payload) return <p className="text-sm text-sic-muted">No token info</p>;

  const details = asRecord(payload.token_details) ?? {};
  const spot = asRecord(payload.spot_metrics) ?? {};
  const name = str(payload.name) ?? '—';
  const symbol = str(payload.symbol) ?? '—';
  const logo = str(payload.logo);
  const website = str(details.website);
  const x = str(details.x);
  const telegram = str(details.telegram);
  const deployed = str(details.token_deployment_date);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            alt={symbol}
            className="size-12 border border-sic-border object-cover"
          />
        ) : (
          <div className="flex size-12 items-center justify-center border border-sic-border font-mono text-xs text-sic-muted">
            {symbol.slice(0, 3)}
          </div>
        )}
        <div className="min-w-0">
          <p className="font-display text-lg tracking-wide text-sic-foreground">{name}</p>
          <p className="font-mono text-xs text-sic-muted">{symbol}</p>
          {deployed ? (
            <p className="mt-1 font-mono text-[10px] text-sic-muted">Deployed {deployed}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {website ? (
              <a
                href={toSpeckoPath(website) ?? website}
                {...(toSpeckoPath(website) ? {} : { target: '_blank', rel: 'noreferrer' })}
                className="inline-flex items-center gap-1.5 font-mono text-[10px] text-sic-primary uppercase hover:underline"
              >
                <Globe className="size-3.5 shrink-0" aria-hidden />
                Website
              </a>
            ) : null}
            {x ? (
              <a
                href={x.startsWith('http') ? x : `https://x.com/${x.replace(/^@/, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[10px] text-sic-primary uppercase hover:underline"
              >
                <XIcon className="size-3.5 shrink-0" />
                X
              </a>
            ) : null}
            {telegram ? (
              <a
                href={telegram.startsWith('http') ? telegram : `https://t.me/${telegram}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[10px] text-sic-primary uppercase hover:underline"
              >
                <TelegramIcon className="size-3.5 shrink-0" />
                Telegram
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Metric label="Market cap" value={formatUsd(num(details.market_cap_usd))} />
        <Metric label="FDV" value={formatUsd(num(details.fdv_usd))} />
        <Metric label="Liquidity" value={formatUsd(num(spot.liquidity_usd))} />
        <Metric label="Volume" value={formatUsd(num(spot.volume_total_usd))} />
        <Metric label="Buy volume" value={formatUsd(num(spot.buy_volume_usd))} />
        <Metric label="Sell volume" value={formatUsd(num(spot.sell_volume_usd))} />
        <Metric
          label="Holders"
          value={num(spot.total_holders)?.toLocaleString() ?? '—'}
        />
        <Metric label="Buyers" value={num(spot.unique_buyers)?.toLocaleString() ?? '—'} />
        <Metric label="Sellers" value={num(spot.unique_sellers)?.toLocaleString() ?? '—'} />
        <Metric label="Buys" value={num(spot.total_buys)?.toLocaleString() ?? '—'} />
        <Metric label="Sells" value={num(spot.total_sells)?.toLocaleString() ?? '—'} />
        <Metric
          label="Circ. supply"
          value={num(details.circulating_supply)?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? '—'}
        />
      </div>
    </div>
  );
}

function FlowIntelligenceView({ data }: { data: unknown }) {
  const rows = extractArray(data);
  const row = rows[0] ?? asRecord(asRecord(data)?.data) ?? asRecord(data);
  if (!row) return <p className="text-sm text-sic-muted">No flow data</p>;

  const cohorts = [
    { key: 'smart_trader', label: 'Smart traders' },
    { key: 'whale', label: 'Whales' },
    { key: 'exchange', label: 'Exchanges' },
    { key: 'public_figure', label: 'Public figures' },
    { key: 'top_pnl', label: 'Top PnL' },
    { key: 'fresh_wallets', label: 'Fresh wallets' },
  ] as const;

  const warnings = (() => {
    const root = asRecord(data);
    return Array.isArray(root?.warnings) ? (root.warnings as unknown[]).map(String) : [];
  })();

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-[10px] text-sic-muted uppercase">
            <tr>
              <th className="py-1 pr-3">Cohort</th>
              <th className="py-1 pr-3 text-right">Net flow</th>
              <th className="py-1 pr-3 text-right">Avg flow</th>
              <th className="py-1 text-right">Wallets</th>
            </tr>
          </thead>
          <tbody>
            {cohorts.map((cohort) => {
              const net = num(row[`${cohort.key}_net_flow_usd`]);
              const avg = num(row[`${cohort.key}_avg_flow_usd`]);
              const count = num(row[`${cohort.key}_wallet_count`]);
              return (
                <tr key={cohort.key} className="border-t border-sic-border/50">
                  <td className="py-2 pr-3 text-sic-foreground">{cohort.label}</td>
                  <td className={cn('py-2 pr-3 text-right font-mono text-xs', flowTone(net))}>
                    {formatUsd(net)}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-xs text-sic-muted">
                    {formatUsd(avg)}
                  </td>
                  <td className="py-2 text-right font-mono text-xs text-sic-muted">
                    {count == null ? '—' : count.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {warnings.length ? (
        <ul className="space-y-1">
          {warnings.map((warning) => (
            <li key={warning} className="font-mono text-[10px] text-sic-muted">
              {warning}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type ConcentrationSlice = {
  sampleSize?: number;
  totalHolders?: number | null;
  circulatingSupply?: number | null;
  meanHoldingTokens?: number | null;
  meanHoldingUsd?: number | null;
  meanHoldingPctOfSupply?: number | null;
  topN?: Array<{ n: number; ownershipPctSum: number; holdersCounted: number }>;
  populationPercentiles?: Array<{
    holderPercentile: number;
    ownershipPctSum: number;
    covered: boolean;
  }>;
  note?: string;
};

function formatPct(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

function HolderConcentrationStrip({
  concentration,
  totalHolders,
}: {
  concentration: ConcentrationSlice | null;
  totalHolders: number | null;
}) {
  if (!concentration) return null;
  const top10 = concentration.topN?.find((t) => t.n === 10);
  const top16 = concentration.populationPercentiles?.find((p) => p.holderPercentile === 16);
  const holdersLabel =
    totalHolders != null
      ? totalHolders.toLocaleString()
      : concentration.totalHolders != null
        ? concentration.totalHolders.toLocaleString()
        : '—';

  return (
    <div className="mb-3 space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Total holders" value={holdersLabel} />
        <Metric
          label="Mean holding"
          value={
            concentration.meanHoldingTokens != null
              ? concentration.meanHoldingTokens.toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })
              : '—'
          }
        />
        <Metric label="Mean / supply" value={formatPct(concentration.meanHoldingPctOfSupply, 4)} />
        <Metric
          label="Top 10 share"
          value={top10 ? formatPct(top10.ownershipPctSum) : '—'}
        />
      </div>
      {top16 ? (
        <p className="font-mono text-[10px] text-sic-muted">
          Top 16% of holders:{' '}
          <span className="text-sic-foreground">{formatPct(top16.ownershipPctSum)}</span>
          {top16.covered ? '' : ' (sample / partial — not full population)'}
        </p>
      ) : null}
    </div>
  );
}

function HolderTable({ data, chain }: { data: unknown; chain: string }) {
  const root = asRecord(data);
  const concentration = (asRecord(root?.concentration) as ConcentrationSlice | null) ?? null;
  const totalHolders = num(root?.totalHolders);
  const rows = extractArray(data);
  if (!rows.length) return <p className="text-sm text-sic-muted">No holders</p>;
  return (
    <div>
      <HolderConcentrationStrip concentration={concentration} totalHolders={totalHolders} />
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-[10px] text-sic-muted uppercase">
            <tr>
              <th className="py-1 pr-3">Address</th>
              <th className="py-1 pr-3">Label</th>
              <th className="py-1 pr-3 text-right">Ownership</th>
              <th className="py-1 pr-3 text-right">Amount</th>
              <th className="py-1 text-right">USD</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((row, i) => {
              const address = String(row.address ?? row.Address ?? '');
              const label = str(row.address_label ?? row.label) ?? '—';
              const amount = num(row.token_amount ?? row.balance);
              const usd = num(row.value_usd ?? row.balance_usd ?? row.balanceUsd);
              const ownership = num(
                row.ownershipPct ?? row.ownership_percentage ?? row.ownership_pct ?? row.share,
              );
              const ownershipPct =
                ownership != null && ownership <= 1 && ownership > 0 ? ownership * 100 : ownership;
              return (
                <tr key={`${address}-${i}`} className="border-t border-sic-border/50">
                  <td className="py-1.5 pr-3">
                    {address ? (
                      <Link
                        href={`/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`}
                        className="font-mono text-xs text-sic-primary hover:underline"
                      >
                        {shortAddress(address, 5)}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-1.5 pr-3 text-xs text-sic-muted">{label}</td>
                  <td className="py-1.5 pr-3 text-right font-mono text-xs text-sic-muted">
                    {formatPct(ownershipPct)}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-mono text-xs text-sic-muted">
                    {amount == null
                      ? '—'
                      : amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-1.5 text-right font-mono text-xs">{formatUsd(usd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WhoBoughtTable({
  data,
  chain,
  side,
}: {
  data: unknown;
  chain: string;
  side: 'BUY' | 'SELL';
}) {
  const rows = extractArray(data);
  if (!rows.length) return <p className="text-sm text-sic-muted">No traders in this window</p>;

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="font-mono text-[10px] text-sic-muted uppercase">
          <tr>
            <th className="py-1 pr-3">Address</th>
            <th className="py-1 pr-3">Label</th>
            <th className="py-1 pr-3 text-right">Bought</th>
            <th className="py-1 pr-3 text-right">Sold</th>
            <th className="py-1 text-right">{side === 'BUY' ? 'Net USD' : 'Trade USD'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 25).map((row, i) => {
            const address = String(row.address ?? '');
            const label = str(row.address_label) ?? '—';
            const bought = num(row.bought_volume_usd);
            const sold = num(row.sold_volume_usd);
            const trade = num(row.trade_volume_usd);
            return (
              <tr key={`${address}-${i}`} className="border-t border-sic-border/50">
                <td className="py-1.5 pr-3">
                  {address ? (
                    <Link
                      href={`/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`}
                      className="font-mono text-xs text-sic-primary hover:underline"
                    >
                      {shortAddress(address, 5)}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="max-w-[10rem] truncate py-1.5 pr-3 text-xs text-sic-muted" title={label}>
                  {label}
                </td>
                <td className="py-1.5 pr-3 text-right font-mono text-xs text-emerald-400/90">
                  {formatUsd(bought)}
                </td>
                <td className="py-1.5 pr-3 text-right font-mono text-xs text-red-400/90">
                  {formatUsd(sold)}
                </td>
                <td className={cn('py-1.5 text-right font-mono text-xs', flowTone(trade))}>
                  {formatUsd(trade)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function WhoBoughtSection({
  chain,
  address,
  initial,
  initialRange,
}: {
  chain: string;
  address: string;
  initial: NansenSection;
  initialRange: DateRangeValue;
}) {
  const [range, setRange] = useState(initialRange);
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setData(initial);
    setRange(initialRange);
  }, [initial, initialRange]);

  const onApply = useCallback(
    async (next: DateRangeValue, nextSide: 'BUY' | 'SELL' = side) => {
      setRange(next);
      setBusy(true);
      try {
        const result = await fetchTokenWhoBoughtSold(chain, address, next, nextSide);
        setData({
          ok: result.ok,
          status: result.status,
          error: result.error,
          data: result.data,
        });
      } catch (err) {
        setData({
          ok: false,
          status: 0,
          error: err instanceof Error ? err.message : 'Failed to load',
          data: null,
        });
      } finally {
        setBusy(false);
      }
    },
    [chain, address, side],
  );

  return (
    <Section
      title={`Who ${side === 'BUY' ? 'bought' : 'sold'}`}
      ok={data.ok}
      error={data.error}
      dateFilter={
        <div className="space-y-2">
          <div className="flex gap-1.5">
            {(['BUY', 'SELL'] as const).map((option) => (
              <button
                key={option}
                type="button"
                disabled={busy}
                onClick={() => {
                  setSide(option);
                  void onApply(range, option);
                }}
                className={cn(
                  'border px-2 py-1 font-mono text-[10px] uppercase',
                  side === option
                    ? 'border-sic-primary/50 text-sic-primary'
                    : 'border-sic-border text-sic-muted',
                )}
              >
                {option}
              </button>
            ))}
          </div>
          <EntityDateRangeBar
            key={`who-${initialRange.from}-${initialRange.to}`}
            value={range}
            onApply={(next) => void onApply(next)}
            busy={busy}
            presets={[
              { label: '1d', days: 1 },
              { label: '7d', days: 7 },
              { label: '30d', days: 30 },
            ]}
          />
        </div>
      }
    >
      {busy ? (
        <div className="flex justify-center py-6 text-sic-muted">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (
        <WhoBoughtTable data={data.data} chain={chain} side={side} />
      )}
    </Section>
  );
}

export default function TokenProfilePage() {
  const params = useParams<{ chain: string; address: string }>();
  const chain = decodeURIComponent(params.chain || 'ethereum').toLowerCase();
  const address = decodeURIComponent(params.address || '');
  const [profile, setProfile] = useState<TokenProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    setLoading(true);
    void fetchTokenProfile(chain, address)
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        pushRecentEntity({
          kind: 'token',
          chain,
          address,
          label: data.symbol || shortAddress(address),
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load token');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chain, address]);

  const title = profile?.symbol || shortAddress(address);
  const defaultRange = profile?.dateRange ?? defaultDateRange(1);

  return (
    <AppShell title={title} subtitle={`${chain} · token`}>
      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <PageLoader fullScreen={false} label="Loading token" />
        </div>
      ) : error ? (
        <p className="border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      ) : profile ? (
        <div className="space-y-5">
          <header className="flex flex-col gap-4 border border-sic-border bg-sic-surface/40 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
            <div className="min-w-0">
              <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
                Token hub
              </p>
              <h1 className="mt-1 font-display text-2xl tracking-wide text-sic-foreground">{title}</h1>
              <div className="mt-1 flex items-start gap-1.5">
                <p className="min-w-0 flex-1 break-all font-mono text-xs text-sic-muted">
                  {chain} · {address}
                </p>
                <CopyAddressButton address={address} size="md" />
              </div>
            </div>
            <EntityHubActions kind="token" chain={chain} address={address} title={title} />
          </header>

          <div className="grid gap-4 lg:grid-cols-2">
            {profile.coingecko?.ok ? (
              <Section title="CoinGecko onchain" ok>
                <CoingeckoTokenPanel data={profile.coingecko} />
              </Section>
            ) : null}
            <Section title="Token info" ok={profile.info.ok} error={profile.info.error}>
              <TokenInfoView data={profile.info.data} />
            </Section>
            <Section title="Flow intelligence (1d)" ok={profile.flows.ok} error={profile.flows.error}>
              <FlowIntelligenceView data={profile.flows.data} />
            </Section>
            <Section title="Top holders" ok={profile.holders.ok} error={profile.holders.error}>
              <HolderTable data={profile.holders.data} chain={chain} />
            </Section>
            <Section
              title="Top traders"
              ok={profile.traders?.ok ?? false}
              error={profile.traders?.error}
            >
              <HolderTable data={profile.traders?.data} chain={chain} />
            </Section>
            <WhoBoughtSection
              chain={chain}
              address={address}
              initial={profile.whoBought}
              initialRange={defaultRange}
            />
            <Section title="Security">
              {profile.security ? (
                <SecuritySummary data={profile.security} />
              ) : (
                <p className="text-sm text-sic-muted">No EVM security scan for this chain.</p>
              )}
            </Section>
          </div>

          <p className="font-mono text-[10px] text-sic-muted">
            Who-bought default {defaultRange.from} → {defaultRange.to} · Fetched{' '}
            {new Date(profile.fetchedAt).toLocaleString()}
          </p>
        </div>
      ) : null}
    </AppShell>
  );
}

function CoingeckoTokenPanel({
  data,
}: {
  data: NonNullable<TokenProfile['coingecko']>;
}) {
  const info = data.info;
  const price = data.price;
  const change = price?.change24hPct;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Metric label="Name" value={info?.name ?? '—'} />
        <Metric label="Symbol" value={info?.symbol ?? '—'} />
        <Metric
          label="Price"
          value={
            price?.usd != null
              ? `$${price.usd.toLocaleString(undefined, { maximumFractionDigits: 8 })}`
              : '—'
          }
        />
        <Metric
          label="24h"
          value={
            change == null || !Number.isFinite(change)
              ? '—'
              : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`
          }
        />
        <Metric
          label="Holders"
          value={info?.holderCount != null ? info.holderCount.toLocaleString() : '—'}
        />
        <Metric
          label="GT score"
          value={info?.gtScore != null ? info.gtScore.toFixed(1) : '—'}
        />
      </div>
      <p className="font-mono text-[10px] text-sic-muted">
        Mint auth {info?.mintAuthority ? shortAddress(info.mintAuthority) : 'revoked / none'} · Freeze{' '}
        {info?.freezeAuthority ? shortAddress(info.freezeAuthority) : 'revoked / none'} · Data ©
        CoinGecko
      </p>
    </div>
  );
}

function SecuritySummary({ data }: { data: unknown }) {
  const root = asRecord(data);
  const normalized = asRecord(root?.normalized) ?? root;
  if (!normalized) return <p className="text-sm text-sic-muted">No security data</p>;

  // Prefer a short flag grid over raw JSON for GoPlus payloads.
  const flags = Object.entries(normalized)
    .filter(([, value]) => value === '0' || value === '1' || value === 0 || value === 1 || typeof value === 'boolean')
    .slice(0, 18);

  if (!flags.length) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(normalized)
          .slice(0, 8)
          .map(([key, value]) => (
            <Metric key={key} label={key} value={String(value)} />
          ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {flags.map(([key, value]) => {
        const risky = value === '1' || value === 1 || value === true;
        return (
          <div
            key={key}
            className={cn(
              'border px-3 py-2',
              risky ? 'border-red-500/40 bg-red-500/10' : 'border-sic-border/60',
            )}
          >
            <p className="font-mono text-[9px] tracking-wide text-sic-muted uppercase">{key}</p>
            <p className={cn('mt-1 font-mono text-xs', risky ? 'text-red-300' : 'text-emerald-400')}>
              {risky ? 'Flagged' : 'Clear'}
            </p>
          </div>
        );
      })}
    </div>
  );
}
