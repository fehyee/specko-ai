import { defaultDateRange } from '@/components/entities/EntityDateRangeBar';
import { fetchWalletSection, formatUsd } from '@/lib/entities';

export type GraphHoverTrade = {
  id: string;
  sold: string;
  bought: string;
  usdLabel: string;
  whenLabel: string;
  whenMs: number;
};

type CacheEntry =
  | { status: 'ok'; trades: GraphHoverTrade[]; at: number }
  | { status: 'empty'; at: number }
  | { status: 'error'; message: string; at: number };

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();

const CACHE_TTL_MS = 5 * 60 * 1000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function extractRows(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) {
    return data.filter((row): row is Record<string, unknown> => !!asRecord(row));
  }
  const root = asRecord(data);
  if (!root) return [];
  for (const key of ['data', 'items', 'trades', 'results', 'rows']) {
    const nested = root[key];
    if (Array.isArray(nested)) {
      return nested.filter((row): row is Record<string, unknown> => !!asRecord(row));
    }
    const nestedRec = asRecord(nested);
    if (nestedRec && Array.isArray(nestedRec.data)) {
      return nestedRec.data.filter((row): row is Record<string, unknown> => !!asRecord(row));
    }
  }
  return [];
}

function formatWhen(iso: string | null): { label: string; ms: number } {
  if (!iso) return { label: '—', ms: 0 };
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { label: iso.slice(0, 16), ms: 0 };
  const delta = Date.now() - ms;
  if (delta < 60_000) return { label: 'just now', ms };
  if (delta < 3_600_000) return { label: `${Math.floor(delta / 60_000)}m ago`, ms };
  if (delta < 86_400_000) return { label: `${Math.floor(delta / 3_600_000)}h ago`, ms };
  if (delta < 7 * 86_400_000) return { label: `${Math.floor(delta / 86_400_000)}d ago`, ms };
  return { label: new Date(ms).toLocaleDateString(), ms };
}

function parseTrades(data: unknown): GraphHoverTrade[] {
  return extractRows(data)
    .slice(0, 8)
    .map((row, index) => {
      const sold = str(row.token_sold_symbol) ?? '—';
      const bought = str(row.token_bought_symbol) ?? '—';
      const usd = num(row.trade_value_usd ?? row.volume_usd ?? row.value_usd);
      const whenRaw = str(row.block_timestamp ?? row.timestamp ?? row.time ?? row.date);
      const when = formatWhen(whenRaw);
      const hash = str(row.transaction_hash) ?? str(row.tx_hash) ?? `${sold}-${bought}-${whenRaw}-${index}`;
      return {
        id: hash,
        sold,
        bought,
        usdLabel: formatUsd(usd),
        whenLabel: when.label,
        whenMs: when.ms,
      };
    });
}

function fresh(entry: CacheEntry | undefined): CacheEntry | null {
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) return null;
  return entry;
}

export async function loadWalletHoverTrades(
  chain: string,
  address: string,
): Promise<CacheEntry> {
  const key = `${chain.toLowerCase()}:${address.toLowerCase()}`;
  const hit = fresh(cache.get(key));
  if (hit) return hit;

  const pending = inflight.get(key);
  if (pending) return pending;

  const job = (async (): Promise<CacheEntry> => {
    try {
      const range = defaultDateRange(30);
      const section = await fetchWalletSection(chain, address, 'dex-trades', range);
      if (!section.ok) {
        const entry: CacheEntry = {
          status: 'error',
          message: section.error || 'Trade history unavailable',
          at: Date.now(),
        };
        cache.set(key, entry);
        return entry;
      }
      const trades = parseTrades(section.data);
      const entry: CacheEntry = trades.length
        ? { status: 'ok', trades, at: Date.now() }
        : { status: 'empty', at: Date.now() };
      cache.set(key, entry);
      return entry;
    } catch (error) {
      const entry: CacheEntry = {
        status: 'error',
        message: error instanceof Error ? error.message : 'Trade history failed',
        at: Date.now(),
      };
      cache.set(key, entry);
      return entry;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, job);
  return job;
}
