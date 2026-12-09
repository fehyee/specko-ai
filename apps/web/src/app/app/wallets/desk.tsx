'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Search } from 'lucide-react';

import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { SicSelect } from '@/components/ui/SicSelect';
import {
  listRecentEntities,
  pushRecentEntity,
  shortAddress,
} from '@/lib/entities';
import {
  EVM_CHAIN_PICKER,
  buildEvmChainResolution,
  chainDisplayName,
  entityTypeLabel,
  looksLikeEvmAddress,
  parseExplicitChainHint,
} from '@/lib/evm-chain-gate';
import {
  formatUsdCompact,
  resolveQuery,
  type ResolveCandidate,
  type ResolveResult,
} from '@/lib/search-resolve';
import {
  fetchWatchlistItems,
  type ServerWatchlistItem,
} from '@/lib/watchlists-api';

const CHAIN_OPTIONS = [
  { value: '', label: 'Ask me (EVM is multi-chain)' },
  { value: 'robinhood', label: 'Robinhood' },
  { value: 'solana', label: 'Solana' },
  ...EVM_CHAIN_PICKER.filter((c) => c.id !== 'robinhood').map((c) => ({
    value: c.id,
    label: c.name,
  })),
];

function candidateChainId(c: ResolveCandidate) {
  return (c.chainId || '').trim().toLowerCase();
}

