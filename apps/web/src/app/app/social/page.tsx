'use client';

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw, Search, Wallet } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { NewsPulseIcon, ScreenerIcon } from '@/components/icons/product-icons';
import { SocialHeatmapPopup } from '@/components/social/SocialHeatmapPopup';
import {
  SocialTokenLookupBody,
  SocialTokenLookupPopup,
} from '@/components/social/SocialTokenLookup';
import { TokenIdentity } from '@/components/tokens/TokenIdentity';
import { AppShell } from '@/components/layout/AppShell';
import { TokensDesk } from '@/app/app/tokens/desk';
import { WalletsDesk } from '@/app/app/wallets/desk';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { SicSelect } from '@/components/ui/SicSelect';
import { createInvestigation } from '@/lib/investigations';
import { publicDataNote } from '@/lib/public-copy';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import {
  askSocialQuery,
  fetchSocialBoard,
  fetchSocialHeat,
  fetchSocialTopic,
  formatCompact,
  formatMetric,
  formatPctHeat,
  formatPctSigned,
  SOCIAL_BOARD_CHAINS,
  type CrowdVsSmartMoney,
  type SocialBoardChain,
  type SocialBoardRow,
  type SocialSort,
} from '@/lib/social-desk';
import { listWatchlist } from '@/lib/watchlist';
import { fetchWatchlistItems, toggleWatchlistItem } from '@/lib/watchlists-api';

const SORT_OPTIONS: Array<{ value: SocialSort; label: string }> = [
  { value: 'change', label: '24h gain' },
  { value: 'attention', label: 'Attention' },
  { value: 'sentiment', label: 'Sentiment' },
  { value: 'mentions', label: 'Mentions' },
];

const EMPTY_SOCIAL_COPY =
  'SIC found nothing meaningful on socials in recent times.';

function hasMeaningfulSocialSignal(row: {
  attention?: number | null;
  sentiment?: number | null;
  mentions?: number | null;
  socialDominance?: number | null;
  engagements?: number | null;
  attentionEstimated?: boolean;
  sentimentEstimated?: boolean;
  mentionsEstimated?: boolean;
  socialDominanceEstimated?: boolean;
}) {
  const realAttention = row.attention != null && !row.attentionEstimated;
  const realSentiment = row.sentiment != null && !row.sentimentEstimated;
  const realMentions = row.mentions != null && !row.mentionsEstimated;
  const realDominance = row.socialDominance != null && !row.socialDominanceEstimated;
  const realEngagements = row.engagements != null;
  return realAttention || realSentiment || realMentions || realDominance || realEngagements;
}

function EmptySocialState({ className }: { className?: string }) {
  return (
    <div className={cn('px-3 py-10 text-center', className)}>
      <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Social</p>
      <p className="mt-2 text-sm text-sic-foreground">{EMPTY_SOCIAL_COPY}</p>
    </div>
  );
}

function crowdTone(code: CrowdVsSmartMoney['code']) {
  if (code === 'confirmed' || code === 'stealth') return 'text-sic-success border-sic-success/35 bg-sic-success/10';
  if (code === 'hype') return 'text-sic-danger border-sic-danger/35 bg-sic-danger/10';
  if (code === 'unwind') return 'text-sic-warning border-sic-warning/35 bg-sic-warning/10';
  return 'text-sic-muted border-sic-border bg-sic-surface/40';
}

function sentimentTone(value?: number) {
  if (value == null) return 'text-sic-muted';
  if (value >= 60) return 'text-sic-success';
  if (value <= 40) return 'text-sic-danger';
  return 'text-sic-foreground';
}

