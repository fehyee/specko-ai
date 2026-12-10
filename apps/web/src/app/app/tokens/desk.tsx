'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlignJustify,
  List,
  Loader2,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { PageLoader } from '@/components/ui/PageLoader';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { publicDataNote } from '@/lib/public-copy';
import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import { TokenLogo } from '@/components/tokens/TokenLogo';
import { chainLogoUrl, MOVERS_CHAINS } from '@/lib/chains';
import {
  fetchTokenScreener,
  formatPct,
  formatUsd,
  listRecentEntities,
  pushRecentEntity,
  shortAddress,
  type ScreenerRow,
} from '@/lib/entities';
import { resolveQuery } from '@/lib/search-resolve';
import {
  fetchWatchlistItems,
  type ServerWatchlistItem,
} from '@/lib/watchlists-api';

type Density = 'single' | 'multi';
type Category = 'trending' | 'top' | 'gainers' | 'new';

/** CoinGecko / screener feeds can repeat the same mint; keep first occurrence. */
function uniqueScreenerRows(rows: ScreenerRow[]): ScreenerRow[] {
  const seen = new Set<string>();
  const out: ScreenerRow[] = [];
  for (const row of rows) {
    const key = `${row.chain}:${row.address}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

const SCREENER_CHAINS = [
  'robinhood',
  'solana',
  'ethereum',
  'base',
  'bsc',
] as const;

const TIMEFRAMES = ['5m', '1h', '6h', '24h'] as const;

const CHANGE_COLS = [
  { id: '5m' as const, label: '5M', pick: (r: ScreenerRow) => r.priceChangePct5m ?? null },
  { id: '1h' as const, label: '1H', pick: (r: ScreenerRow) => r.priceChangePct1h ?? null },
  { id: '6h' as const, label: '6H', pick: (r: ScreenerRow) => r.priceChangePct6h ?? null },
  { id: '24h' as const, label: '24H', pick: (r: ScreenerRow) => r.priceChangePct24h ?? null },
];

const CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: 'trending', label: 'Trending' },
  { id: 'top', label: 'Top' },
  { id: 'gainers', label: 'Gainers' },
  { id: 'new', label: 'New pairs' },
];

const DENSITY_KEY = 'sic.tokens.density';

function chainName(id: string) {
  return MOVERS_CHAINS.find((c) => c.id === id)?.name ?? id;
}

function signedTone(value: number | null) {
  if (value == null || !Number.isFinite(value) || value === 0) return 'text-sic-muted';
  return value > 0 ? 'text-emerald-400' : 'text-red-400';
}

function formatAge(days: number | null) {
  if (days == null || !Number.isFinite(days) || days < 0) return '—';
  // Guard: days-since-epoch (~20k) used to render as "~56y".
  if (days > 365 * 20) return '—';
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 24 * 60))}m`;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

type DevRecord = NonNullable<ScreenerRow['devRecord']>;

const DEV_RECORD_META: Record<
  DevRecord,
  { label: string; title: string; dot: string; tag: string }
> = {
  clean: {
    label: 'Clean',
    title: 'Clean record — 0 rugs, ≥50% graduation',
    dot: 'bg-emerald-400',
    tag: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  },
  mixed: {
    label: 'Mixed',
    title: 'Mixed / high risk — dumps or weak graduation',
    dot: 'bg-orange-400',
    tag: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
  },
  serial: {
    label: 'Serial',
    title: 'Serial rugger — >70% tokens dumped under $10k',
    dot: 'bg-red-500',
    tag: 'border-red-500/40 bg-red-500/10 text-red-300',
  },
  fresh: {
    label: 'Fresh',
    title: 'Fresh wallet / unknown — little deploy history',
    dot: 'bg-zinc-400',
    tag: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300',
  },
};

function DevTrackCell({ row }: { row: ScreenerRow }) {
  const record = row.devRecord ?? null;
  const meta = record ? DEV_RECORD_META[record] : null;
  const rug = Math.max(0, row.devSegmentRug ?? row.rugRatio ?? 0);
  const grad = Math.max(0, row.devSegmentGraduated ?? 0);
  const dead = Math.max(0, row.devSegmentDead ?? Math.max(0, 1 - rug - grad));
  const total = rug + grad + dead || 1;
  const stats =
    row.devCreatedCount != null
      ? `${row.devGraduatedCount ?? 0}/${row.devCreatedCount} grad` +
        (row.devGraduationRate != null
          ? ` · ${(row.devGraduationRate * 100).toFixed(0)}%`
          : '')
      : row.rugRatio != null
        ? `rug ${(row.rugRatio * 100).toFixed(0)}%`
        : null;

  return (
    <div className="inline-flex min-w-[7.5rem] flex-col items-end gap-1" title={meta?.title}>
      {meta ? (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
            meta.tag,
          )}
        >
          <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} />
          {meta.label}
        </span>
      ) : (
        <span className="text-sic-muted">—</span>
      )}
      <div
        className="flex h-1.5 w-full max-w-[7.5rem] overflow-hidden rounded-full bg-zinc-700/80"
        title="Rug / graduated / dead-curve mix"
      >
        <span className="h-full bg-red-500" style={{ width: `${(rug / total) * 100}%` }} />
        <span
          className="h-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.45)]"
          style={{ width: `${(grad / total) * 100}%` }}
        />
        <span className="h-full bg-zinc-500" style={{ width: `${(dead / total) * 100}%` }} />
      </div>
      {stats ? <span className="font-mono text-[9px] text-sic-muted">{stats}</span> : null}
    </div>
  );
}