export function WalletsDesk() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState('');
  const [preferredChain, setPreferredChain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ResolveResult | null>(null);
  const [watched, setWatched] = useState<ServerWatchlistItem[]>([]);
  const [recent, setRecent] = useState(() => listRecentEntities('wallet'));
  const [urlBootstrapped, setUrlBootstrapped] = useState(false);

  const pendingWallets = useMemo(
    () => (pending?.candidates ?? []).filter((c) => c.type === 'wallet' || c.type === 'ens'),
    [pending],
  );

  useEffect(() => {
    void fetchWatchlistItems()
      .then((rows) =>
        setWatched(
          rows.filter(
            (row) => (row.kind === 'wallet' || row.kind === 'address') && row.address,
          ),
        ),
      )
      .catch(() => setWatched([]));
    setRecent(listRecentEntities('wallet'));
  }, []);

  // Deep-link: /app/wallets?address=0x… or ?q=…
  useEffect(() => {
    if (urlBootstrapped) return;
    const address = searchParams.get('address')?.trim() || '';
    const q = searchParams.get('q')?.trim() || '';
    const seed = address || q;
    if (!seed) {
      setUrlBootstrapped(true);
      return;
    }
    setUrlBootstrapped(true);
    setQuery(seed);
    void openWallet(seed, preferredChain);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot from URL
  }, [searchParams, urlBootstrapped]);

  function goToWallet(chainId: string, address: string, label?: string) {
    const chain = chainId.trim().toLowerCase() || 'ethereum';
    pushRecentEntity({
      kind: 'wallet',
      chain,
      address,
      label: label || shortAddress(address),
    });
    router.push(
      `/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`,
    );
  }

  async function openWallet(rawQuery: string, chainContext: string) {
    const q = rawQuery.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    setPending(null);

    try {
      const hint =
        chainContext ||
        parseExplicitChainHint(q)?.chainId ||
        undefined;

      // Bare EVM address with no chain context → force multi-chain picker
      if (looksLikeEvmAddress(q) && !hint) {
        setPending(buildEvmChainResolution(q, q));
        return;
      }

      const resolution = await resolveQuery({
        query: q,
        selectedChain: hint,
        selectedType: hint ? 'wallet' : undefined,
      });

      if (resolution.requiresUserSelection && resolution.candidates.length > 0) {
        const wallets = resolution.candidates.filter(
          (c) => c.type === 'wallet' || c.type === 'ens',
        );
        setPending({
          ...resolution,
          candidates: wallets.length > 0 ? wallets : resolution.candidates,
        });
        return;
      }

      const entity =
        resolution.resolved ??
        resolution.candidates.find((c) => c.type === 'wallet' || c.type === 'ens') ??
        resolution.candidates[0];

      if (!entity?.address) {
        setError('No wallet match for that query');
        return;
      }

      const chainId = candidateChainId(entity);
      if (looksLikeEvmAddress(entity.address) && !chainId) {
        setPending(buildEvmChainResolution(q, entity.address));
        return;
      }

      goToWallet(chainId || hint || 'solana', entity.address, entity.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    await openWallet(query, preferredChain);
  }

  function onPickCandidate(candidate: ResolveCandidate) {
    const chainId = candidateChainId(candidate);
    if (!candidate.address || !chainId) {
      setError('Could not open that selection');
      return;
    }
    if (candidate.type === 'token') {
      router.push(
        `/app/tokens/${encodeURIComponent(chainId)}/${encodeURIComponent(candidate.address)}`,
      );
      return;
    }
    setPending(null);
    goToWallet(chainId, candidate.address, candidate.name);
  }

  return (
    <div className="space-y-5">
      <section className="border border-sic-border bg-sic-surface/40 px-4 py-5 sm:px-5">
        <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
          Wallet lookup
        </p>
        <h1 className="mt-1 font-display text-xl tracking-wide text-sic-foreground">
          Open a wallet profile
        </h1>
        <p className="mt-1 max-w-xl text-sm text-sic-muted">
          Same 0x address can be live on every EVM chain — pick a chain (or leave as Ask me)
          so we don’t assume Ethereum.
        </p>

        <form onSubmit={onSearch} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
              <Search className="ml-3 size-3.5 shrink-0 text-sic-muted" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPending(null);
                }}
                placeholder="0x… or vitalik.eth"
                className="min-w-0 flex-1 bg-transparent py-2.5 pr-1 pl-2 text-sm text-sic-foreground outline-none"
              />
              <SearchFieldActions
                value={query}
                onValueChange={(next) => {
                  setQuery(next);
                  setPending(null);
                }}
              />
            </div>
            <SicSelect
              aria-label="Chain context"
              value={preferredChain}
              onChange={setPreferredChain}
              options={CHAIN_OPTIONS}
              className="sm:w-56"
              buttonClassName="w-full border border-sic-border bg-sic-background py-2.5 text-left text-sm"
            />
            <button
              type="submit"
              disabled={busy || !query.trim()}
              className="inline-flex items-center justify-center gap-2 border border-sic-primary/40 bg-sic-primary/10 px-4 py-2 font-mono text-[11px] uppercase text-sic-primary disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Open
            </button>
          </div>
        </form>

        {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}

        {pending ? (
          <div className="mt-4 border border-sic-primary/30 bg-sic-primary-muted/20 px-3 py-3">
            <p className="font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase">
              {pendingWallets.length > 0 &&
              pending.candidates.every((c) => c.type === 'wallet' || c.type === 'ens')
                ? 'Select chain'
                : 'Select what this address is'}
            </p>
            <p className="mt-1 text-sm text-sic-foreground">
              This address can live on multiple chains. Pick one — we won’t guess.{' '}
              <span className="font-mono text-sic-primary">“{pending.query}”</span>
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {pending.candidates.map((candidate) => {
                const mcap = formatUsdCompact(candidate.marketCapUsd);
                const liq = formatUsdCompact(candidate.liquidityUsd);
                const chainId = candidateChainId(candidate);
                return (
                  <li key={`${candidate.type}-${chainId}-${candidate.address}`}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPickCandidate(candidate)}
                      className="flex w-full items-center justify-between gap-3 border border-sic-border bg-sic-background/60 px-3 py-2.5 text-left transition-colors hover:border-sic-primary/40 hover:bg-sic-primary-muted/30 disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-sic-foreground">
                          <span className="font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                            {entityTypeLabel(candidate.type)}
                          </span>
                          <span className="mx-1.5 text-sic-muted">·</span>
                          {candidate.chain || chainDisplayName(chainId)}
                          {candidate.symbol ? (
                            <span className="ml-2 font-mono text-xs text-sic-muted">
                              {candidate.symbol}
                            </span>
                          ) : null}
                        </p>
                        {candidate.reason ? (
                          <p className="mt-0.5 text-xs text-sic-muted">{candidate.reason}</p>
                        ) : null}
                        <p className="mt-1 truncate font-mono text-[10px] text-sic-muted">
                          {shortAddress(candidate.address, 6)}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[10px] text-sic-muted">
                          {mcap ? <span>MCap {mcap}</span> : null}
                          {liq ? <span>Liq {liq}</span> : null}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                        Open →
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => setPending(null)}
              className="mt-3 font-mono text-[10px] text-sic-muted uppercase hover:text-sic-foreground"
            >
              Cancel
            </button>
          </div>
        ) : null}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="border border-sic-border p-4">
          <h2 className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Watched</h2>
          {watched.length === 0 ? (
            <p className="mt-3 text-sm text-sic-muted">No watched wallets yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {watched.slice(0, 12).map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/app/wallets/${encodeURIComponent(item.chainId || 'ethereum')}/${encodeURIComponent(item.address!)}`}
                    className="block border border-sic-border/70 px-3 py-2 hover:border-sic-primary/40"
                  >
                    <p className="text-sm text-sic-foreground">{item.title}</p>
                    <p className="font-mono text-[11px] text-sic-muted">
                      {item.chainId} · {shortAddress(item.address || '', 5)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border border-sic-border p-4">
          <h2 className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Recent</h2>
          {recent.length === 0 ? (
            <p className="mt-3 text-sm text-sic-muted">No recent wallets on this device.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {recent.map((item) => (
                <li key={`${item.chain}:${item.address}`}>
                  <Link
                    href={`/app/wallets/${encodeURIComponent(item.chain)}/${encodeURIComponent(item.address)}`}
                    className="block border border-sic-border/70 px-3 py-2 hover:border-sic-primary/40"
                  >
                    <p className="text-sm text-sic-foreground">{item.label}</p>
                    <p className="font-mono text-[11px] text-sic-muted">
                      {item.chain} · {shortAddress(item.address, 5)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
