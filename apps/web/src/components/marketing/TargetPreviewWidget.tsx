'use client';

import { FileDown, Plus, Share2, User, Wallet } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useRef, useState } from 'react';

import { Button, cn } from '@sic-ai/ui';

import { TokenLogo } from '@/components/tokens/TokenLogo';
import { ConfidenceGauge } from '@/components/ui/ConfidenceGauge';
import type {
  PreviewMetricTone,
  RankTokenStats,
  TargetClassification,
  TargetPreview,
} from '@/lib/classify-target';
import { exportPreviewPdf } from '@/lib/export-preview-pdf';
import { toggleWatchlist } from '@/lib/watchlist';
import { checkWatchlisted, toggleWatchlistItem } from '@/lib/watchlists-api';

type SelectAddress = (
  address: string,
  chainId?: string,
  imageUrl?: string,
  symbol?: string,
  name?: string,
  stats?: RankTokenStats,
) => void;

function rankStats(item: {
  priceUsd?: string;
  change24h?: number;
  marketCapUsd?: number;
  liquidityUsd?: number;
  volumeUsd?: number;
  holdersCount?: number;
  isHoneypot?: boolean;
}): RankTokenStats {
  return {
    priceUsd: item.priceUsd,
    change24h: item.change24h,
    marketCapUsd: item.marketCapUsd,
    liquidityUsd: item.liquidityUsd,
    volumeUsd: item.volumeUsd,
    holdersCount: item.holdersCount,
    isHoneypot: item.isHoneypot,
  };
}

type Props = {
  classification: TargetClassification | null;
  detecting: boolean;
  onSelectAddress?: SelectAddress;
  /** Called when the top movers row mounts/unmounts (landing idle demo). */
  onFirstMoverReady?: (el: HTMLButtonElement | null) => void;
  /** Visual pulse on the top movers row while the demo cursor aims. */
  demoHighlightTop?: boolean;
};

const IDLE_METRIC_SETS = [
  ['Market', 'Liquidity', 'Volume', 'Holders'],
  ['Balance', 'Tokens', 'Activity', 'Label'],
  ['Bytecode', 'Source', 'Proxy', 'Controls'],
] as const;

function toneClass(tone?: PreviewMetricTone) {
  if (tone === 'ok') return 'text-sic-success';
  if (tone === 'warn') return 'text-sic-warning';
  if (tone === 'bad') return 'text-sic-danger';
  return 'text-sic-foreground';
}

function chainLogo(chainId?: string) {
  if (!chainId || chainId === 'bitcoin') return null;
  if (chainId === 'robinhood') return '/chains/rh.png';
  return `https://dd.dexscreener.com/ds-data/chains/${chainId}.png`;
}

function PreviewFallbackIcon({ kind }: { kind: TargetPreview['kind'] }) {
  if (kind === 'wallet' || kind === 'bitcoin') {
    return <Wallet className="h-5 w-5 text-sic-primary" aria-hidden strokeWidth={1.75} />;
  }
  // Contract / address targets without art
  if (kind === 'contract') {
    return <User className="h-5 w-5 text-sic-primary" aria-hidden strokeWidth={1.75} />;
  }
  return (
    <span className="font-mono text-[10px] tracking-wider text-sic-primary uppercase">
      {kind.slice(0, 3)}
    </span>
  );
}

function headerTitle(kind?: TargetPreview['kind'], moversSide?: 'gainers' | 'losers' | 'hot') {
  if (kind === 'movers') {
    if (moversSide === 'losers') return 'Top losers';
    if (moversSide === 'hot') return 'Hottest tokens';
    return 'Top gainers';
  }
  if (kind === 'token') return 'Token preview';
  if (kind === 'wallet' || kind === 'bitcoin') return 'Wallet preview';
  if (kind === 'contract') return 'Contract preview';
  if (kind === 'question') return 'Query preview';
  return 'Target preview';
}

