'use client';

import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CandlestickChart,
  CircleHelp,
  ExternalLink,
  List,
  Loader2,
  Search,
  Star,
  X,
} from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import { publicDataNote } from '@/lib/public-copy';
import { SmartMoneyIcon } from '@/components/icons/product-icons';
import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { TokenIdentity } from '@/components/tokens/TokenIdentity';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { SicSelect } from '@/components/ui/SicSelect';
import { useChartWorkspaceOptional } from '@/lib/chart-workspace';
import { chainLogoUrl } from '@/lib/chains';
import { createInvestigation } from '@/lib/investigations';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import {
  fetchSmartMoneyBoard,
  fetchSmartMoneyDexTrades,
  fetchSmartMoneyNetflows,
  fetchSmartMoneyPeek,
  fetchSmartMoneyPerpTrades,
  formatPctSigned,
  formatUsdCompact,
  loadSmAlertRules,
  rowMatchesAlert,
  saveSmAlertRules,
  type SmartMoneyBoardRow,
  type SmAlertRule,
} from '@/lib/smart-money-desk';
import { toggleWatchlistItem } from '@/lib/watchlists-api';

const CHAINS = ['robinhood', 'ethereum', 'solana', 'base', 'arbitrum', 'bsc'] as const;

function chainMarkSrc(id: string) {
  if (id === 'robinhood') return '/chains/rh.png';
  if (id === 'ethereum') return '/chains/eth.svg';
  if (id === 'solana') return '/chains/sol.png';
  if (id === 'bsc') return '/chains/bsc.png';
  return chainLogoUrl(id);
}
const ORDER_OPTIONS = [
  { value: 'balance_24h_percent_change', label: '24h change' },
  { value: 'value_usd', label: 'Value USD' },
  { value: 'holders_count', label: 'SM holders' },
] as const;

function sideClass(side: SmartMoneyBoardRow['side']) {
  if (side === 'accumulating') return 'text-sic-success';
  if (side === 'distributing') return 'text-sic-danger';
  return 'text-sic-muted';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function extractArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }
  const obj = asRecord(value);
  if (!obj) return [];
  for (const key of ['data', 'items', 'holders', 'results']) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
  }
  return [];
}

