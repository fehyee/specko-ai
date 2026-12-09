'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import {
  defaultDateRange,
  EntityDateRangeBar,
  type DateRangeValue,
} from '@/components/entities/EntityDateRangeBar';
import { EntityHubActions } from '@/components/entities/EntityHubActions';
import { AppShell } from '@/components/layout/AppShell';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  EVM_CHAIN_PICKER,
  chainDisplayName,
  looksLikeEvmAddress,
} from '@/lib/evm-chain-gate';
import { publicDataNote } from '@/lib/public-copy';
import {
  fetchWalletProfile,
  fetchWalletSection,
  formatUsd,
  pushRecentEntity,
  shortAddress,
  type NansenSection,
  type WalletProfile,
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
    <section className="flex h-full min-h-0 flex-col border border-sic-border bg-sic-surface/30 p-4">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">{title}</h2>
        {ok === false ? (
          <span className="font-mono text-[10px] text-red-400">Unavailable</span>
        ) : null}
      </div>
      {dateFilter ? <div className="mb-3 shrink-0">{dateFilter}</div> : null}
      {error ? <p className="mb-2 shrink-0 text-xs text-sic-muted">{publicDataNote(error)}</p> : null}
      <div className="sic-scrollbar min-h-0 flex-1 overflow-y-auto pr-0.5">{children}</div>
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="border border-sic-border/60 bg-sic-background/40 px-3 py-2">
      <p className="font-mono text-[9px] tracking-wide text-sic-muted uppercase">{label}</p>
      <p className={cn('mt-1 font-mono text-sm tabular-nums text-sic-foreground', tone)}>{value}</p>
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
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  for (const key of [
    'data',
    'items',
    'results',
    'balances',
    'counterparties',
    'related_wallets',
    'relatedWallets',
    'trades',
    'dex_trades',
    'top_trades',
    'top5_tokens',
    'top_tokens',
  ]) {
    const value = obj[key];
    if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  }
  const nested = asRecord(obj.data);
  if (nested) return extractArray(nested);
  return [];
}

function labelText(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    const parts = value.map((item) => String(item ?? '').trim()).filter(Boolean);
    return parts.length ? parts.join(' · ') : null;
  }
  return null;
}

function formatAmount(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  if (abs >= 1) return value.toLocaleString(undefined, { maximumFractionDigits: 4 });
  if (abs >= 0.0001) return value.toFixed(6);
  return value.toExponential(2);
}

