'use client';

import { TrendingDown, TrendingUp } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

import { cn } from '@sic-ai/ui';

import { MarketingTypeOut } from '@/components/marketing/MarketingTypeOut';
import { TokenLogo } from '@/components/tokens/TokenLogo';

import type { MarketPulse, PulseItem } from '@/lib/market-pulse';

type StripConfig = {
  key: keyof Pick<MarketPulse, 'smartMoney' | 'special' | 'hotTokens'>;
  title: string;
  direction: 'left' | 'right';
  durationSec: number;
};

const STRIPS: StripConfig[] = [
  { key: 'smartMoney', title: 'Smart Money', direction: 'left', durationSec: 90 },
  { key: 'special', title: 'Special', direction: 'right', durationSec: 105 },
  { key: 'hotTokens', title: 'Hot Tokens', direction: 'left', durationSec: 95 },
];

function formatChange(change: number) {
  const abs = Math.abs(change);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return `${change > 0 ? '+' : ''}${change.toFixed(digits)}%`;
}

function TokenChange({ change24h }: { change24h: number }) {
  const up = change24h >= 0;
  const Icon = up ? TrendingUp : TrendingDown;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-mono text-[10px] tabular-nums',
        up ? 'text-sic-success' : 'text-sic-danger',
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden strokeWidth={2.25} />
      <span>{formatChange(change24h)}</span>
    </span>
  );
}

function ChainLogo({ item }: { item: PulseItem }) {
  if (!item.chainLogoUrl) return null;
  return (
    <Image
      src={item.chainLogoUrl}
      alt={item.chainId ?? 'chain'}
      width={14}
      height={14}
      className="h-3.5 w-3.5 shrink-0 rounded-sm"
      unoptimized
    />
  );
}

function TokenAvatar({ item }: { item: PulseItem }) {
  if (!item.imageUrl) return null;
  return (
    <Image
      src={item.imageUrl}
      alt=""
      width={16}
      height={16}
      className="h-4 w-4 shrink-0 rounded-full object-cover"
      unoptimized
    />
  );
}

function ExchangeLogo({ item }: { item: PulseItem }) {
  if (!item.exchangeLogoUrl) return null;
  return (
    <Image
      src={item.exchangeLogoUrl}
      alt=""
      width={14}
      height={14}
      className="h-3.5 w-3.5 shrink-0 object-contain"
      unoptimized
    />
  );
}

function PulseChip({ item, emphasizeTokenIdentity }: { item: PulseItem; emphasizeTokenIdentity?: boolean }) {
  const showChange = item.kind === 'token' && typeof item.change24h === 'number';
  const title = emphasizeTokenIdentity ? item.name || item.label : item.label;
  const showTokenLogo = item.kind === 'token' && Boolean(item.imageUrl);

  return (
    <Link
      href={item.href}
      className="group inline-flex shrink-0 items-center gap-2 border border-sic-border/80 bg-sic-surface/70 px-2.5 py-1 transition-colors hover:border-sic-primary/40 hover:bg-sic-primary-muted"
    >
      {emphasizeTokenIdentity ? (
        <>
          <ChainLogo item={item} />
          <TokenLogo
            chain={item.chainId}
            address={item.tokenAddress}
            symbol={item.label}
            logoUrl={item.imageUrl}
            size={16}
            rounded="full"
          />
          <span className="max-w-[140px] truncate text-[11px] font-medium text-sic-foreground">{title}</span>
          {item.label && item.name && item.label !== item.name.toUpperCase() && item.label !== item.name ? (
            <span className="font-mono text-[10px] text-sic-muted">{item.label}</span>
          ) : null}
        </>
      ) : (
        <>
          <ExchangeLogo item={item} />
          {showTokenLogo ? <TokenAvatar item={item} /> : null}
          <span className="font-mono text-[9px] tracking-[0.16em] text-sic-primary uppercase">{item.tag}</span>
          <span className="font-mono text-[11px] text-sic-foreground">{item.label}</span>
        </>
      )}
      {item.meta ? <span className="font-mono text-[10px] text-sic-muted">{item.meta}</span> : null}
      {showChange ? <TokenChange change24h={item.change24h!} /> : null}
    </Link>
  );
}

function MarqueeRow({
  title,
  items,
  direction,
  durationSec,
  emphasizeTokenIdentity,
  titleDelayMs = 0,
}: {
  title: string;
  items: PulseItem[];
  direction: 'left' | 'right';
  durationSec: number;
  emphasizeTokenIdentity?: boolean;
  titleDelayMs?: number;
}) {
  const loop = [...items, ...items];

  return (
    <div className="flex items-stretch border-b border-sic-border/60 last:border-b-0">
      <div className="flex w-[7.5rem] shrink-0 items-center border-r border-sic-border/60 bg-sic-surface/90 px-3 sm:w-36">
        <span className="font-mono text-[9px] tracking-[0.2em] text-sic-muted uppercase sm:text-[10px]">
          <MarketingTypeOut text={title} speed={90} delayMs={titleDelayMs} />
        </span>
      </div>

      <div className="sic-marquee group relative min-w-0 flex-1 overflow-hidden py-1.5">
        <div
          className={cn(
            'sic-marquee-track flex w-max gap-2 px-2',
            direction === 'left' ? 'sic-marquee-left' : 'sic-marquee-right',
          )}
          style={{ ['--marquee-duration' as string]: `${durationSec}s` }}
        >
          {loop.map((item, index) => (
            <PulseChip
              key={`${item.id}-${index}`}
              item={item}
              emphasizeTokenIdentity={emphasizeTokenIdentity}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function MarketPulseMarquee({ pulse }: { pulse: MarketPulse }) {
  return (
    <div className="relative z-10 mt-3 border-y border-sic-border bg-sic-background/95 backdrop-blur-md sm:mt-4">
      <div className="sr-only" aria-live="polite">
        Live market pulse
      </div>
      {STRIPS.map((strip, i) => (
        <MarqueeRow
          key={strip.key}
          title={strip.title}
          items={pulse[strip.key]}
          direction={strip.direction}
          durationSec={strip.durationSec}
          emphasizeTokenIdentity={strip.key === 'hotTokens'}
          titleDelayMs={200 + i * 400}
        />
      ))}
    </div>
  );
}
