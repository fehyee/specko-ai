'use client';

import Image from 'next/image';
import { useState } from 'react';

import { cn } from '@sic-ai/ui';

import { chainBadgeLabel, tradeChainLogoSrc } from '@/lib/trade-token-ui';

export function TradeChainIcon({
  chain,
  size = 18,
  className,
}: {
  chain?: string | null;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const src = !broken ? tradeChainLogoSrc(chain) : null;
  const label = chainBadgeLabel(chain);

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-sic-border bg-sic-surface-elevated',
        className,
      )}
      style={{ width: size, height: size }}
      title={label}
    >
      {src ? (
        <Image
          src={src}
          alt={label}
          width={size}
          height={size}
          className="h-full w-full object-cover"
          unoptimized
          onError={() => setBroken(true)}
        />
      ) : (
        <span
          className="font-mono font-semibold text-sic-primary"
          style={{ fontSize: Math.max(8, size * 0.36) }}
        >
          {label.slice(0, 2).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export function TradeChainOptionLabel({
  chain,
  label,
}: {
  chain: string;
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <TradeChainIcon chain={chain} size={16} />
      <span>{label ?? chainBadgeLabel(chain)}</span>
    </span>
  );
}