function FearStrip({ value, label }: { value: number; label: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  const tone =
    clamped >= 55 ? 'bg-sic-success' : clamped >= 45 ? 'bg-sic-primary' : 'bg-sic-warning';
  return (
    <div className="flex min-w-[220px] flex-1 flex-col justify-center border border-sic-border bg-sic-surface/30 px-3 py-2">
      <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Fear & greed</p>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-display text-xl text-sic-foreground">{Math.round(clamped)}</span>
        <span className="text-xs text-sic-muted">{label}</span>
      </div>
      <div className="mt-2 h-1 w-full bg-sic-border">
        <div className={cn('h-1', tone)} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

function SocialDesk() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const topicParam = searchParams.get('topic')?.trim() || '';
  const [sort, setSort] = useState<SocialSort>('change');
  const [chain, setChain] = useState<SocialBoardChain>('all');
  const [query, setQuery] = useState(topicParam);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [heatMapOpen, setHeatMapOpen] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const prevTopicRef = useRef('');

  const boardQuery = useQuery({
    queryKey: queryKeys.socialBoard(`${sort}|${chain}`),
    queryFn: () => fetchSocialBoard({ sort, chain, limit: 50 }),
    staleTime: queryStaleTime.socialDesk,
  });

  const topicQuery = useQuery({
    queryKey: queryKeys.socialTopic(topicParam.toLowerCase()),
    queryFn: () => fetchSocialTopic(topicParam),
    staleTime: queryStaleTime.socialDesk,
    enabled: Boolean(topicParam),
  });

  const watchlistQuery = useQuery({
    queryKey: [...queryKeys.watchlists, 'social'] as const,
    queryFn: async () => {
      try {
        const server = await fetchWatchlistItems();
        if (server.length) {
          return server.map((item) => ({
            title: item.title,
            kind: item.kind,
            address: item.address,
            chainId: item.chainId,
          }));
        }
      } catch {
        /* local fallback */
      }
      return listWatchlist().map((item) => ({
        title: item.title,
        kind: item.kind,
        address: item.address,
        chainId: item.chainId,
      }));
    },
    staleTime: queryStaleTime.watchlists,
  });

  const heatTopics = useMemo(() => {
    const items = watchlistQuery.data ?? [];
    return [
      ...new Set(
        items
          .filter((item) => item.kind === 'token' || item.kind === 'coin' || Boolean(item.title))
          .map((item) => item.title.trim())
          .filter(Boolean),
      ),
    ].slice(0, 12);
  }, [watchlistQuery.data]);

  const heatQuery = useQuery({
    queryKey: queryKeys.socialHeat(heatTopics.join(',')),
    queryFn: () => fetchSocialHeat(heatTopics),
    staleTime: queryStaleTime.socialDesk,
    enabled: heatTopics.length > 0,
  });

  const items = boardQuery.data?.items ?? [];
  const snapshot = topicQuery.data?.snapshot;
  const token = topicQuery.data?.token;
  const crowd = topicQuery.data?.crowdVsSmartMoney;
  const posts = topicQuery.data?.posts ?? [];
  const boardHasSocial = items.some((row) => hasMeaningfulSocialSignal(row));
  const topicHasSocial =
    Boolean(snapshot && hasMeaningfulSocialSignal(snapshot)) || posts.length > 0;

  const chainId = token?.chainId || crowd?.smartMoney?.chainId;
  const address = token?.address || crowd?.smartMoney?.address;

  useEffect(() => {
    if (!topicParam) {
      prevTopicRef.current = '';
      setLookupOpen(false);
      return;
    }
    if (topicParam === prevTopicRef.current) return;
    prevTopicRef.current = topicParam;
    // Mobile/tablet: surface lookup immediately (aside sits below the board).
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1279px)').matches) {
      setLookupOpen(true);
    }
  }, [topicParam]);

  function selectTopic(topic: string) {
    const next = topic.trim();
    setQuery(next);
    const qs = new URLSearchParams();
    if (next) qs.set('topic', next);
    router.replace(qs.toString() ? `/app/social?${qs}` : '/app/social');
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    if (query.trim()) selectTopic(query.trim());
  }

  async function onWatch(row: Pick<SocialBoardRow, 'symbol' | 'name' | 'topic' | 'chainId' | 'address'>) {
    const key = `watch:${row.address || row.topic}`;
    setBusyKey(key);
    try {
      await toggleWatchlistItem({
        kind: 'token',
        title: row.symbol || row.name,
        subtitle: row.chainId || 'social',
        address: row.address,
        chainId: row.chainId,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function onInvestigate(row: Pick<SocialBoardRow, 'symbol' | 'name' | 'topic' | 'chainId' | 'address'>) {
    const name = row.symbol || row.name;
    if (!row.address || !row.chainId) {
      router.push(`/app/ask?q=${encodeURIComponent(askSocialQuery(name))}`);
      return;
    }
    const key = `inv:${row.address}`;
    setBusyKey(key);
    try {
      const inv = await createInvestigation({
        query: name,
        title: `Social: ${name}`,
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

  const lookupProps = {
    topicParam,
    loading: topicQuery.isLoading,
    error: topicQuery.isError || Boolean(topicParam && topicQuery.data && !topicQuery.data.ok),
    errorMessage:
      topicQuery.data?.error ||
      (topicQuery.error instanceof Error ? topicQuery.error.message : null),
    emptySocial: !topicHasSocial && !token,
    noResult: Boolean(
      topicQuery.data?.error?.toLowerCase().includes('no token or social') ||
        topicQuery.data?.error?.toLowerCase().includes('not found'),
    ),
    token,
    snapshot,
    crowd,
    chainId,
    address,
    busyKey,
    emptyNode: <EmptySocialState className="border border-sic-border/60 py-6" />,
    onInvestigate,
    onWatch,
    crowdTone,
    sentimentTone,
    hasMeaningfulSocialSignal,
  } as const;

  const fear = boardQuery.data?.fearGreed;
  const hotCount = boardQuery.data?.hotCount ?? 0;

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">Signals</p>
          <h1 className="mt-1 font-display text-2xl tracking-wide text-sic-foreground">
            News Pulse
          </h1>
          <p className="mt-1 max-w-xl text-sm text-sic-muted">
            Top gainers, CoinGecko lookup, and aggregated mention scores. Not a live X/Telegram feed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-tour="social-heatmap"
            onClick={() => setHeatMapOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 border border-sic-primary/45 bg-sic-primary/10 px-3 text-sm text-sic-primary hover:bg-sic-primary/15"
          >
            Heat map
          </button>
          <button
            type="button"
            onClick={() => {
              void boardQuery.refetch();
              if (topicParam) void topicQuery.refetch();
              if (heatTopics.length) void heatQuery.refetch();
            }}
            className="inline-flex h-9 items-center gap-1.5 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', boardQuery.isFetching && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </section>

      <section data-tour="social-snapshot" className="flex flex-wrap gap-2">
        {fear ? <FearStrip value={fear.value} label={fear.label} /> : null}
        <div className="flex min-w-[160px] flex-1 flex-col justify-center border border-sic-border bg-sic-surface/30 px-3 py-2">
          <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Hot tokens</p>
          <p className="mt-1 font-display text-xl text-sic-foreground">{hotCount}</p>
          <p className="font-mono text-[10px] text-sic-muted">≥20% gain or high social heat</p>
        </div>
        <div className="flex min-w-[160px] flex-1 flex-col justify-center border border-sic-border bg-sic-surface/30 px-3 py-2">
          <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Social heat</p>
          <p className="mt-1 font-display text-xl text-sic-foreground">
            {boardQuery.data?.signalCount ?? '—'}
          </p>
          <p className="font-mono text-[10px] text-sic-muted">
            {SOCIAL_BOARD_CHAINS.find((c) => c.id === chain)?.label ?? 'All chains'}
          </p>
        </div>
      </section>

      <section
        data-tour="social-filters"
        className="flex flex-wrap items-end gap-3 border border-sic-border bg-sic-surface/30 p-3"
      >
        <form onSubmit={onSearch} className="flex min-w-[220px] flex-1 items-end gap-2">
          <label className="block flex-1">
            <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
              Ticker or name
            </span>
            <div className="flex h-9 items-center border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="bitcoin, PEPE, solana…"
                className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
              />
              <SearchFieldActions value={query} onValueChange={setQuery} />
            </div>
          </label>
          <button
            type="submit"
            aria-label="Look up"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center bg-sic-primary text-sm font-medium text-sic-background md:w-auto md:gap-1.5 md:px-3"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Look up</span>
          </button>
        </form>
        <label className="block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Chain</span>
          <SicSelect
            value={chain}
            onChange={(v) => setChain(v as SocialBoardChain)}
            aria-label="Chain"
            options={SOCIAL_BOARD_CHAINS.map((opt) => ({
              value: opt.id,
              label: opt.label,
            }))}
          />
        </label>
        <label className="block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Sort</span>
          <SicSelect
            value={sort}
            onChange={(v) => setSort(v as SocialSort)}
            aria-label="Sort"
            options={SORT_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
            }))}
          />
        </label>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 border border-sic-border">
          <div className="flex items-center justify-between gap-2 border-b border-sic-border px-3 py-2">
            <div>
              <p className="font-mono text-[10px] text-sic-muted uppercase">Movers board</p>
              <p className="text-sm text-sic-foreground">
                {boardQuery.data
                  ? `${boardQuery.data.signalCount} movers · ${hotCount} hot`
                  : 'Top gainers by chain'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHeatMapOpen(true)}
              className="shrink-0 border border-sic-border px-2 py-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-primary"
            >
              Open heat map
            </button>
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
          ) : !items.length || !boardHasSocial ? (
            <EmptySocialState />
          ) : (
            <div className="max-h-[min(560px,65vh)] overflow-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-sic-border bg-sic-surface font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Token</th>
                    <th className="px-3 py-2 text-right">24h</th>
                    <th className="px-3 py-2 text-right">Attention</th>
                    <th className="px-3 py-2 text-right">Share</th>
                    <th className="px-3 py-2 text-right">Sentiment</th>
                    <th className="px-3 py-2 text-right">Chain</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => {
                    const active = topicParam.toLowerCase() === row.symbol.toLowerCase();
                    return (
                      <tr
                        key={`${row.chainId}:${row.address}:${row.symbol}`}
                        className={cn(
                          'cursor-pointer border-b border-sic-border/60 hover:bg-sic-primary/5',
                          active && 'bg-sic-primary/10',
                        )}
                        onClick={() => selectTopic(row.symbol || row.topic)}
                      >
                        <td className="px-3 py-3 align-middle font-mono text-[11px] text-sic-muted">
                          {row.rank}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <TokenIdentity
                            chain={row.chainId}
                            address={row.address}
                            symbol={row.symbol}
                            size={36}
                            subtitle={
                              <span className="inline-flex flex-wrap items-center gap-x-2">
                                <span className="truncate">{row.name || row.topic}</span>
                                {row.percentChange24h != null ? (
                                  <span
                                    className={cn(
                                      'font-mono',
                                      row.percentChange24h >= 0
                                        ? 'text-sic-success'
                                        : 'text-sic-danger',
                                    )}
                                  >
                                    {formatPctHeat(row.percentChange24h)}
                                  </span>
                                ) : null}
                              </span>
                            }
                          />
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2.5 text-right font-mono text-xs',
                            (row.percentChange24h ?? 0) >= 0 ? 'text-sic-success' : 'text-sic-danger',
                          )}
                        >
                          {formatPctHeat(row.percentChange24h)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">
                          {row.attention != null ? row.attention.toFixed(0) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs">
                          {row.socialDominance != null
                            ? formatMetric(row.socialDominance, '%')
                            : '—'}
                        </td>
                        <td className={cn('px-3 py-2.5 text-right font-mono text-xs', sentimentTone(row.sentiment))}>
                          {row.sentiment != null ? `${row.sentiment.toFixed(0)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[10px] uppercase text-sic-muted">
                          {row.chainId ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="border border-sic-border bg-sic-surface/30">
            <div className="border-b border-sic-border px-3 py-2">
              <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                Token lookup
              </p>
              <p className="text-sm text-sic-foreground">
                {token?.symbol || snapshot?.symbol || snapshot?.name || 'Select or search a ticker'}
              </p>
            </div>
            <SocialTokenLookupBody {...lookupProps} />
          </section>

          {topicParam && topicQuery.data?.ok ? (
            <section className="border border-sic-border bg-sic-surface/30">
              <div className="border-b border-sic-border px-3 py-2">
                <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                  Top mentions
                </p>
                <p className="text-xs text-sic-muted">Outbound links · not a live firehose</p>
              </div>
              {topicQuery.isLoading ? (
                <div className="flex items-center gap-2 px-3 py-8 text-sm text-sic-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading posts…
                </div>
              ) : posts.length ? (
                <ul className="max-h-80 divide-y divide-sic-border overflow-y-auto">
                  {posts.map((post) => (
                    <li key={post.id}>
                      <a
                        href={post.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block px-3 py-2.5 hover:bg-sic-primary/5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                            {post.network}
                          </span>
                          <span className="font-mono text-[10px] text-sic-muted">
                            {formatCompact(post.interactions)} eng
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-sic-foreground">
                          {post.title}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-sic-muted">
                          {post.creatorDisplay || post.creator || 'Creator'}
                          {post.sentiment != null ? ` · ${post.sentiment.toFixed(1)}/5` : ''}
                        </p>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptySocialState className="py-6" />
              )}
            </section>
          ) : null}

          <section data-tour="social-watchlist-heat" className="border border-sic-border bg-sic-surface/30">
            <div className="border-b border-sic-border px-3 py-2">
              <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                Watchlist heat
              </p>
              <p className="text-xs text-sic-muted">Your tracked names · CoinGecko + social</p>
            </div>
            {!heatTopics.length ? (
              <p className="px-3 py-6 text-sm text-sic-muted">
                Add tokens to a watchlist to see their heat here.{' '}
                <Link href="/app/watchlists" className="text-sic-primary hover:underline">
                  Open watchlists
                </Link>
              </p>
            ) : heatQuery.isLoading ? (
              <div className="flex items-center gap-2 px-3 py-8 text-sm text-sic-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Scoring watchlist…
              </div>
            ) : heatQuery.isError ? (
              <p className="px-3 py-6 text-sm text-sic-danger">
                {publicDataNote(heatQuery.error instanceof Error ? heatQuery.error.message : 'Heat failed', 'Heat failed')}
              </p>
            ) : !heatQuery.data?.items.length ||
              !heatQuery.data.items.some((row) => hasMeaningfulSocialSignal(row)) ? (
              <EmptySocialState className="py-6" />
            ) : (
              <ul className="divide-y divide-sic-border">
                {heatQuery.data.items.map((row) => (
                  <li key={`${row.topic}:${row.symbol}`}>
                    <button
                      type="button"
                      onClick={() => selectTopic(row.symbol || row.topic)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-sic-primary/5"
                    >
                      <span>
                        <span className="text-sm text-sic-foreground">{row.symbol}</span>
                        <span className="ml-2 font-mono text-[10px] text-sic-muted">
                          {formatPctSigned(row.percentChange24h)}
                          {row.attention != null ? ` · att ${row.attention.toFixed(0)}` : ''}
                        </span>
                      </span>
                      <span className={cn('font-mono text-[11px]', sentimentTone(row.sentiment))}>
                        {row.sentiment != null ? `${row.sentiment.toFixed(0)}%` : '—'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <SocialHeatmapPopup
        open={heatMapOpen}
        onClose={() => setHeatMapOpen(false)}
        items={items}
        signalCount={boardQuery.data?.signalCount}
        hotCount={hotCount}
        loading={boardQuery.isLoading}
        error={
          boardQuery.isError
            ? publicDataNote(
                boardQuery.error instanceof Error ? boardQuery.error.message : 'Board failed',
                'Board failed',
              )
            : null
        }
        empty={!items.length || !boardHasSocial}
        emptyNode={<EmptySocialState />}
        activeTopic={topicParam}
        onSelect={selectTopic}
      />

      <SocialTokenLookupPopup
        open={lookupOpen}
        onClose={() => setLookupOpen(false)}
        title="Token lookup"
        subtitle={
          token?.symbol || snapshot?.symbol || snapshot?.name || topicParam || 'Resolving…'
        }
      >
        <SocialTokenLookupBody {...lookupProps} />
      </SocialTokenLookupPopup>
    </div>
  );
}

type PulseMode = 'news' | 'screener' | 'wallets';

function readPulseMode(value: string | null): PulseMode {
  if (value === 'screener') return 'screener';
  if (value === 'wallets') return 'wallets';
  return 'news';
}

function NewsPulseSwitch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = readPulseMode(searchParams.get('mode'));

  function selectMode(next: PulseMode) {
    if (next === mode) return;
    const params = new URLSearchParams();
    if (next !== 'news') params.set('mode', next);
    const qs = params.toString();
    router.replace(qs ? `/app/social?${qs}` : '/app/social', { scroll: false });
  }

  const tabClass = (active: boolean) =>
    cn(
      'flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight md:gap-1 md:px-2 md:py-2.5 md:text-[10px] lg:text-xs',
      active
        ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
        : 'text-sic-muted hover:text-sic-foreground',
    );

  return (
    <div data-tour="social-feed" className="flex flex-col gap-4">
      <div
        data-tour="social-tabs"
        className="sticky top-0 z-20 -mx-4 -mt-6 grid grid-cols-3 divide-x divide-sic-border border-b border-sic-border bg-sic-background sm:-mx-6 lg:-mx-8"
        role="tablist"
        aria-label="News Pulse desk"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'news'}
          onClick={() => selectMode('news')}
          className={tabClass(mode === 'news')}
        >
          <NewsPulseIcon className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" />
          News Pulse
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'screener'}
          onClick={() => selectMode('screener')}
          className={tabClass(mode === 'screener')}
        >
          <ScreenerIcon className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" />
          SIC Screener
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'wallets'}
          onClick={() => selectMode('wallets')}
          className={tabClass(mode === 'wallets')}
        >
          <Wallet className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" strokeWidth={1.7} />
          Wallets
        </button>
      </div>
      {mode === 'screener' ? <TokensDesk /> : mode === 'wallets' ? <WalletsDesk /> : <SocialDesk />}
    </div>
  );
}

export default function SocialPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="flex items-center gap-2 py-16 text-sm text-sic-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading News Pulse…
          </div>
        }
      >
        <NewsPulseSwitch />
      </Suspense>
    </AppShell>
  );
}
