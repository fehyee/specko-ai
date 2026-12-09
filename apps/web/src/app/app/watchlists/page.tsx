'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { AppShell } from '@/components/layout/AppShell';
import {
  createWatchlist,
  deleteWatchlist,
  deleteWatchlistItem,
  fetchWatchlists,
  migrateLocalWatchlistIfNeeded,
  type ServerWatchlist,
} from '@/lib/watchlists-api';

export default function WatchlistsPage() {
  const [lists, setLists] = useState<ServerWatchlist[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    await migrateLocalWatchlistIfNeeded();
    const data = await fetchWatchlists();
    setLists(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await reload();
        if (!cancelled) setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load watchlists');
          setLists([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await createWatchlist(trimmed);
      setName('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create list');
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteList(id: string, listName: string) {
    if (listName === 'Default') return;
    setBusy(true);
    try {
      await deleteWatchlist(id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete list');
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteItem(watchlistId: string, itemId: string) {
    setBusy(true);
    try {
      await deleteWatchlistItem(watchlistId, itemId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove item');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div data-tour="watchlists-board" className="space-y-6">
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
              Watchlists
            </p>
            <h1 className="mt-2 font-display text-2xl tracking-wide text-sic-foreground">
              Tracked targets
            </h1>
            <p className="mt-1.5 text-sm text-sic-muted">
              Wallets, tokens, and contracts synced to your account.
            </p>
          </div>

          <form onSubmit={onCreate} className="flex items-center gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New list name"
              className="h-9 border border-sic-border bg-sic-surface/60 px-3 text-sm text-sic-foreground outline-none placeholder:text-sic-muted focus:border-sic-primary/50"
            />
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className={cn(
                'sic-btn-noise inline-flex h-9 items-center gap-1.5 bg-sic-primary px-3 text-sm font-medium text-sic-background',
                'disabled:opacity-50',
              )}
            >
              <span className="relative z-[1] inline-flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Create
              </span>
            </button>
          </form>
        </section>

        {error ? (
          <p className="border border-sic-danger/30 bg-sic-danger/5 px-3 py-2 text-sm text-sic-danger">
            {error}
          </p>
        ) : null}

        {!lists ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="h-40 animate-pulse border border-sic-border bg-sic-surface/40" />
            ))}
          </div>
        ) : lists.length === 0 ? (
          <section className="border border-dashed border-sic-border bg-sic-surface/20 px-5 py-10 text-center">
            <p className="text-sm text-sic-muted">No watchlists yet.</p>
          </section>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {lists.map((list) => (
              <section key={list.id} className="border border-sic-border bg-sic-surface/40">
                <div className="flex items-center justify-between gap-3 border-b border-sic-border px-4 py-3">
                  <div>
                    <h2 className="font-display text-sm tracking-wide text-sic-foreground">{list.name}</h2>
                    <p className="font-mono text-[10px] text-sic-muted">
                      {list._count.items} item{list._count.items === 1 ? '' : 's'}
                    </p>
                  </div>
                  {list.name !== 'Default' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteList(list.id, list.name)}
                      className="inline-flex h-8 w-8 items-center justify-center text-sic-muted hover:text-sic-danger"
                      aria-label={`Delete ${list.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <ul className="divide-y divide-sic-border">
                  {list.items.length === 0 ? (
                    <li className="px-4 py-6 text-sm text-sic-muted">Empty list</li>
                  ) : (
                    list.items.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/app/investigations?q=${encodeURIComponent(item.address || item.title)}`}
                            className="truncate text-sm text-sic-foreground hover:text-sic-primary"
                          >
                            {item.title}
                          </Link>
                          <p className="truncate font-mono text-[10px] text-sic-muted">
                            {item.kind}
                            {item.chainId ? ` · ${item.chainId}` : ''}
                            {item.address ? ` · ${item.address}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onDeleteItem(list.id, item.id)}
                          className="inline-flex h-8 w-8 items-center justify-center text-sic-muted hover:text-sic-danger"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
