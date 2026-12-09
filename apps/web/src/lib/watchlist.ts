const WATCHLIST_KEY = 'sic-watchlist-v1';

export type WatchlistItem = {
  id: string;
  kind: string;
  title: string;
  subtitle?: string;
  address?: string;
  chainId?: string;
  addedAt: number;
};

function readAll(): WatchlistItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchlistItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: WatchlistItem[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items.slice(0, 100)));
}

export function watchlistId(kind: string, address?: string, title?: string) {
  return `${kind}:${(address || title || 'item').toLowerCase()}`;
}

export function isWatchlisted(kind: string, address?: string, title?: string) {
  const id = watchlistId(kind, address, title);
  return readAll().some((item) => item.id === id);
}

export function toggleWatchlist(item: Omit<WatchlistItem, 'id' | 'addedAt'>): boolean {
  const id = watchlistId(item.kind, item.address, item.title);
  const all = readAll();
  const idx = all.findIndex((row) => row.id === id);
  if (idx >= 0) {
    all.splice(idx, 1);
    writeAll(all);
    return false;
  }
  all.unshift({ ...item, id, addedAt: Date.now() });
  writeAll(all);
  return true;
}

export function listWatchlist() {
  return readAll();
}
