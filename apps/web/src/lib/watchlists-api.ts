import { apiFetch } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  listWatchlist as listLocalWatchlist,
  isWatchlisted as isLocalWatchlisted,
  toggleWatchlist as toggleLocalWatchlist,
  type WatchlistItem as LocalWatchlistItem,
} from '@/lib/watchlist';

export type ServerWatchlistItem = {
  id: string;
  watchlistId: string;
  uniqueKey: string;
  kind: string;
  title: string;
  subtitle: string | null;
  address: string | null;
  chainId: string | null;
  createdAt: string;
  watchlist?: { id: string; name: string };
};

export type ServerWatchlist = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  _count: { items: number };
  items: ServerWatchlistItem[];
};

export type WatchlistInput = {
  kind: string;
  title: string;
  subtitle?: string;
  address?: string;
  chainId?: string;
};

function isLoggedIn() {
  return Boolean(getAccessToken());
}

export async function fetchWatchlists(): Promise<ServerWatchlist[]> {
  const response = await apiFetch('/watchlists');
  if (!response.ok) throw new Error(`Watchlists failed (${response.status})`);
  const json = (await response.json()) as { data: ServerWatchlist[] };
  return json.data ?? [];
}

export async function fetchWatchlistItems(): Promise<ServerWatchlistItem[]> {
  const response = await apiFetch('/watchlists/items');
  if (!response.ok) throw new Error(`Watchlist items failed (${response.status})`);
  const json = (await response.json()) as { data: ServerWatchlistItem[] };
  return json.data ?? [];
}

export async function fetchWatchlistCount(): Promise<number> {
  if (!isLoggedIn()) return listLocalWatchlist().length;
  const response = await apiFetch('/watchlists/count');
  if (!response.ok) throw new Error(`Watchlist count failed (${response.status})`);
  const json = (await response.json()) as { data: { count: number } };
  return json.data?.count ?? 0;
}

export async function checkWatchlisted(input: {
  kind: string;
  address?: string;
  title?: string;
}): Promise<boolean> {
  if (!isLoggedIn()) {
    return isLocalWatchlisted(input.kind, input.address, input.title);
  }
  const params = new URLSearchParams({ kind: input.kind });
  if (input.address) params.set('address', input.address);
  if (input.title) params.set('title', input.title);
  const response = await apiFetch(`/watchlists/status?${params.toString()}`);
  if (!response.ok) return false;
  const json = (await response.json()) as { data: { watchlisted: boolean } };
  return Boolean(json.data?.watchlisted);
}

export async function toggleWatchlistItem(input: WatchlistInput): Promise<boolean> {
  if (!isLoggedIn()) {
    return toggleLocalWatchlist(input);
  }

  const response = await apiFetch('/watchlists/toggle', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error(`Watchlist toggle failed (${response.status})`);
  const json = (await response.json()) as { data: { watchlisted: boolean } };
  return Boolean(json.data?.watchlisted);
}

export async function createWatchlist(name: string): Promise<ServerWatchlist> {
  const response = await apiFetch('/watchlists', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error(`Create watchlist failed (${response.status})`);
  const json = (await response.json()) as { data: ServerWatchlist };
  return json.data;
}

export async function deleteWatchlist(id: string): Promise<void> {
  const response = await apiFetch(`/watchlists/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Delete watchlist failed (${response.status})`);
}

export async function deleteWatchlistItem(watchlistId: string, itemId: string): Promise<void> {
  const response = await apiFetch(`/watchlists/${watchlistId}/items/${itemId}`, {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error(`Delete item failed (${response.status})`);
}

/** One-time migrate of localStorage items into the default server list. */
export async function migrateLocalWatchlistIfNeeded() {
  if (!isLoggedIn()) return;
  const local = listLocalWatchlist();
  if (!local.length) return;

  try {
    const serverItems = await fetchWatchlistItems();
    if (serverItems.length > 0) return;

    for (const item of local) {
      await toggleWatchlistItem({
        kind: item.kind,
        title: item.title,
        subtitle: item.subtitle,
        address: item.address,
        chainId: item.chainId,
      });
    }
  } catch {
    /* best effort */
  }
}

export function toLocalShape(item: ServerWatchlistItem): LocalWatchlistItem {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    subtitle: item.subtitle ?? undefined,
    address: item.address ?? undefined,
    chainId: item.chainId ?? undefined,
    addedAt: new Date(item.createdAt).getTime(),
  };
}
