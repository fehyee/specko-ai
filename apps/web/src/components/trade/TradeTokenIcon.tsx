'use client';

import Image from 'next/image';
import { useState } from 'react';

import { resolveTradeTokenIcon, tokenSymbolFromAddress } from '@/lib/trade-token-ui';

export function TradeTokenIcon({
  address,
  symbol,
  chain,
  logo,
  size = 36,
}: {
  address?: string | null;
  symbol?: string | null;
  chain?: string | null;
  logo?: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  const label = (symbol || tokenSymbolFromAddress(address)).slice(0, 3).toUpperCase();
  const src = !broken
    ? resolveTradeTokenIcon({ address, symbol, chain, logo })
    : null;

  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-sic-border bg-sic-surface-elevated shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
      style={{ width: size, height: size }}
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
          style={{ fontSize: Math.max(9, size * 0.28) }}
        >
          {label}
        </span>
      )}
    </span>
  );
}