function numField(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value.replace(/[$,%\s,]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function strField(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function shortAddr(address: string) {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function formatTokenAge(days?: number | null) {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  if (days > 365 * 20) return null;
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 24 * 60))}m`;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

function ChainMark({ chainId, className }: { chainId: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- chain mark assets
    <img
      src={chainMarkSrc(chainId)}
      alt=""
      aria-hidden
      className={cn('h-3.5 w-3.5 object-contain', className)}
    />
  );
}

function PeekHolders({ data, chain }: { data: unknown; chain: string }) {
  const rows = extractArray(data).slice(0, 8);
  if (!rows.length) return <p className="text-sm text-sic-muted">No SM holders returned</p>;
  return (
    <ul className="divide-y divide-sic-border border border-sic-border">
      {rows.map((row, i) => {
        const address = String(row.address ?? row.Address ?? '');
        const label = strField(row.address_label ?? row.label) ?? 'Smart Money';
        const usd = numField(row.value_usd ?? row.balance_usd);
        return (
          <li key={`${address}-${i}`} className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs">
            {address ? (
              <Link
                href={`/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`}
                className="font-mono text-sic-primary hover:underline"
              >
                {shortAddr(address)}
              </Link>
            ) : (
              <span className="text-sic-muted">—</span>
            )}
            <span className="truncate text-sic-muted">{label}</span>
            <span className="shrink-0 font-mono text-sic-foreground">{formatUsdCompact(usd)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PeekFlows({ data }: { data: unknown }) {
  const rows = extractArray(data);
  const row = rows[0] ?? asRecord(asRecord(data)?.data) ?? asRecord(data);
  if (!row) return <p className="text-sm text-sic-muted">No flow data</p>;

  const cohorts = [
    { key: 'smart_trader', label: 'Smart traders' },
    { key: 'whale', label: 'Whales' },
    { key: 'exchange', label: 'Exchanges' },
    { key: 'fresh_wallets', label: 'Fresh wallets' },
  ] as const;

  return (
    <ul className="divide-y divide-sic-border border border-sic-border">
      {cohorts.map((cohort) => {
        const net = numField(row[`${cohort.key}_net_flow_usd`]);
        const wallets = numField(row[`${cohort.key}_wallet_count`]);
        return (
          <li key={cohort.key} className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs">
            <span className="text-sic-foreground">{cohort.label}</span>
            <span className="font-mono text-sic-muted">
              {wallets == null ? '—' : `${wallets} w`}
            </span>
            <span
              className={cn(
                'font-mono',
                (net ?? 0) >= 0 ? 'text-sic-success' : 'text-sic-danger',
              )}
            >
              {formatUsdCompact(net)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function PeekPanel({
  row,
  onClose,
}: {
  row: SmartMoneyBoardRow;
  onClose: () => void;
}) {
  const peekQuery = useQuery({
    queryKey: queryKeys.smartMoneyPeek(row.chainId, row.address),
    queryFn: () => fetchSmartMoneyPeek(row.chainId, row.address),
    staleTime: queryStaleTime.smartMoneyDesk,
  });

  return (
    <div className="fixed inset-0 z-[210] flex items-end justify-center p-4 sm:items-center">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close" onClick={onClose} />
      <div className="relative max-h-[80vh] w-full max-w-lg overflow-y-auto border border-sic-border bg-sic-surface p-4 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="mb-2 font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Why this signal
            </p>
            <TokenIdentity
              chain={row.chainId}
              address={row.address}
              symbol={row.symbol}
              size={40}
              symbolClassName="font-display text-lg tracking-wide"
              subtitle={
                <span className="font-mono text-[11px]">
                  {formatPctSigned(row.change24hPct)} · {formatUsdCompact(row.valueUsd)} ·{' '}
                  {row.holdersCount ?? '—'} SM holders
                </span>
              }
            />
          </div>
          <button type="button" onClick={onClose} className="text-sic-muted hover:text-sic-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {peekQuery.isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-sic-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading holders & flows…
          </div>
        ) : peekQuery.isError ? (
          <p className="text-sm text-sic-danger">
            {publicDataNote(peekQuery.error instanceof Error ? peekQuery.error.message : 'Peek failed', 'Peek failed')}
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            <section>
              <p className="mb-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                SM holders
              </p>
              {!peekQuery.data?.holders.ok ? (
                <p className="text-sic-muted">{publicDataNote(peekQuery.data?.holders.error, 'No data')}</p>
              ) : (
                <PeekHolders data={peekQuery.data.holders.data} chain={row.chainId} />
              )}
            </section>
            <section>
              <p className="mb-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                Flow intelligence (1d)
              </p>
              {!peekQuery.data?.flows.ok ? (
                <p className="text-sic-muted">{publicDataNote(peekQuery.data?.flows.error, 'No data')}</p>
              ) : (
                <PeekFlows data={peekQuery.data.flows.data} />
              )}
            </section>
            <Link
              href={`/app/tokens/${encodeURIComponent(row.chainId)}/${encodeURIComponent(row.address)}`}
              className="inline-flex text-xs text-sic-primary hover:underline"
            >
              Open full token hub →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function BoardRowActions({
  row,
  busyKey,
  onWhy,
  onChart,
  onInvestigate,
  onWatch,
}: {
  row: SmartMoneyBoardRow;
  busyKey: string | null;
  onWhy: () => void;
  onChart: () => void;
  onInvestigate: () => void;
  onWatch: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hubHref = `/app/tokens/${encodeURIComponent(row.chainId)}/${encodeURIComponent(row.address)}`;
  const askHref = `/app/ask?q=${encodeURIComponent(`Smart money thesis for ${row.symbol} (${row.address}) on ${row.chainId}`)}`;
  const invBusy = busyKey === `inv:${row.address}`;
  const watchBusy = busyKey === `watch:${row.address}`;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      const el = rootRef.current;
      if (!el) return;
      if (event.target instanceof Node && !el.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const itemClass =
    'flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-sic-foreground hover:bg-sic-primary/10 disabled:opacity-50';

  return (
    <div ref={rootRef} className="relative inline-flex justify-end">
      {/* Mobile: list menu */}
      <div className="md:hidden">
        <button
          type="button"
          aria-label="Row actions"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'sic-btn-noise inline-flex h-8 w-8 items-center justify-center bg-sic-primary text-sic-background',
            'shadow-[0_0_14px_rgba(189,255,0,0.45)] transition-[box-shadow,background-color]',
            'hover:bg-sic-primary/90 hover:shadow-[0_0_22px_rgba(189,255,0,0.65)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
            open && 'shadow-[0_0_22px_rgba(189,255,0,0.7)]',
          )}
        >
          <span className="relative z-[1]">
            <List className="h-4 w-4" strokeWidth={2.2} />
          </span>
        </button>
        {open ? (
          <div
            role="menu"
            className="absolute right-0 z-40 mt-1 min-w-[10.5rem] border border-sic-border bg-sic-surface py-1 shadow-xl"
          >
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                setOpen(false);
                onWhy();
              }}
            >
              <CircleHelp className="h-3.5 w-3.5" />
              Why
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                setOpen(false);
                onChart();
              }}
            >
              <CandlestickChart className="h-3.5 w-3.5" />
              Chart
            </button>
            <Link
              href={hubHref}
              role="menuitem"
              className={itemClass}
              onClick={() => setOpen(false)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Hub
            </Link>
            <Link
              href={askHref}
              role="menuitem"
              className={itemClass}
              onClick={() => setOpen(false)}
            >
              <SparklesIcon className="h-3.5 w-3.5" />
              Ask Specko AI
            </Link>
            <button
              type="button"
              role="menuitem"
              disabled={invBusy}
              className={itemClass}
              onClick={() => {
                setOpen(false);
                onInvestigate();
              }}
            >
              <Search className="h-3.5 w-3.5" />
              Investigate
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={watchBusy}
              className={itemClass}
              onClick={() => {
                setOpen(false);
                onWatch();
              }}
            >
              <Star className="h-3.5 w-3.5" />
              Watch
            </button>
          </div>
        ) : null}
      </div>

      {/* Desktop: inline chips */}
      <div className="hidden flex-wrap justify-end gap-1 md:inline-flex">
        <button
          type="button"
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
          onClick={onWhy}
        >
          Why
        </button>
        <button
          type="button"
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
          onClick={onChart}
        >
          Chart
        </button>
        <Link
          href={hubHref}
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
        >
          Hub
        </Link>
        <Link
          href={askHref}
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
          title="Ask Specko AI"
        >
          <SparklesIcon className="inline h-3 w-3" />
        </Link>
        <button
          type="button"
          disabled={invBusy}
          onClick={onInvestigate}
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
          title="Investigate"
        >
          <Search className="inline h-3 w-3" />
        </button>
        <button
          type="button"
          disabled={watchBusy}
          onClick={onWatch}
          className="border border-sic-border px-1.5 py-0.5 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
          title="Watch"
        >
          <Star className="inline h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

export function SmartMoneyDesk() {
  const router = useRouter();
  const charts = useChartWorkspaceOptional();
  const [chains, setChains] = useState<string[]>(['robinhood', 'ethereum', 'solana', 'base']);
  const [orderBy, setOrderBy] =
    useState<(typeof ORDER_OPTIONS)[number]['value']>('balance_24h_percent_change');
  const [minHolders, setMinHolders] = useState(1);
  const [minChange, setMinChange] = useState(0);
  const [minValue, setMinValue] = useState(0);
  const [sector, setSector] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [peekRow, setPeekRow] = useState<SmartMoneyBoardRow | null>(null);
  const [rules, setRules] = useState<SmAlertRule[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleMinChange, setRuleMinChange] = useState('10');
  const [ruleMinValue, setRuleMinValue] = useState('');
  const [showAlerts, setShowAlerts] = useState(false);

  useEffect(() => {
    setRules(loadSmAlertRules());
  }, []);

  const boardKey = `${chains.join(',')}|${orderBy}|${minHolders}|${minChange}|${minValue}|14`;
  const boardQuery = useQuery({
    queryKey: queryKeys.smartMoneyBoard(boardKey),
    queryFn: () =>
      fetchSmartMoneyBoard({
        chains,
        orderBy,
        minHolders,
        minChange: minChange || undefined,
        minValue: minValue || undefined,
        limit: 14,
      }),
    staleTime: queryStaleTime.smartMoneyDesk,
  });

  const chainKey = chains.join(',');
  const netflowsQuery = useQuery({
    queryKey: queryKeys.smartMoneyNetflows(chainKey),
    queryFn: () => fetchSmartMoneyNetflows(chains, 20),
    staleTime: queryStaleTime.smartMoneyDesk,
  });
  const dexQuery = useQuery({
    queryKey: queryKeys.smartMoneyDex(chainKey),
    queryFn: () => fetchSmartMoneyDexTrades(chains, 20),
    staleTime: queryStaleTime.smartMoneyDesk,
  });
  const perpsQuery = useQuery({
    queryKey: queryKeys.smartMoneyPerps,
    queryFn: () => fetchSmartMoneyPerpTrades(20),
    staleTime: queryStaleTime.smartMoneyDesk,
  });

  const items = useMemo(() => {
    const list = boardQuery.data?.items ?? [];
    if (!sector) return list;
    return list.filter((row) => row.sectors.some((s) => s.toLowerCase() === sector.toLowerCase()));
  }, [boardQuery.data?.items, sector]);

  const sectors = boardQuery.data?.sectors ?? [];

  function toggleChain(id: string) {
    setChains((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((c) => c !== id);
        return next.length ? next : prev;
      }
      return [...prev, id];
    });
  }

  async function onWatch(row: SmartMoneyBoardRow) {
    const key = `watch:${row.address}`;
    setBusyKey(key);
    try {
      await toggleWatchlistItem({
        kind: 'token',
        title: row.symbol,
        subtitle: row.chainId,
        address: row.address,
        chainId: row.chainId,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function onInvestigate(row: SmartMoneyBoardRow) {
    const key = `inv:${row.address}`;
    setBusyKey(key);
    try {
      const inv = await createInvestigation({
        query: row.symbol,
        title: `Smart Money: ${row.symbol}`,
        target: row.address,
        selectedAddress: row.address,
        selectedChain: row.chainId,
        type: 'TOKEN',
      });
      router.push(`/app/investigations?id=${encodeURIComponent(inv.id)}`);
    } finally {
      setBusyKey(null);
    }
  }

  function addRule(event: FormEvent) {
    event.preventDefault();
    const next: SmAlertRule = {
      id: `rule-${Date.now()}`,
      name: ruleName.trim() || `Δ ≥ ${ruleMinChange || 0}%`,
      minChange24hPct: ruleMinChange ? Number(ruleMinChange) : undefined,
      minValueUsd: ruleMinValue ? Number(ruleMinValue) : undefined,
      chains: [...chains],
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...rules].slice(0, 20);
    setRules(updated);
    saveSmAlertRules(updated);
    setRuleName('');
    setShowAlerts(true);
  }

  function removeRule(id: string) {
    const updated = rules.filter((r) => r.id !== id);
    setRules(updated);
    saveSmAlertRules(updated);
  }

  function matchedRules(row: SmartMoneyBoardRow) {
    return rules.filter((rule) => rowMatchesAlert(row, rule));
  }

  return (
    <>
      <div className="space-y-4" data-tour="smart-money">
        <section className="flex flex-col gap-3  px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4  border border-sic-border bg-sic-surface/30 ">
          <div className="flex min-w-0 items-center gap-3">
            <SmartMoneyIcon className="h-12 w-12 shrink-0 text-sic-muted" />
            <h2 className="min-w-0 text-base font-medium tracking-wide text-sic-foreground sm:text-lg">
              AI-powered smart money screener
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAlerts((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 border border-sic-border px-3 text-sm text-sic-foreground hover:border-sic-border-strong"
            >
              <Bell className="h-3.5 w-3.5" />
              Alerts ({rules.length})
            </button>
          </div>
        </section>

        <section className="flex flex-wrap items-end gap-3 border border-sic-border bg-sic-surface/30 p-3">
          <div>
            <p className="mb-1 font-mono text-[10px] text-sic-muted uppercase">Chains</p>
            <div className="flex flex-wrap gap-1">
              {CHAINS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleChain(id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] uppercase',
                    chains.includes(id)
                      ? 'border-sic-primary/40 bg-sic-primary-muted text-sic-primary'
                      : 'border-sic-border text-sic-muted',
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- chain mark */}
                  <img
                    src={chainMarkSrc(id)}
                    alt=""
                    className="h-3.5 w-3.5 rounded-full object-cover"
                  />
                  {id}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Sort</span>
            <SicSelect
              value={orderBy}
              onChange={(v) => setOrderBy(v as typeof orderBy)}
              aria-label="Sort"
              options={ORDER_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Min holders</span>
            <input
              type="number"
              min={0}
              value={minHolders}
              onChange={(e) => setMinHolders(Number(e.target.value) || 0)}
              className="h-9 w-24 border border-sic-border bg-sic-background px-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Min Δ%</span>
            <input
              type="number"
              value={minChange}
              onChange={(e) => setMinChange(Number(e.target.value) || 0)}
              className="h-9 w-24 border border-sic-border bg-sic-background px-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Min value $</span>
            <input
              type="number"
              min={0}
              value={minValue}
              onChange={(e) => setMinValue(Number(e.target.value) || 0)}
              className="h-9 w-28 border border-sic-border bg-sic-background px-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Sector</span>
            <SicSelect
              value={sector}
              onChange={setSector}
              aria-label="Sector"
              options={[
                { value: '', label: 'All' },
                ...sectors.map((s) => ({ value: s, label: s })),
              ]}
            />
          </label>
        </section>

        {showAlerts ? (
          <section className="border border-sic-border bg-sic-surface/30 p-3">
            <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
              Saved alert rules (local)
            </p>
            <p className="mt-1 text-xs text-sic-muted">
              No push notifications yet — matching board rows are highlighted.
            </p>
            <form onSubmit={addRule} className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Name</span>
                <input
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  className="h-9 border border-sic-border bg-sic-background px-2 text-sm"
                  placeholder="Optional"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Min Δ%</span>
                <input
                  value={ruleMinChange}
                  onChange={(e) => setRuleMinChange(e.target.value)}
                  className="h-9 w-24 border border-sic-border bg-sic-background px-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Min $</span>
                <input
                  value={ruleMinValue}
                  onChange={(e) => setRuleMinValue(e.target.value)}
                  className="h-9 w-28 border border-sic-border bg-sic-background px-2 text-sm"
                />
              </label>
              <button
                type="submit"
                className="h-9 bg-sic-primary px-3 text-sm font-medium text-sic-background"
              >
                Save rule
              </button>
            </form>
            {rules.length ? (
              <ul className="mt-3 divide-y divide-sic-border border border-sic-border">
                {rules.map((rule) => (
                  <li key={rule.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span>
                      {rule.name}
                      <span className="ml-2 font-mono text-[10px] text-sic-muted">
                        {rule.minChange24hPct != null ? `Δ≥${rule.minChange24hPct}%` : ''}
                        {rule.minValueUsd != null ? ` · ≥$${rule.minValueUsd}` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeRule(rule.id)}
                      className="text-xs text-sic-muted hover:text-sic-danger"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="min-w-0 overflow-x-auto border border-sic-border">
            <div className="flex items-center justify-between border-b border-sic-border px-3 py-2">
              <div>
                <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                  24 hrs smart money signals
                </p>
                <p className="text-sm text-sic-foreground">
                  {boardQuery.data
                    ? `${boardQuery.data.signalCount} signals · ↑${boardQuery.data.accumulatingCount} · ↓${boardQuery.data.distributingCount}`
                    : 'Smart Money holdings'}
                </p>
              </div>
            </div>
            {boardQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sic-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading board…
              </div>
            ) : boardQuery.isError ? (
              <p className="px-3 py-10 text-center text-sm text-sic-danger">
                {publicDataNote(boardQuery.error instanceof Error ? boardQuery.error.message : 'Board failed', 'Board failed')}
              </p>
            ) : !items.length ? (
              <p className="px-3 py-10 text-center text-sm text-sic-muted">
                {publicDataNote(boardQuery.data?.error, 'No signals for these filters')}
              </p>
            ) : (
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-sic-border bg-sic-surface/50 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Token</th>
                    <th className="px-3 py-2 text-right">24h</th>
                    <th className="px-3 py-2 text-right">SM value</th>
                    <th className="px-3 py-2 text-right">SM Holders</th>
                    <th className="px-3 py-2 text-right">Mcap</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.slice(0, 14).map((row) => {
                    const alerts = matchedRules(row);
                    const age = formatTokenAge(row.tokenAgeDays);
                    return (
                      <tr
                        key={`${row.chainId}:${row.address}`}
                        className={cn(
                          'border-b border-sic-border/60 hover:bg-sic-primary/5',
                          alerts.length ? 'bg-sic-warning/5' : '',
                        )}
                      >
                        <td className="px-3 py-3 align-middle font-mono text-[11px] text-sic-muted">
                          {row.rank}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <TokenChartAnchor
                            token={{
                              chain: row.chainId,
                              address: row.address,
                              symbol: row.symbol,
                            }}
                            className="block min-w-0"
                          >
                            <TokenIdentity
                              chain={row.chainId}
                              address={row.address}
                              symbol={row.symbol}
                              badge={<ChainMark chainId={row.chainId} />}
                              size={36}
                              subtitle={
                                <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="inline-flex min-w-0 items-center gap-1">
                                    <span className="min-w-0 truncate font-mono text-[11px] text-sic-muted/90">
                                      {shortAddr(row.address)}
                                    </span>
                                    <CopyAddressButton address={row.address} title="Copy contract address" />
                                  </span>
                                  {age ? (
                                    <span className="font-mono text-[11px] text-sic-muted/90" title="Token age">
                                      {age}
                                    </span>
                                  ) : null}
                                  {alerts[0] ? (
                                    <span className="text-[10px] text-sic-warning">
                                      alert: {alerts[0].name}
                                    </span>
                                  ) : null}
                                </span>
                              }
                            />
                          </TokenChartAnchor>
                        </td>
                        <td className={cn('px-3 py-2.5 text-right font-mono text-xs', sideClass(row.side))}>
                          {formatPctSigned(row.change24hPct)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">
                          {formatUsdCompact(row.valueUsd)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">
                          {row.holdersCount ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">
                          {formatUsdCompact(row.marketCapUsd)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <BoardRowActions
                            row={row}
                            busyKey={busyKey}
                            onWhy={() => setPeekRow(row)}
                            onChart={() =>
                              charts?.openChart({
                                chain: row.chainId,
                                address: row.address,
                                symbol: row.symbol,
                              })
                            }
                            onInvestigate={() => void onInvestigate(row)}
                            onWatch={() => void onWatch(row)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <aside className="space-y-4">
            <TapeCard
              title="DEX tape"
              subtitle="Recent smart money swaps"
              loading={dexQuery.isLoading}
              error={
                dexQuery.isError
                  ? publicDataNote(dexQuery.error instanceof Error ? dexQuery.error.message : 'Failed', 'Failed')
                  : dexQuery.data && !dexQuery.data.ok
                    ? publicDataNote(dexQuery.data.error, 'No data')
                    : null
              }
              empty={!dexQuery.data?.items.length}
            >
              <ul className="divide-y divide-sic-border">
                {(dexQuery.data?.items ?? []).map((item) => {
                  const buyHref = `/app/trade?chain=${encodeURIComponent(item.chainId)}&token=${encodeURIComponent(item.address)}&side=buy`;
                  return (
                  <li key={item.id} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <TokenChartAnchor
                        token={{
                          chain: item.chainId,
                          address: item.address,
                          symbol: item.symbol,
                        }}
                        className="min-w-0 flex-1"
                      >
                        <TokenIdentity
                          chain={item.chainId}
                          address={item.address}
                          symbol={item.symbol}
                          badge={<ChainMark chainId={item.chainId} />}
                          size={28}
                          subtitle={
                            item.valueUsd != null ? formatUsdCompact(item.valueUsd) : null
                          }
                        />
                      </TokenChartAnchor>
                      <Link
                        href={buyHref}
                        className="shrink-0 font-mono text-[10px] uppercase text-sic-success hover:underline"
                        title={`Buy ${item.symbol || 'token'} with Specko Trade`}
                        onClick={(event) => event.stopPropagation()}
                      >
                        Buy
                      </Link>
                    </div>
                  </li>
                  );
                })}
              </ul>
            </TapeCard>

            <TapeCard
              title="Netflows"
              subtitle="Smart money aggregate flow"
              loading={netflowsQuery.isLoading}
              error={
                netflowsQuery.isError
                  ? publicDataNote(
                      netflowsQuery.error instanceof Error ? netflowsQuery.error.message : 'Failed',
                      'Failed',
                    )
                  : netflowsQuery.data && !netflowsQuery.data.ok
                    ? publicDataNote(netflowsQuery.data.error, 'No data')
                    : null
              }
              empty={!netflowsQuery.data?.items.length}
            >
              <ul className="divide-y divide-sic-border">
                {(netflowsQuery.data?.items ?? []).map((item) => (
                  <li key={item.id} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <TokenChartAnchor
                        token={{
                          chain: item.chainId,
                          address: item.address,
                          symbol: item.symbol,
                        }}
                        className="min-w-0 flex-1"
                      >
                        <TokenIdentity
                          chain={item.chainId}
                          address={item.address}
                          symbol={item.symbol}
                          badge={<ChainMark chainId={item.chainId} />}
                          size={28}
                          subtitle={
                            item.traders != null ? `${item.traders} traders` : null
                          }
                        />
                      </TokenChartAnchor>
                      <span
                        className={cn(
                          'shrink-0 font-mono text-[11px]',
                          (item.netflowUsd ?? 0) >= 0 ? 'text-sic-success' : 'text-sic-danger',
                        )}
                      >
                        {formatUsdCompact(item.netflowUsd)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </TapeCard>

            <TapeCard
              title="Perps tape"
              subtitle="Hyperliquid smart money"
              loading={perpsQuery.isLoading}
              error={
                perpsQuery.isError
                  ? publicDataNote(
                      perpsQuery.error instanceof Error ? perpsQuery.error.message : 'Failed',
                      'Failed',
                    )
                  : perpsQuery.data && !perpsQuery.data.ok
                    ? publicDataNote(perpsQuery.data.error, 'No data')
                    : null
              }
              empty={!perpsQuery.data?.items.length}
            >
              <ul className="divide-y divide-sic-border">
                {(perpsQuery.data?.items ?? []).map((item) => (
                  <li key={item.id} className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-sic-foreground">{item.symbol}</span>
                      <span
                        className={cn(
                          'font-mono text-[10px] uppercase',
                          item.side === 'long' ? 'text-sic-success' : item.side === 'short' ? 'text-sic-danger' : 'text-sic-muted',
                        )}
                      >
                        {item.side}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-sic-muted">
                      {formatUsdCompact(item.valueUsd)}
                    </p>
                  </li>
                ))}
              </ul>
            </TapeCard>
          </aside>
        </div>
      </div>

      {peekRow ? <PeekPanel row={peekRow} onClose={() => setPeekRow(null)} /> : null}
    </>
  );
}

function TapeCard({
  title,
  subtitle,
  loading,
  error,
  empty,
  children,
}: {
  title: string;
  subtitle: string;
  loading: boolean;
  error: string | null | undefined;
  empty: boolean;
  children: ReactNode;
}) {
  return (
    <section className="border border-sic-border bg-sic-surface/30">
      <div className="border-b border-sic-border px-3 py-2">
        <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">{title}</p>
        <p className="text-xs text-sic-muted">{subtitle}</p>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 px-3 py-8 text-sm text-sic-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading…
        </div>
      ) : error ? (
        <p className={cn('px-3 py-6 text-sm', error === 'No data' ? 'text-sic-muted' : 'text-sic-danger')}>
          {error}
        </p>
      ) : empty ? (
        <p className="px-3 py-6 text-sm text-sic-muted">No rows</p>
      ) : (
        <div className="max-h-72 overflow-y-auto">{children}</div>
      )}
    </section>
  );
}