function riskFlags(row: ScreenerRow): string[] {
  const flags: string[] = [];
  if (row.isHoneypot) flags.push('HP');
  if (row.isWashTrading) flags.push('WASH');
  if (row.rugRatio != null && row.rugRatio > 0.3) flags.push('RUG');
  if (row.renounced === false) flags.push('MINT');
  return flags;
}

function mcapClass() {
  return 'text-sky-300';
}

function categoryConfig(category: Category): {
  traderType: string;
  orderBy: string;
  orderDirection: 'ASC' | 'DESC';
} {
  switch (category) {
    case 'top':
      return { traderType: 'all', orderBy: 'market_cap_usd', orderDirection: 'DESC' };
    case 'gainers':
      return { traderType: 'all', orderBy: 'price_change', orderDirection: 'DESC' };
    case 'new':
      return { traderType: 'all', orderBy: 'token_age_days', orderDirection: 'ASC' };
    case 'trending':
    default:
      // Nansen traderType is all|sm|whale|public_figure — "trending" is not valid and
      // shrinks the board (~15 rows). Use all + volume for a full page (~30).
      return { traderType: 'all', orderBy: 'volume', orderDirection: 'DESC' };
  }
}

function readDensity(): Density {
  if (typeof window === 'undefined') return 'multi';
  const raw = window.localStorage.getItem(DENSITY_KEY);
  return raw === 'single' ? 'single' : 'multi';
}