function IdleBody() {
  const [setIndex, setSetIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSetIndex((i) => (i + 1) % IDLE_METRIC_SETS.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  const metrics = IDLE_METRIC_SETS[setIndex]!;
  const bandLabel = setIndex === 1 ? 'Risk' : 'Security';

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden p-3 sm:p-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:20px_20px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-16 right-0 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgba(189,255,0,0.14),transparent_70%)]"
      />
      <div className="relative flex items-center justify-between">
        <span className="font-mono text-[9px] tracking-[0.2em] text-sic-primary uppercase">
          Standby
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[9px] tracking-wider text-sic-muted uppercase">
          <span className="sic-idle-dot h-1.5 w-1.5 rounded-full bg-sic-primary" />
          Awaiting target
        </span>
      </div>

      <div className="relative mt-3 grid grid-cols-[minmax(0,1fr)_64px] items-start gap-3">
        <div className="flex items-start gap-2.5">
          <div className="sic-idle-pulse flex h-10 w-10 shrink-0 items-center justify-center border border-dashed border-sic-border-strong bg-sic-background/60">
            <span className="font-mono text-[9px] text-sic-muted/80">···</span>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
            <div className="h-3 w-20 bg-sic-border/80" />
            <div className="h-2 w-28 bg-sic-border/50" />
            <div className="h-2 w-36 bg-sic-border/35" />
          </div>
        </div>

        <div className="flex flex-col items-center border border-dashed border-sic-border/80 bg-sic-background/40 px-1 py-1.5">
          <span className="font-mono text-[6px] tracking-wider text-sic-muted/70 uppercase">
            Conf.
          </span>
          <svg viewBox="0 0 64 36" className="mt-0.5 w-12 opacity-50" aria-hidden>
            <path
              d="M 6 32 A 26 26 0 0 1 58 32"
              fill="none"
              stroke="var(--sic-border-strong)"
              strokeWidth="4"
            />
            <path
              d="M 6 32 A 26 26 0 0 1 34 8"
              fill="none"
              stroke="var(--sic-primary)"
              strokeWidth="4"
              className="sic-idle-arc"
              opacity="0.55"
            />
          </svg>
          <span className="font-mono text-[10px] text-sic-muted/60">—</span>
        </div>
      </div>

      <div className="relative mt-3 border border-dashed border-sic-border/70 bg-sic-background/30 px-2.5 py-2">
        <p className="font-mono text-[8px] tracking-[0.18em] text-sic-muted/70 uppercase">
          {bandLabel}
        </p>
        <p className="mt-1 font-mono text-[10px] text-sic-muted/50">No scan yet</p>
      </div>

      <div className="relative mt-3 grid grid-cols-2 gap-2">
        {metrics.map((label) => (
          <div
            key={`${setIndex}-${label}`}
            className="border border-dashed border-sic-border/60 bg-sic-background/25 px-2 py-2"
          >
            <p className="font-mono text-[8px] tracking-[0.14em] text-sic-muted/60 uppercase">
              {label}
            </p>
            <div className="mt-1.5 h-2.5 w-10 bg-sic-border/40" />
          </div>
        ))}
      </div>

      <p className="relative mt-auto pt-3 text-center font-mono text-[10px] leading-relaxed tracking-wide text-sic-muted">
        Paste a wallet, token, or contract — or ask
        <span className="mt-0.5 block text-sic-primary/80">→ snapshot arms here</span>
      </p>
    </div>
  );
}

function DetectingBody() {
  return (
    <div className="flex flex-1 flex-col justify-center gap-3 p-4">
      <div className="h-10 w-10 animate-pulse border border-sic-border bg-sic-surface-elevated" />
      <div className="h-3 w-1/2 animate-pulse bg-sic-border" />
      <div className="h-3 w-2/3 animate-pulse bg-sic-border/70" />
      <div className="mt-2 grid grid-cols-2 gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-12 animate-pulse border border-sic-border/80 bg-sic-surface/60" />
        ))}
      </div>
    </div>
  );
}