function formatPctFraction(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const pct = Math.abs(value) <= 2 ? value * 100 : value;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

function flowTone(value: number | null) {
  if (value == null) return 'text-sic-muted';
  if (value > 0) return 'text-emerald-400';
  if (value < 0) return 'text-red-400';
  return 'text-sic-muted';
}

function flagOn(value: unknown) {
  return value === '1' || value === 1 || value === true || value === 'true';
}

function BalancesView({ data, chain }: { data: unknown; chain: string }) {
  const rows = extractArray(data);
  if (!rows.length) return <p className="text-sm text-sic-muted">No balances</p>;

  const totalUsd = rows.reduce((sum, row) => sum + (num(row.value_usd ?? row.balance_usd) ?? 0), 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Metric label="Positions" value={String(rows.length)} />
        <Metric label="Est. value" value={formatUsd(totalUsd)} />
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-[10px] text-sic-muted uppercase">
            <tr>
              <th className="py-1 pr-3">Token</th>
              <th className="py-1 pr-3 text-right">Amount</th>
              <th className="py-1 text-right">USD</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((row, i) => {
              const tokenAddress = String(row.token_address ?? row.contract_address ?? '');
              const symbol = str(row.token_symbol ?? row.symbol) ?? '—';
              const name = str(row.token_name ?? row.name);
              const amount = num(row.token_amount ?? row.balance ?? row.quantity);
              const usd = num(row.value_usd ?? row.balance_usd);
              const tokenChain = String(row.chain ?? chain).toLowerCase();
              const isNative = tokenAddress.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
              return (
                <tr key={`${tokenAddress}-${symbol}-${i}`} className="border-t border-sic-border/50">
                  <td className="py-1.5 pr-3">
                    {tokenAddress && !isNative ? (
                      <Link
                        href={`/app/tokens/${encodeURIComponent(tokenChain)}/${encodeURIComponent(tokenAddress)}`}
                        className="block min-w-0"
                      >
                        <span className="font-mono text-xs text-sic-primary hover:underline">
                          {symbol}
                        </span>
                        {name ? (
                          <span className="mt-0.5 block truncate text-[10px] text-sic-muted">{name}</span>
                        ) : null}
                      </Link>
                    ) : (
                      <div className="min-w-0">
                        <span className="font-mono text-xs text-sic-foreground">{symbol}</span>
                        {name ? (
                          <span className="mt-0.5 block truncate text-[10px] text-sic-muted">{name}</span>
                        ) : null}
                      </div>
                    )}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-mono text-xs text-sic-muted">
                    {formatAmount(amount)}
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

function PnlSummaryView({ data, chain }: { data: unknown; chain: string }) {
  const payload = asRecord(data);
  if (!payload) return <p className="text-sm text-sic-muted">No PnL summary</p>;

  const realized = num(
    payload.realized_pnl_usd ?? payload.realized_pnl ?? payload.realizedPnlUsd,
  );
  const realizedPct = num(
    payload.realized_pnl_percent ?? payload.realized_roi ?? payload.realized_pnl_pct,
  );
  const winRate = num(payload.win_rate ?? payload.winrate ?? payload.winRate);
  const trades = num(
    payload.traded_times ?? payload.trade_count ?? payload.trades ?? payload.total_trades,
  );
  const tokensTraded = num(payload.traded_token_count ?? payload.token_count);

  const topTokens = extractArray(
    payload.top5_tokens ?? payload.top_tokens ?? payload.top_trades ?? payload.topTrades,
  );

  const hasMetrics =
    realized != null || winRate != null || trades != null || tokensTraded != null;

  if (!hasMetrics && !topTokens.length) {
    return <p className="text-sm text-sic-muted">No PnL summary</p>;
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Metric label="Realized PnL" value={formatUsd(realized)} tone={flowTone(realized)} />
        <Metric label="Realized ROI" value={formatPctFraction(realizedPct)} tone={flowTone(realizedPct)} />
        <Metric
          label="Win rate"
          value={
            winRate == null
              ? '—'
              : `${(Math.abs(winRate) <= 1 ? winRate * 100 : winRate).toFixed(1)}%`
          }
        />
        <Metric label="Trades" value={trades == null ? '—' : trades.toLocaleString()} />
        <Metric
          label="Tokens traded"
          value={tokensTraded == null ? '—' : tokensTraded.toLocaleString()}
        />
      </div>
      {topTokens.length ? (
        <div className="overflow-x-auto">
          <p className="mb-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
            Top tokens
          </p>
          <table className="min-w-full text-left text-sm">
            <thead className="font-mono text-[10px] text-sic-muted uppercase">
              <tr>
                <th className="py-1 pr-3">Token</th>
                <th className="py-1 pr-3 text-right">PnL</th>
                <th className="py-1 text-right">ROI</th>
              </tr>
            </thead>
            <tbody>
              {topTokens.slice(0, 8).map((row, i) => {
                const symbol = str(row.token_symbol ?? row.symbol) ?? '—';
                const tokenAddress = String(row.token_address ?? '');
                const tokenChain = String(row.chain ?? chain).toLowerCase();
                const pnl = num(row.realized_pnl ?? row.realized_pnl_usd ?? row.pnl_usd ?? row.pnl);
                const roi = num(row.realized_roi ?? row.roi);
                return (
                  <tr key={`${symbol}-${i}`} className="border-t border-sic-border/50">
                    <td className="py-1.5 pr-3">
                      {tokenAddress ? (
                        <Link
                          href={`/app/tokens/${encodeURIComponent(tokenChain)}/${encodeURIComponent(tokenAddress)}`}
                          className="font-mono text-xs text-sic-primary hover:underline"
                        >
                          {symbol}
                        </Link>
                      ) : (
                        <span className="text-xs text-sic-foreground">{symbol}</span>
                      )}
                    </td>
                    <td className={cn('py-1.5 pr-3 text-right font-mono text-xs', flowTone(pnl))}>
                      {formatUsd(pnl)}
                    </td>
                    <td className={cn('py-1.5 text-right font-mono text-xs', flowTone(roi))}>
                      {formatPctFraction(roi)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function AddressTable({
  data,
  chain,
  empty,
  columns,
}: {
  data: unknown;
  chain: string;
  empty: string;
  columns: 'counterparties' | 'related';
}) {
  const rows = extractArray(data);
  if (!rows.length) return <p className="text-sm text-sic-muted">{empty}</p>;

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="font-mono text-[10px] text-sic-muted uppercase">
          <tr>
            <th className="py-1 pr-3">Address</th>
            <th className="py-1 pr-3">Label</th>
            {columns === 'counterparties' ? (
              <>
                <th className="py-1 pr-3 text-right">Volume</th>
                <th className="py-1 text-right">Txns</th>
              </>
            ) : (
              <th className="py-1 text-right">Relation</th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 20).map((row, i) => {
            const address = String(
              row.counterparty_address ??
                row.address ??
                row.wallet_address ??
                row.related_address ??
                '',
            );
            const label =
              labelText(
                row.counterparty_address_label ??
                  row.address_label ??
                  row.label ??
                  row.name ??
                  row.entity_name,
              ) ?? '—';
            const volume = num(
              row.total_volume_usd ??
                row.volume_usd ??
                row.interaction_volume_usd ??
                row.value_usd,
            );
            const txns = num(
              row.interaction_count ?? row.transaction_count ?? row.tx_count ?? row.interactions,
            );
            const relation = str(row.relation ?? row.relationship ?? row.type) ?? '—';
            const rowChain = String(row.chain ?? chain).toLowerCase();
            return (
              <tr key={`${address}-${i}`} className="border-t border-sic-border/50">
                <td className="py-1.5 pr-3">
                  {address ? (
                    <Link
                      href={`/app/wallets/${encodeURIComponent(rowChain)}/${encodeURIComponent(address)}`}
                      className="font-mono text-xs text-sic-primary hover:underline"
                    >
                      {shortAddress(address, 5)}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="max-w-[12rem] truncate py-1.5 pr-3 text-xs text-sic-muted" title={label}>
                  {label}
                </td>
                {columns === 'counterparties' ? (
                  <>
                    <td className="py-1.5 pr-3 text-right font-mono text-xs">{formatUsd(volume)}</td>
                    <td className="py-1.5 text-right font-mono text-xs text-sic-muted">
                      {txns == null ? '—' : txns.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <td className="py-1.5 text-right text-xs text-sic-muted">{relation}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DexTradesView({ data, chain }: { data: unknown; chain: string }) {
  const rows = extractArray(data);
  if (!rows.length) return <p className="text-sm text-sic-muted">No DEX trades in this window</p>;

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="font-mono text-[10px] text-sic-muted uppercase">
          <tr>
            <th className="py-1 pr-3">Swap</th>
            <th className="py-1 pr-3 text-right">USD</th>
            <th className="py-1 text-right">When</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 25).map((row, i) => {
            const boughtSymbol = str(row.token_bought_symbol) ?? '—';
            const soldSymbol = str(row.token_sold_symbol) ?? '—';
            const boughtAddress = String(row.token_bought_address ?? '');
            const soldAddress = String(row.token_sold_address ?? '');
            const usd = num(row.trade_value_usd ?? row.volume_usd ?? row.value_usd);
            const when = str(row.block_timestamp ?? row.timestamp ?? row.time ?? row.date);
            const tradeChain = String(row.chain ?? chain).toLowerCase();
            const boughtNative =
              boughtAddress.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
            const soldNative =
              soldAddress.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
            return (
              <tr
                key={`${row.transaction_hash ?? ''}-${when}-${i}`}
                className="border-t border-sic-border/50"
              >
                <td className="py-1.5 pr-3 text-xs text-sic-foreground">
                  <span className="text-sic-muted">Sold </span>
                  {soldAddress && !soldNative ? (
                    <Link
                      href={`/app/tokens/${encodeURIComponent(tradeChain)}/${encodeURIComponent(soldAddress)}`}
                      className="font-mono text-sic-primary hover:underline"
                    >
                      {soldSymbol}
                    </Link>
                  ) : (
                    <span className="font-mono">{soldSymbol}</span>
                  )}
                  <span className="text-sic-muted"> → bought </span>
                  {boughtAddress && !boughtNative ? (
                    <Link
                      href={`/app/tokens/${encodeURIComponent(tradeChain)}/${encodeURIComponent(boughtAddress)}`}
                      className="font-mono text-sic-primary hover:underline"
                    >
                      {boughtSymbol}
                    </Link>
                  ) : (
                    <span className="font-mono">{boughtSymbol}</span>
                  )}
                </td>
                <td className="py-1.5 pr-3 text-right font-mono text-xs">{formatUsd(usd)}</td>
                <td className="py-1.5 text-right font-mono text-[10px] text-sic-muted">
                  {when ? new Date(when).toLocaleString() : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SecurityView({ data }: { data: unknown }) {
  const root = asRecord(data);
  if (!root) return <p className="text-sm text-sic-muted">No security scan</p>;
  if (str(root.error)) {
    return <p className="text-sm text-sic-muted">{publicDataNote(str(root.error))}</p>;
  }

  const normalized = asRecord(root.normalized) ?? root;
  const flags: Array<{ key: string; label: string; value: unknown }> = [
    { key: 'sanctioned', label: 'Sanctioned', value: normalized.sanctioned },
    { key: 'mixer', label: 'Mixer', value: normalized.mixer },
    { key: 'phishingActivities', label: 'Phishing', value: normalized.phishingActivities },
    { key: 'stealingAttack', label: 'Stealing attack', value: normalized.stealingAttack },
    { key: 'cybercrime', label: 'Cybercrime', value: normalized.cybercrime },
    { key: 'moneyLaundering', label: 'Money laundering', value: normalized.moneyLaundering },
    { key: 'financialCrime', label: 'Financial crime', value: normalized.financialCrime },
    { key: 'darkwebTransactions', label: 'Darkweb', value: normalized.darkwebTransactions },
    { key: 'blacklistDoubt', label: 'Blacklist doubt', value: normalized.blacklistDoubt },
    { key: 'honeypotRelatedAddress', label: 'Honeypot-related', value: normalized.honeypotRelatedAddress },
    { key: 'gasAbuse', label: 'Gas abuse', value: normalized.gasAbuse },
    { key: 'maliciousMiningActivities', label: 'Malicious mining', value: normalized.maliciousMiningActivities },
  ];

  const hits = flags.filter((f) => flagOn(f.value));
  const clean = hits.length === 0;

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'border px-3 py-2 font-mono text-xs',
          clean
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-red-500/30 bg-red-500/10 text-red-300',
        )}
      >
        {clean ? 'No risk flags raised' : `${hits.length} risk flag${hits.length === 1 ? '' : 's'} raised`}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {flags.map((flag) => {
          const on = flagOn(flag.value);
          return (
            <div
              key={flag.key}
              className="flex items-center justify-between gap-2 border border-sic-border/60 bg-sic-background/40 px-2.5 py-1.5"
            >
              <span className="text-[11px] text-sic-muted">{flag.label}</span>
              <span
                className={cn(
                  'font-mono text-[10px] uppercase',
                  on ? 'text-red-400' : 'text-sic-muted',
                )}
              >
                {on ? 'Yes' : 'No'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DatedWalletSection({
  title,
  chain,
  address,
  section,
  initial,
  initialRange,
  render,
}: {
  title: string;
  chain: string;
  address: string;
  section: 'pnl-summary' | 'counterparties' | 'dex-trades';
  initial: NansenSection;
  initialRange: DateRangeValue;
  render: (data: unknown) => React.ReactNode;
}) {
  const [range, setRange] = useState(initialRange);
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setData(initial);
    setRange(initialRange);
  }, [initial, initialRange]);

  const onApply = useCallback(
    async (next: DateRangeValue) => {
      setRange(next);
      setBusy(true);
      try {
        const result = await fetchWalletSection(chain, address, section, next);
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
    [chain, address, section],
  );

  return (
    <div className="h-full min-h-0">
      <Section
        title={title}
        ok={data.ok}
        error={data.error}
        dateFilter={
          <EntityDateRangeBar
            key={`${section}-${initialRange.from}-${initialRange.to}`}
            value={range}
            onApply={(next) => void onApply(next)}
            busy={busy}
          />
        }
      >
        {busy ? (
          <div className="flex justify-center py-6 text-sic-muted">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          render(data.data)
        )}
      </Section>
    </div>
  );
}

export default function WalletProfilePage() {
  const params = useParams<{ chain: string; address: string }>();
  const chain = decodeURIComponent(params.chain || 'ethereum').toLowerCase();
  const address = decodeURIComponent(params.address || '');
  const [profile, setProfile] = useState<WalletProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    setLoading(true);
    void fetchWalletProfile(chain, address)
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        pushRecentEntity({
          kind: 'wallet',
          chain,
          address,
          label: shortAddress(address),
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load wallet');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chain, address]);

  const title = shortAddress(address, 6);
  const defaultRange = profile?.dateRange ?? defaultDateRange(30);
  const isEvmWallet = looksLikeEvmAddress(address);
  const chainLabel = chainDisplayName(chain) || chain;

  return (
    <AppShell title={title} subtitle={`${chain} · wallet`}>
      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <PageLoader fullScreen={false} label="Loading wallet" />
        </div>
      ) : error ? (
        <p className="border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      ) : profile ? (
        <div className="space-y-5">
          <header className="flex flex-col gap-4 border border-sic-border bg-sic-surface/40 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
            <div className="min-w-0">
              <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
                Wallet hub
              </p>
              <h1 className="mt-1 font-display text-2xl tracking-wide text-sic-foreground">{title}</h1>
              <div className="mt-1 flex items-start gap-1.5">
                <p className="min-w-0 flex-1 break-all font-mono text-xs text-sic-muted">
                  {chainLabel} · {address}
                </p>
                <CopyAddressButton address={address} size="md" />
              </div>
              {isEvmWallet ? (
                <div className="mt-3">
                  <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                    Chain context
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {EVM_CHAIN_PICKER.map((row) => {
                      const selected = row.id === chain;
                      return (
                        <Link
                          key={row.id}
                          href={`/app/wallets/${encodeURIComponent(row.id)}/${encodeURIComponent(address)}`}
                          className={cn(
                            'border px-2 py-0.5 font-mono text-[10px] tracking-wide transition-colors',
                            selected
                              ? 'border-sic-primary/50 bg-sic-primary-muted text-sic-primary'
                              : 'border-sic-border text-sic-muted hover:border-sic-primary/40 hover:text-sic-foreground',
                          )}
                        >
                          {row.name}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
            <EntityHubActions kind="wallet" chain={chain} address={address} title={title} />
          </header>

          <div className="grid items-stretch gap-4 lg:grid-cols-2 lg:auto-rows-[minmax(22rem,28rem)]">
            <Section title="Balances" ok={profile.balances.ok} error={profile.balances.error}>
              <BalancesView data={profile.balances.data} chain={chain} />
            </Section>
            <DatedWalletSection
              title="PnL summary"
              chain={chain}
              address={address}
              section="pnl-summary"
              initial={profile.pnlSummary}
              initialRange={defaultRange}
              render={(data) => <PnlSummaryView data={data} chain={chain} />}
            />
            <DatedWalletSection
              title="Counterparties"
              chain={chain}
              address={address}
              section="counterparties"
              initial={profile.counterparties}
              initialRange={defaultRange}
              render={(data) => (
                <AddressTable
                  data={data}
                  chain={chain}
                  empty="No counterparties in this window"
                  columns="counterparties"
                />
              )}
            />
            <Section title="Related wallets" ok={profile.related.ok} error={profile.related.error}>
              <AddressTable
                data={profile.related.data}
                chain={chain}
                empty="No related wallets"
                columns="related"
              />
            </Section>
            <DatedWalletSection
              title="DEX trades"
              chain={chain}
              address={address}
              section="dex-trades"
              initial={profile.dexTrades}
              initialRange={defaultRange}
              render={(data) => <DexTradesView data={data} chain={chain} />}
            />
            <Section title="Security">
              {profile.security ? (
                <SecurityView data={profile.security} />
              ) : (
                <p className="text-sm text-sic-muted">No EVM security scan for this chain.</p>
              )}
            </Section>
          </div>

          <p className="font-mono text-[10px] text-sic-muted">
            Default window {defaultRange.from} → {defaultRange.to} · Fetched{' '}
            {new Date(profile.fetchedAt).toLocaleString()}
          </p>
        </div>
      ) : null}
    </AppShell>
  );
}