export function TokensDesk() {
  const router = useRouter();
  const [chains, setChains] = useState<string[]>(['solana']);
  const [timeframe, setTimeframe] = useState<string>('24h');
  const [category, setCategory] = useState<Category>('trending');
  const [density, setDensity] = useState<Density>('multi');
  const [includeStablecoins, setIncludeStablecoins] = useState(false);
  const [items, setItems] = useState<ScreenerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [watched, setWatched] = useState<ServerWatchlistItem[]>([]);
  const [recent, setRecent] = useState(() => listRecentEntities('token'));

  useEffect(() => {
    setDensity(readDensity());
  }, []);

  function setDensityPersist(next: Density) {
    setDensity(next);
    try {
      window.localStorage.setItem(DENSITY_KEY, next);
    } catch {
      /* ignore */
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const cfg = categoryConfig(category);
    try {
      const data = await fetchTokenScreener({
        chains,
        timeframe,
        traderType: cfg.traderType,
        includeStablecoins,
        orderBy: cfg.orderBy,
        orderDirection: cfg.orderDirection,
        limit: 30,
        page: 1,
      });
      if (!data.ok) {
        setItems([]);
        setError(publicDataNote(data.error, 'Screener unavailable'));
      } else {
        setItems(uniqueScreenerRows(data.items));
        setNote(data.note ?? null);
      }
    } catch (err) {
      setItems([]);
      setError(publicDataNote(err instanceof Error ? err.message : 'Screener failed', 'Screener failed'));
    } finally {
      setLoading(false);
    }
  }, [chains, timeframe, category, includeStablecoins]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetchWatchlistItems()
      .then((rows) => setWatched(rows.filter((row) => row.kind === 'token' && row.address)))
      .catch(() => setWatched([]));
    setRecent(listRecentEntities('token'));
  }, []);

  function toggleChain(chain: string) {
    setChains((prev) => {
      if (prev.includes(chain)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== chain);
      }
      if (prev.length >= 5) return prev;
      return [...prev, chain];
    });
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q || searchBusy) return;
    setSearchBusy(true);
    setError(null);
    try {
      const resolution = await resolveQuery({
        query: q,
        selectedChain: chains.length === 1 ? chains[0] : undefined,
      });
      const entity =
        resolution.resolved ??
        resolution.candidates.find((c) => c.type === 'token') ??
        resolution.candidates[0];
      if (!entity?.address) {
        setError('No token match for that query');
        return;
      }
      const chainId = (entity.chainId || entity.chain || chains[0] || 'ethereum').toLowerCase();
      pushRecentEntity({
        kind: 'token',
        chain: chainId,
        address: entity.address,
        label: entity.symbol || entity.name || shortAddress(entity.address),
      });
      router.push(
        `/app/tokens/${encodeURIComponent(chainId)}/${encodeURIComponent(entity.address)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearchBusy(false);
    }
  }

  function openToken(row: ScreenerRow) {
    pushRecentEntity({
      kind: 'token',
      chain: row.chain,
      address: row.address,
      label: row.symbol,
    });
    router.push(
      `/app/tokens/${encodeURIComponent(row.chain)}/${encodeURIComponent(row.address)}`,
    );
  }

  const pulse = useMemo(() => {
    const volume = items.reduce((sum, row) => sum + (row.volumeUsd ?? 0), 0);
    const traders = items.reduce((sum, row) => sum + (row.traders ?? 0), 0);
    return { volume, traders, count: items.length };
  }, [items]);

  /** Only render optional columns when at least one row has a value. */
  const cols = useMemo(() => {
    const any = (pick: (r: ScreenerRow) => unknown) =>
      items.some((row) => {
        const v = pick(row);
        return v != null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v));
      });
    return {
      buyVolume: any((r) => r.buyVolumeUsd),
      sellVolume: any((r) => r.sellVolumeUsd),
      netflow: any((r) => r.netflowUsd),
      traders: any((r) => r.traders),
      buyers: any((r) => r.buyers),
      sellers: any((r) => r.sellers),
      swaps: any((r) => r.swaps),
      buys: any((r) => r.buys),
      sells: any((r) => r.sells),
      holders: any((r) => r.holders),
      whales: any((r) => r.whaleCount),
      smart: any((r) => r.smartMoneyCount ?? r.kolCount ?? r.specialEntityCount),
      multiChange: any(
        (r) =>
          r.priceChangePct5m ?? r.priceChangePct1h ?? r.priceChangePct6h ?? r.priceChangePct24h,
      ),
      risk: any((r) => riskFlags(r).length || null),
      dev: any((r) => r.devRecord),
      fdv: any((r) => r.fdvUsd),
    };
  }, [items]);

  const colCount =
    8 + // # Token Mcap Price Age Volume Change Liq
    Number(cols.buyVolume) +
    Number(cols.sellVolume) +
    Number(cols.netflow) +
    Number(cols.traders) +
    Number(cols.buyers) +
    Number(cols.sellers) +
    Number(cols.swaps) +
    Number(cols.buys) +
    Number(cols.sells) +
    Number(cols.holders) +
    Number(cols.whales) +
    Number(cols.smart) +
    Number(cols.dev) +
    Number(cols.fdv) +
    Number(cols.risk) +
    (cols.multiChange ? CHANGE_COLS.length - 1 : 0);

  const multi = density === 'multi';

  return (
      <div className="flex min-h-0 flex-col gap-3">
        {/* Pulse strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-sic-border/80 bg-sic-surface/50 px-3 py-2 font-mono text-[10px] font-semibold tracking-wide text-sic-muted uppercase">
          <span className="font-bold">
            Listed{' '}
            <span className="text-sic-foreground">{pulse.count || '—'}</span>
          </span>
          <span className="font-bold">
            Window vol{' '}
            <span className={mcapClass()}>{formatUsd(pulse.volume || null)}</span>
          </span>
          {cols.traders ? (
            <span>
              Traders{' '}
              <span className="text-sic-foreground">
                {pulse.traders ? pulse.traders.toLocaleString() : '—'}
              </span>
            </span>
          ) : null}
        </div>

        {/* Toolbar */}
        <section className="rounded-2xl border border-sic-border/80 bg-sic-surface/40">
          <div className="flex flex-col gap-3 border-b border-sic-border/80 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="mr-1 flex overflow-hidden rounded-lg border border-sic-border">
                <button
                  type="button"
                  title="Single-line"
                  onClick={() => setDensityPersist('single')}
                  className={cn(
                    'px-2 py-1.5 text-sic-muted hover:text-sic-foreground',
                    density === 'single' && 'bg-sic-primary/15 text-sic-primary',
                  )}
                >
                  <AlignJustify className="size-3.5" />
                </button>
                <button
                  type="button"
                  title="Multi-line"
                  onClick={() => setDensityPersist('multi')}
                  className={cn(
                    'border-l border-sic-border px-2 py-1.5 text-sic-muted hover:text-sic-foreground',
                    density === 'multi' && 'bg-sic-primary/15 text-sic-primary',
                  )}
                >
                  <List className="size-3.5" />
                </button>
              </div>

              {TIMEFRAMES.map((tf) => {
                const on = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1 font-mono text-[10px] tracking-wide uppercase',
                      on
                        ? 'border-sic-primary/50 bg-sic-primary/10 text-sic-primary'
                        : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                    )}
                  >
                    {tf}
                  </button>
                );
              })}

              <span className="mx-1 hidden h-4 w-px bg-sic-border sm:inline-block" />

              {CATEGORIES.map((cat) => {
                const on = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1 font-mono text-[10px] tracking-wide uppercase',
                      on
                        ? 'border-sic-primary/50 bg-sic-primary/10 text-sic-primary'
                        : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                    )}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-sic-muted">
                <input
                  type="checkbox"
                  checked={includeStablecoins}
                  onChange={(e) => setIncludeStablecoins(e.target.checked)}
                  className="accent-[var(--sic-primary,#bdff00)]"
                />
                Stables
              </label>
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 border border-sic-border px-2.5 py-1 font-mono text-[10px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <RefreshCw className="size-3" />
                )}
                Refresh
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 px-3 py-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              {SCREENER_CHAINS.map((chain) => {
                const on = chains.includes(chain);
                return (
                  <button
                    key={chain}
                    type="button"
                    title={chainName(chain)}
                    onClick={() => toggleChain(chain)}
                    className={cn(
                      'inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] uppercase tracking-wide',
                      on
                        ? 'border-sic-primary/50 bg-sic-primary/10 text-sic-primary'
                        : 'border-sic-border text-sic-muted opacity-70 hover:opacity-100',
                    )}
                  >
                    <Image
                      src={chainLogoUrl(chain)}
                      alt=""
                      width={14}
                      height={14}
                      className="size-3.5 rounded-full"
                      unoptimized
                    />
                    <span className="hidden sm:inline">{chain}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={onSearch} className="flex min-w-0 flex-1 gap-2">
              <div className="flex min-w-0 flex-1 items-center border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
                <Search className="ml-2.5 size-3.5 shrink-0 text-sic-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ticker or address…"
                  className="min-w-0 flex-1 bg-transparent py-1.5 pr-1 pl-2 text-sm text-sic-foreground outline-none"
                />
                <SearchFieldActions value={query} onValueChange={setQuery} />
              </div>
              <button
                type="submit"
                disabled={searchBusy || !query.trim()}
                className="border border-sic-primary/40 bg-sic-primary/10 px-3 py-1.5 font-mono text-[10px] uppercase text-sic-primary disabled:opacity-50"
              >
                {searchBusy ? '…' : 'Open'}
              </button>
            </form>
          </div>

          {(watched.length > 0 || recent.length > 0) && (
            <div className="flex flex-wrap gap-1.5 border-t border-sic-border px-3 py-2">
              {watched.slice(0, 8).map((item) => (
                <Link
                  key={item.id}
                  href={`/app/tokens/${encodeURIComponent(item.chainId || 'ethereum')}/${encodeURIComponent(item.address!)}`}
                  className="inline-flex items-center gap-1 border border-sic-border/80 px-2 py-0.5 font-mono text-[10px] text-sic-muted hover:text-sic-primary"
                >
                  <Star className="size-2.5 fill-current" />
                  {item.title}
                </Link>
              ))}
              {recent.slice(0, 6).map((item) => (
                <Link
                  key={`${item.chain}:${item.address}`}
                  href={`/app/tokens/${encodeURIComponent(item.chain)}/${encodeURIComponent(item.address)}`}
                  className="border border-sic-border/50 px-2 py-0.5 font-mono text-[10px] text-sic-muted hover:text-sic-foreground"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </section>

        {error ? (
          <p
            className={
              error === 'No data'
                ? 'px-1 py-1 text-sm text-sic-muted'
                : 'border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300'
            }
          >
            {error}
          </p>
        ) : null}

        {/* Screener table — Token stays pinned; metrics scroll horizontally */}
        <section className="overflow-hidden rounded-2xl border border-sic-border/80 bg-sic-background/40">
          <div className="overflow-x-auto overscroll-x-contain">
            <table
              className={cn(
                'w-full border-collapse text-left text-sm',
                cols.multiChange || cols.smart || cols.dev ? 'min-w-[1200px]' : 'min-w-[920px]',
              )}
            >
              <thead className="sticky top-0 z-[3] border-b border-sic-border bg-sic-surface font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                <tr>
                  <th
                    className={cn(
                      'sticky left-0 z-[4] hidden w-10 bg-sic-surface px-2 py-2 text-center sm:table-cell',
                    )}
                  >
                    #
                  </th>
                  <th
                    className={cn(
                      'sticky left-0 z-[4] min-w-[9.5rem] bg-sic-surface px-2 py-2 sm:left-10 sm:min-w-[220px]',
                      'shadow-[6px_0_10px_-6px_rgba(0,0,0,0.65)]',
                    )}
                  >
                    Token
                  </th>
                  <th className="px-2 py-2 text-right">Mcap</th>
                  <th className="px-2 py-2 text-right">Price</th>
                  <th className="px-2 py-2 text-right">Age</th>
                  <th className="px-2 py-2 text-right">Volume</th>
                  {cols.buyVolume ? <th className="px-2 py-2 text-right">Buy vol</th> : null}
                  {cols.sellVolume ? <th className="px-2 py-2 text-right">Sell vol</th> : null}
                  {cols.traders ? <th className="px-2 py-2 text-right">Traders</th> : null}
                  {cols.buyers ? <th className="px-2 py-2 text-right">Buyers</th> : null}
                  {cols.sellers ? <th className="px-2 py-2 text-right">Sellers</th> : null}
                  {cols.swaps ? <th className="px-2 py-2 text-right">Txns</th> : null}
                  {cols.buys ? <th className="px-2 py-2 text-right">Buys</th> : null}
                  {cols.sells ? <th className="px-2 py-2 text-right">Sells</th> : null}
                  {cols.holders ? <th className="px-2 py-2 text-right">Holders</th> : null}
                  {cols.whales ? <th className="px-2 py-2 text-right">Whales</th> : null}
                  {cols.smart ? (
                    <th className="px-2 py-2 text-right" title="Smart money · KOL · special entities">
                      Smart
                    </th>
                  ) : null}
                  {cols.dev ? <th className="px-2 py-2 text-right">Dev</th> : null}
                  {cols.multiChange ? (
                    CHANGE_COLS.map((col) => (
                      <th key={col.id} className="px-1.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setTimeframe(col.id)}
                          className={cn(
                            'hover:text-sic-foreground',
                            timeframe === col.id && 'text-sic-primary',
                          )}
                        >
                          {col.label}
                        </button>
                      </th>
                    ))
                  ) : (
                    <th className="px-2 py-2 text-right">
                      Change ({timeframe.toUpperCase()})
                    </th>
                  )}
                  <th className="px-2 py-2 text-right">Liq</th>
                  {cols.fdv ? <th className="px-2 py-2 text-right">FDV</th> : null}
                  {cols.netflow ? <th className="px-2 py-2 text-right">Netflow</th> : null}
                  {cols.risk ? <th className="px-2 py-2 text-right">Risk</th> : null}
                </tr>
              </thead>
              <tbody>
                {loading && items.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="px-3 py-10 text-center">
                      <PageLoader fullScreen={false} label="Loading tokens" size={72} className="mx-auto" />
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="px-3 py-16 text-center text-sic-muted">
                      No tokens matched these filters.
                    </td>
                  </tr>
                ) : (
                  items.map((row, index) => {
                    const flags = riskFlags(row);
                    const cellPad = multi ? 'py-3' : 'py-1.5';
                    return (
                      <tr
                        key={`${row.chain}:${row.address}:${index}`}
                        className={cn(
                          'group cursor-pointer border-b border-sic-border/50 transition-colors hover:bg-sic-primary/[0.04]',
                          multi ? 'align-top' : 'align-middle',
                        )}
                        onClick={() => openToken(row)}
                      >
                        <td
                          className={cn(
                            'sticky left-0 z-[2] hidden bg-sic-background px-2 text-center font-mono text-[11px] text-sic-muted group-hover:bg-sic-surface sm:table-cell',
                            cellPad,
                          )}
                        >
                          {index + 1}
                        </td>
                        <td
                          className={cn(
                            'sticky left-0 z-[2] bg-sic-background px-2 shadow-[6px_0_10px_-6px_rgba(0,0,0,0.65)] group-hover:bg-sic-surface sm:left-10',
                            multi ? 'py-2.5' : 'py-1.5',
                          )}
                        >
                          <TokenChartAnchor
                            token={{
                              chain: row.chain,
                              address: row.address,
                              symbol: row.symbol,
                            }}
                            className="block min-w-0"
                          >
                            {multi ? (
                              <div className="flex items-start gap-2.5">
                                <div className="relative mt-0.5 shrink-0">
                                  <TokenLogo
                                    chain={row.chain}
                                    address={row.address}
                                    symbol={row.symbol}
                                    logoUrl={row.logoUrl}
                                    size={36}
                                    rounded="full"
                                  />
                                  <Image
                                    src={chainLogoUrl(row.chain)}
                                    alt=""
                                    width={14}
                                    height={14}
                                    className="absolute -right-1 -bottom-1 size-3.5 rounded-full border border-sic-background bg-sic-background"
                                    unoptimized
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-sic-foreground">
                                    {row.symbol || shortAddress(row.address, 4)}
                                  </p>
                                  <div className="mt-0.5 flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1.5">
                                    <p className="truncate font-mono text-[10px] text-sic-muted">
                                      {chainName(row.chain)}
                                      {row.exchange ? ` · ${row.exchange}` : ''}
                                    </p>
                                    <span
                                      className="hidden font-mono text-[10px] text-sic-muted/50 sm:inline"
                                      aria-hidden
                                    >
                                      ·
                                    </span>
                                    <span className="inline-flex min-w-0 items-center gap-1 font-mono text-[10px] text-sic-muted">
                                      <span className="truncate">
                                        {shortAddress(row.address, 4)}
                                      </span>
                                      <CopyAddressButton
                                        address={row.address}
                                        size="sm"
                                        className="h-4 w-4 border-0"
                                      />
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="flex min-w-0 items-center gap-2">
                                <TokenLogo
                                  chain={row.chain}
                                  address={row.address}
                                  symbol={row.symbol}
                                  logoUrl={row.logoUrl}
                                  size={16}
                                />
                                <span className="truncate font-medium text-sic-foreground">
                                  {row.symbol || shortAddress(row.address, 4)}
                                </span>
                                <span className="hidden truncate font-mono text-[10px] text-sic-muted lg:inline">
                                  {shortAddress(row.address, 3)}
                                </span>
                              </div>
                            )}
                          </TokenChartAnchor>
                        </td>
                        <td className={cn('px-2 text-right font-mono text-xs', mcapClass(), cellPad)}>
                          {formatUsd(row.marketCapUsd)}
                        </td>
                        <td
                          className={cn(
                            'px-2 text-right font-mono text-xs text-sic-foreground',
                            cellPad,
                          )}
                        >
                          {formatUsd(row.priceUsd, 4)}
                        </td>
                        <td
                          className={cn(
                            'px-2 text-right font-mono text-xs text-emerald-400/90',
                            cellPad,
                          )}
                        >
                          {formatAge(row.tokenAgeDays)}
                        </td>
                        <td
                          className={cn(
                            'px-2 text-right font-mono text-xs text-sic-foreground',
                            cellPad,
                          )}
                        >
                          {formatUsd(row.volumeUsd)}
                        </td>
                        {cols.buyVolume ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-emerald-400/80',
                              cellPad,
                            )}
                          >
                            {formatUsd(row.buyVolumeUsd)}
                          </td>
                        ) : null}
                        {cols.sellVolume ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-red-400/80',
                              cellPad,
                            )}
                          >
                            {formatUsd(row.sellVolumeUsd)}
                          </td>
                        ) : null}
                        {cols.traders ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-sic-muted',
                              cellPad,
                            )}
                          >
                            {row.traders != null ? row.traders.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.buyers ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-emerald-400/80',
                              cellPad,
                            )}
                          >
                            {row.buyers != null ? row.buyers.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.sellers ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-red-400/80',
                              cellPad,
                            )}
                          >
                            {row.sellers != null ? row.sellers.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.swaps ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-sic-foreground',
                              cellPad,
                            )}
                          >
                            {row.swaps != null ? row.swaps.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.buys ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-emerald-400/80',
                              cellPad,
                            )}
                          >
                            {row.buys != null ? row.buys.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.sells ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-red-400/80',
                              cellPad,
                            )}
                          >
                            {row.sells != null ? row.sells.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.holders ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-sic-muted',
                              cellPad,
                            )}
                          >
                            {row.holders != null ? row.holders.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.whales ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-sky-300',
                              cellPad,
                            )}
                          >
                            {row.whaleCount != null ? row.whaleCount.toLocaleString() : '—'}
                          </td>
                        ) : null}
                        {cols.smart ? (
                          <td className={cn('px-2 text-right font-mono text-[11px]', cellPad)}>
                            <div className="flex flex-col items-end gap-0.5 leading-tight">
                              <span className="text-sic-primary">
                                SM{' '}
                                {row.smartMoneyCount != null
                                  ? row.smartMoneyCount.toLocaleString()
                                  : '—'}
                              </span>
                              <span className="text-amber-300/90">
                                KOL {row.kolCount != null ? row.kolCount.toLocaleString() : '—'}
                              </span>
                            </div>
                          </td>
                        ) : null}
                        {cols.dev ? (
                          <td className={cn('px-2 text-right', cellPad)}>
                            <DevTrackCell row={row} />
                          </td>
                        ) : null}
                        {cols.multiChange ? (
                          CHANGE_COLS.map((col) => {
                            const value =
                              col.pick(row) ??
                              (timeframe === col.id ? row.priceChangePct : null);
                            return (
                              <td
                                key={col.id}
                                className={cn(
                                  'px-1.5 text-right font-mono text-xs',
                                  cellPad,
                                  signedTone(value),
                                )}
                              >
                                {formatPct(value)}
                              </td>
                            );
                          })
                        ) : (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs',
                              cellPad,
                              signedTone(row.priceChangePct),
                            )}
                          >
                            {formatPct(row.priceChangePct)}
                          </td>
                        )}
                        <td
                          className={cn(
                            'px-2 text-right font-mono text-xs text-sic-foreground',
                            cellPad,
                          )}
                        >
                          {formatUsd(row.liquidityUsd)}
                        </td>
                        {cols.fdv ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs text-sic-muted',
                              cellPad,
                            )}
                          >
                            {formatUsd(row.fdvUsd)}
                          </td>
                        ) : null}
                        {cols.netflow ? (
                          <td
                            className={cn(
                              'px-2 text-right font-mono text-xs',
                              cellPad,
                              signedTone(row.netflowUsd),
                            )}
                          >
                            {formatUsd(row.netflowUsd)}
                          </td>
                        ) : null}
                        {cols.risk ? (
                          <td className={cn('px-2 text-right font-mono text-[10px]', cellPad)}>
                            {flags.length ? (
                              <span className="text-red-400">{flags.join(' · ')}</span>
                            ) : (
                              <span className="text-sic-muted">—</span>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="font-mono text-[10px] text-sic-muted">
          {note ? publicDataNote(note, '') : 'Empty fields are omitted from the table.'}
        </p>
      </div>
  );
}