function PreviewBody({
  preview,
  updatedAt,
  onSelectAddress,
  onFirstMoverReady,
  demoHighlightTop,
}: {
  preview: TargetPreview;
  updatedAt: number;
  onSelectAddress?: SelectAddress;
  onFirstMoverReady?: (el: HTMLButtonElement | null) => void;
  demoHighlightTop?: boolean;
}) {
  if (preview.kind === 'movers') {
    return (
      <MoversBody
        preview={preview}
        onSelectAddress={onSelectAddress}
        onFirstMoverReady={onFirstMoverReady}
        demoHighlightTop={demoHighlightTop}
      />
    );
  }

  const logo = chainLogo(preview.chainId);
  const change = preview.change24h;
  const changePositive = change != null && change >= 0;
  const balanceMetric = preview.metrics.find((m) => m.key === 'balance');
  const bandLabel =
    preview.kind === 'wallet' || preview.kind === 'bitcoin'
      ? 'Risk'
      : preview.kind === 'question'
        ? 'Policy'
        : 'Security';

  return (
    <div className="flex flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_72px] sm:items-start">
        <div className="flex min-w-0 items-start gap-3">
          <div className="relative h-11 w-11 shrink-0">
            {preview.kind === 'token' || preview.imageUrl ? (
              <TokenLogo
                chain={preview.chainId}
                address={preview.address}
                symbol={preview.title}
                logoUrl={preview.imageUrl}
                size={44}
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center border border-sic-border bg-sic-background">
                <PreviewFallbackIcon kind={preview.kind} />
              </div>
            )}
            {logo ? (
              <Image
                src={logo}
                alt=""
                width={14}
                height={14}
                className="absolute -right-1 -bottom-1 h-3.5 w-3.5 rounded-sm border border-sic-border bg-sic-background"
                unoptimized
              />
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg tracking-wide text-sic-foreground">
              {preview.title}
            </p>
            {preview.subtitle ? (
              <p className="truncate text-xs text-sic-muted">{preview.subtitle}</p>
            ) : null}

            {preview.kind === 'token' && (preview.priceUsd || change != null) ? (
              <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                {preview.priceUsd ? (
                  <span className="font-mono text-sm text-sic-foreground">{preview.priceUsd}</span>
                ) : null}
                {change != null ? (
                  <span
                    className={cn(
                      'font-mono text-[11px]',
                      changePositive ? 'text-sic-success' : 'text-sic-danger',
                    )}
                  >
                    {changePositive ? '+' : ''}
                    {change.toFixed(2)}%
                  </span>
                ) : null}
              </div>
            ) : null}

            {(preview.kind === 'wallet' || preview.kind === 'bitcoin') &&
            balanceMetric?.value &&
            balanceMetric.value !== '—' ? (
              <p className="mt-1.5 font-mono text-sm text-sic-foreground">{balanceMetric.value}</p>
            ) : null}

            {preview.kind === 'contract' ? (
              <p className="mt-1.5 font-mono text-[11px] tracking-wide text-sic-muted uppercase">
                Smart contract
              </p>
            ) : null}

            {preview.address ? (
              <p className="mt-1 truncate font-mono text-[10px] text-sic-muted">{preview.address}</p>
            ) : null}
          </div>
        </div>

        <ConfidenceGauge
          value={preview.confidence}
          updatedAt={updatedAt}
          className="h-full w-full"
          compact
        />
      </div>

      {preview.security ? (
        <div className="flex items-center justify-between gap-3 border border-sic-border/80 bg-sic-background/50 px-2.5 py-2">
          <div className="min-w-0">
            <p className="font-mono text-[9px] tracking-[0.18em] text-sic-muted uppercase">
              {bandLabel}
            </p>
            <p className={cn('text-sm', toneClass(preview.security.tone))}>
              {preview.security.label}
            </p>
          </div>
          {preview.security.detail ? (
            <p className="max-w-[60%] shrink-0 text-right text-[10px] leading-snug text-sic-muted">
              {preview.security.detail}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {preview.metrics.map((metric) => (
          <div
            key={metric.key}
            className="border border-sic-border/80 bg-sic-background/40 px-2.5 py-2"
          >
            <p className="font-mono text-[9px] tracking-[0.16em] text-sic-muted uppercase">
              {metric.label}
            </p>
            <p className={cn('mt-1 font-mono text-sm', toneClass(metric.tone))}>{metric.value}</p>
            {metric.hint ? (
              <p className="mt-0.5 text-[10px] leading-snug text-sic-muted/80">{metric.hint}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function MoversBody({
  preview,
  onSelectAddress,
  onFirstMoverReady,
  demoHighlightTop,
}: {
  preview: TargetPreview;
  onSelectAddress?: SelectAddress;
  onFirstMoverReady?: (el: HTMLButtonElement | null) => void;
  demoHighlightTop?: boolean;
}) {
  const items = preview.list ?? [];
  const hot = preview.moversSide === 'hot';
  const gainers = preview.moversSide !== 'losers';
  const firstBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    // Defer so the ref is attached after commit
    const id = window.requestAnimationFrame(() => {
      onFirstMoverReady?.(firstBtnRef.current);
    });
    return () => {
      window.cancelAnimationFrame(id);
      onFirstMoverReady?.(null);
    };
  }, [items.length, items[0]?.address, onFirstMoverReady]);

  return (
    <div className="flex flex-col gap-2 p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg tracking-wide text-sic-foreground">{preview.title}</p>
          {preview.subtitle ? (
            <p className="mt-0.5 text-xs text-sic-muted">{preview.subtitle}</p>
          ) : null}
        </div>
        <span
          className={cn(
            'shrink-0 border px-2 py-0.5 font-mono text-[9px] tracking-wider uppercase',
            hot
              ? 'border-sic-primary/40 bg-sic-primary-muted text-sic-primary'
              : gainers
                ? 'border-sic-success/40 bg-sic-success/10 text-sic-success'
                : 'border-sic-danger/40 bg-sic-danger/10 text-sic-danger',
          )}
        >
          {hot ? 'Hot' : '24h'}
        </span>
      </div>

      {preview.security?.detail ? (
        <p className="font-mono text-[10px] text-sic-muted">{preview.security.detail}</p>
      ) : null}

      <ul className="space-y-1">
        {items.length === 0 ? (
          <li className="border border-dashed border-sic-border px-3 py-6 text-center font-mono text-[11px] text-sic-muted">
            No movers right now
          </li>
        ) : (
          items.map((item, index) => {
            const up = (item.change24h ?? 0) >= 0;
            const isTop = index === 0;
            return (
              <li key={`${item.rank}-${item.address}`}>
                <button
                  ref={isTop ? firstBtnRef : undefined}
                  type="button"
                  onClick={() =>
                    onSelectAddress?.(
                      item.address,
                      item.chainId || preview.chainId,
                      item.imageUrl,
                      item.symbol,
                      item.name,
                      rankStats(item),
                    )
                  }
                  data-sic-demo-mover={isTop ? 'top' : undefined}
                  data-address={item.address}
                  data-chain={item.chainId || preview.chainId || ''}
                  data-logo={item.imageUrl || ''}
                  data-symbol={item.symbol}
                  data-name={item.name || ''}
                  data-stats={JSON.stringify(rankStats(item))}
                  className={cn(
                    'flex w-full items-center gap-2 border bg-sic-background/35 px-2 py-1.5 text-left transition-colors hover:border-sic-primary/45 hover:bg-sic-primary-muted',
                    demoHighlightTop && isTop
                      ? 'border-sic-primary/55 bg-sic-primary-muted ring-1 ring-sic-primary/30'
                      : 'border-sic-border/70',
                  )}
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] text-sic-muted">
                    {item.rank}
                  </span>
                  <TokenLogo
                    chain={item.chainId || preview.chainId}
                    address={item.address}
                    symbol={item.symbol}
                    logoUrl={item.imageUrl}
                    size={28}
                    rounded="full"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs text-sic-foreground">
                      {item.symbol}
                    </span>
                    <span className="block truncate font-mono text-[9px] text-sic-muted">
                      {item.name || item.address.slice(0, 10) + '…'}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[10px] text-sic-muted">
                      {item.priceUsd || '—'}
                    </span>
                    <span
                      className={cn(
                        'block font-mono text-[11px]',
                        up ? 'text-sic-success' : 'text-sic-danger',
                      )}
                    >
                      {item.changeLabel || '—'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

export function TargetPreviewWidget({
  classification,
  detecting,
  onSelectAddress,
  onFirstMoverReady,
  demoHighlightTop,
}: Props) {
  const preview = classification?.preview;
  const kindLabel =
    preview?.kind === 'movers' && preview.moversSide === 'hot'
      ? 'live'
      : (preview?.kind ?? (detecting ? 'scanning' : 'standby'));
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [watchlisted, setWatchlisted] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const rootId = useId();

  useEffect(() => {
    if (preview) setUpdatedAt(Date.now());
  }, [preview]);

  useEffect(() => {
    setShareNote(null);
    if (!preview) {
      setWatchlisted(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const next = await checkWatchlisted({
        kind: preview.kind,
        address: preview.address,
        title: preview.title,
      });
      if (!cancelled) setWatchlisted(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [preview?.address, preview?.title, preview?.kind]);

  function onExportPdf() {
    if (!preview) return;
    const opened = exportPreviewPdf(preview);
    setShareNote(opened ? 'Print → Save PDF' : 'Allow popups to export');
    window.setTimeout(() => setShareNote(null), 1800);
  }

  async function onShare() {
    if (!preview) return;
    const text = [preview.title, preview.subtitle, preview.address].filter(Boolean).join(' · ');
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/app/investigations?q=${encodeURIComponent(preview.address || preview.title)}`
        : '';
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: `Specko · ${preview.title}`, text, url });
        setShareNote('Shared');
        window.setTimeout(() => setShareNote(null), 1400);
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url || text);
        setShareNote('Link copied');
        window.setTimeout(() => setShareNote(null), 1600);
        return;
      }
      setShareNote('Share unavailable');
      window.setTimeout(() => setShareNote(null), 1600);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url || text);
          setShareNote('Link copied');
          window.setTimeout(() => setShareNote(null), 1600);
        }
      } catch {
        setShareNote('Share failed');
        window.setTimeout(() => setShareNote(null), 1600);
      }
    }
  }

  async function onWatchlist() {
    if (!preview) return;
    try {
      const next = await toggleWatchlistItem({
        kind: preview.kind,
        title: preview.title,
        subtitle: preview.subtitle,
        address: preview.address,
        chainId: preview.chainId,
      });
      setWatchlisted(next);
      setShareNote(next ? 'Watchlisted' : 'Removed');
      window.setTimeout(() => setShareNote(null), 1400);
    } catch {
      const next = toggleWatchlist({
        kind: preview.kind,
        title: preview.title,
        subtitle: preview.subtitle,
        address: preview.address,
        chainId: preview.chainId,
      });
      setWatchlisted(next);
      setShareNote(next ? 'Watchlisted (local)' : 'Removed');
      window.setTimeout(() => setShareNote(null), 1400);
    }
  }

  const showPreviewActions = Boolean(preview) && !detecting && preview?.kind !== 'movers';

  return (
    <div
      id={rootId}
      className="flex h-[380px] flex-col overflow-hidden border border-sic-border bg-sic-surface/40"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-sic-border px-3 py-2">
        <p className="shrink-0 font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">
          {headerTitle(preview?.kind, preview?.moversSide)}
        </p>

        {showPreviewActions ? (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
            {shareNote ? (
              <span className="font-mono text-[8px] text-sic-primary">{shareNote}</span>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void onShare()}
              className="h-5 rounded px-1.5 text-[9px] font-medium tracking-wide"
            >
              <Share2 className="h-2.5 w-2.5" aria-hidden strokeWidth={2} />
              Share
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onExportPdf}
              className="h-5 rounded px-1.5 text-[9px] font-medium tracking-wide"
            >
              <FileDown className="h-2.5 w-2.5" aria-hidden strokeWidth={2} />
              Export PDF
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onWatchlist}
              className="h-5 rounded px-1.5 text-[9px] font-medium tracking-wide"
              aria-pressed={watchlisted}
            >
              <Plus className="h-2.5 w-2.5" aria-hidden strokeWidth={2.25} />
              {watchlisted ? 'Watching' : 'Add to Watchlist'}
            </Button>
          </div>
        ) : (
          <span className="font-mono text-[10px] text-sic-muted/70 uppercase">{kindLabel}</span>
        )}
      </div>

      <div className="relative min-h-0 flex-1">
        <div className="sic-scrollbar absolute inset-0 flex flex-col overflow-x-hidden overflow-y-auto">
          {detecting ? <DetectingBody /> : null}
          {!detecting && preview ? (
            <PreviewBody
              preview={preview}
              updatedAt={updatedAt}
              onSelectAddress={onSelectAddress}
              onFirstMoverReady={onFirstMoverReady}
              demoHighlightTop={demoHighlightTop}
            />
          ) : null}
          {!detecting && !preview ? <IdleBody /> : null}
        </div>
        <div
          aria-hidden
          className="sic-idle-scan pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-sic-primary/70 to-transparent"
        />
      </div>
    </div>
  );
}
