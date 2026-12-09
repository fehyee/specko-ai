'use client';

import { useEffect, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Loader2, Search, Star, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { publicDataNote } from '@/lib/public-copy';
import {
  askSocialQuery,
  formatCompact,
  formatMetric,
  formatPctSigned,
  formatUsdCompact,
  type CrowdVsSmartMoney,
  type SocialBoardRow,
  type SocialTokenDetail,
} from '@/lib/social-desk';

type SnapshotLike = {
  symbol?: string | null;
  name?: string | null;
  topic?: string | null;
  attention?: number | null;
  sentiment?: number | null;
  mentions?: number | null;
  socialDominance?: number | null;
  engagements?: number | null;
  attentionEstimated?: boolean;
  sentimentEstimated?: boolean;
  mentionsEstimated?: boolean;
  socialDominanceEstimated?: boolean;
};

type Props = {
  topicParam: string;
  loading: boolean;
  error: boolean;
  errorMessage?: string | null;
  emptySocial: boolean;
  noResult: boolean;
  token?: SocialTokenDetail | null;
  snapshot?: SnapshotLike | null;
  crowd?: CrowdVsSmartMoney | null;
  chainId?: string;
  address?: string;
  busyKey: string | null;
  emptyNode: ReactNode;
  onInvestigate: (
    row: Pick<SocialBoardRow, 'symbol' | 'name' | 'topic' | 'chainId' | 'address'>,
  ) => void;
  onWatch: (row: Pick<SocialBoardRow, 'symbol' | 'name' | 'topic' | 'chainId' | 'address'>) => void;
  crowdTone: (code: CrowdVsSmartMoney['code']) => string;
  sentimentTone: (value?: number) => string;
  hasMeaningfulSocialSignal: (row: SnapshotLike) => boolean;
};

function Metric({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="border border-sic-border bg-sic-surface/30 px-3 py-2">
      <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">{label}</p>
      <p className={cn('mt-1 font-display text-lg text-sic-foreground', tone)}>{value}</p>
      {hint ? <p className="mt-0.5 font-mono text-[10px] text-sic-muted">{hint}</p> : null}
    </div>
  );
}

export function SocialTokenLookupBody({
  topicParam,
  loading,
  error,
  errorMessage,
  emptySocial,
  noResult,
  token,
  snapshot,
  crowd,
  chainId,
  address,
  busyKey,
  emptyNode,
  onInvestigate,
  onWatch,
  crowdTone,
  sentimentTone,
  hasMeaningfulSocialSignal,
}: Props) {
  if (!topicParam) {
    return (
      <p className="px-3 py-6 text-sm text-sic-muted">
        Click a board row, open the heat map, or search a ticker for CoinGecko details plus social
        mentions and crowd vs Smart Money.
      </p>
    );
  }
  if (loading) {
    return (
      <div className="flex items-center gap-2 px-3 py-8 text-sm text-sic-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Resolving token…
      </div>
    );
  }
  if (error) {
    if (noResult) return <>{emptyNode}</>;
    return (
      <p className="px-3 py-6 text-sm text-sic-danger">
        {publicDataNote(errorMessage || 'Lookup unavailable', 'Lookup unavailable')}
      </p>
    );
  }
  if (emptySocial && !token) return <>{emptyNode}</>;

  return (
    <div className="space-y-3 p-3">
      {token ? (
        <div className="flex items-start gap-3 border border-sic-border bg-sic-background/40 p-2">
          {token.image ? (
            <Image
              src={token.image}
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-full"
              unoptimized
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="font-medium text-sic-foreground">
              {token.name}{' '}
              <span className="font-mono text-xs text-sic-muted">{token.symbol}</span>
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-sic-muted">
              {formatUsdCompact(token.priceUsd)} · {formatPctSigned(token.percentChange24h)} · MCap{' '}
              {formatUsdCompact(token.marketCapUsd)}
              {token.marketCapRank != null ? ` · #${token.marketCapRank}` : ''}
            </p>
            {token.chainId && token.address ? (
              <Link
                href={`/app/tokens/${encodeURIComponent(token.chainId)}/${encodeURIComponent(token.address)}`}
                className="mt-1 inline-block font-mono text-[10px] text-sic-primary hover:underline"
              >
                Open token hub →
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {snapshot && hasMeaningfulSocialSignal(snapshot) ? (
        <div className="grid grid-cols-2 gap-2">
          <Metric
            label="Attention"
            value={snapshot.attention != null ? snapshot.attention.toFixed(0) : '—'}
            hint="Social heat score"
          />
          <Metric
            label="Sentiment"
            value={snapshot.sentiment != null ? `${snapshot.sentiment.toFixed(0)}%` : '—'}
            tone={sentimentTone(snapshot.sentiment ?? undefined)}
            hint="Positive mention share"
          />
          <Metric label="Mentions" value={formatCompact(snapshot.mentions)} />
          <Metric
            label="Social share"
            value={
              snapshot.socialDominance != null ? formatMetric(snapshot.socialDominance, '%') : '—'
            }
            hint="Share of social conversation"
          />
        </div>
      ) : (
        emptyNode
      )}

      {crowd ? (
        <div className={cn('border px-3 py-2', crowdTone(crowd.code))}>
          <p className="font-mono text-[10px] tracking-wide uppercase">Crowd vs Smart Money</p>
          <p className="mt-1 font-display text-sm">{crowd.label}</p>
          <p className="mt-1 text-xs leading-relaxed opacity-90">{crowd.detail}</p>
          {crowd.smartMoney ? (
            <p className="mt-2 font-mono text-[10px]">
              SM {crowd.smartMoney.chainId}: {formatPctSigned(crowd.smartMoney.change24hPct)} ·{' '}
              {formatUsdCompact(crowd.smartMoney.valueUsd)}
              {crowd.smartMoney.address ? (
                <>
                  {' · '}
                  <Link
                    href={`/app/tokens/${encodeURIComponent(crowd.smartMoney.chainId)}/${encodeURIComponent(crowd.smartMoney.address)}`}
                    className="underline"
                  >
                    token hub
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1">
        <Link
          href={`/app/ask?q=${encodeURIComponent(askSocialQuery(token?.symbol || snapshot?.symbol || snapshot?.name || topicParam))}`}
          className="inline-flex h-8 items-center gap-1.5 bg-sic-primary px-2.5 text-xs font-medium text-sic-background"
        >
          <SparklesIcon className="h-3 w-3" />
          Ask Specko AI
        </Link>
        <button
          type="button"
          disabled={busyKey?.startsWith('inv:')}
          onClick={() =>
            void onInvestigate({
              symbol: token?.symbol || snapshot?.symbol || topicParam,
              name: token?.name || snapshot?.name || topicParam,
              topic: snapshot?.topic || topicParam,
              chainId,
              address,
            })
          }
          className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 text-xs text-sic-muted hover:text-sic-foreground disabled:opacity-50"
        >
          <Search className="h-3 w-3" />
          Investigate
        </button>
        <button
          type="button"
          disabled={busyKey?.startsWith('watch:')}
          onClick={() =>
            void onWatch({
              symbol: token?.symbol || snapshot?.symbol || topicParam,
              name: token?.name || snapshot?.name || topicParam,
              topic: snapshot?.topic || topicParam,
              chainId,
              address,
            })
          }
          className="inline-flex h-8 items-center gap-1 border border-sic-border px-2.5 text-xs text-sic-muted hover:text-sic-foreground disabled:opacity-50"
        >
          <Star className="h-3 w-3" />
          Watch
        </button>
      </div>
    </div>
  );
}

export function SocialTokenLookupPopup({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[220] flex items-end justify-center p-3 sm:items-center sm:p-6 xl:hidden"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        aria-label="Close token lookup"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="social-token-lookup-title"
        className="relative flex max-h-[min(88vh,720px)] w-full max-w-lg flex-col overflow-hidden border border-sic-border bg-sic-background shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-sic-border px-4 py-3">
          <div className="min-w-0">
            <p
              id="social-token-lookup-title"
              className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase"
            >
              {title}
            </p>
            <p className="mt-0.5 truncate text-sm text-sic-foreground">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-sic-border text-sic-muted hover:text-sic-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
