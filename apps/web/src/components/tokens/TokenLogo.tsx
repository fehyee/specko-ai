'use client';

import { useState } from 'react';

import { cn } from '@sic-ai/ui';

import { tokenLogoProxyUrl } from '@/lib/token-logo';

type TokenLogoProps = {
  chain?: string | null;
  address?: string | null;
  symbol?: string | null;
  /** Optional upstream logo from market rank / profile. */
  logoUrl?: string | null;
  size?: number;
  className?: string;
  rounded?: 'none' | 'sm' | 'full';
};

export function TokenLogo({
  chain,
  address,
  symbol,
  logoUrl,
  size = 36,
  className,
  rounded = 'none',
}: TokenLogoProps) {
  const [broken, setBroken] = useState(false);
  const label = (symbol || '?').trim().slice(0, 3).toUpperCase() || '?';
  const src = broken ? null : tokenLogoProxyUrl({ chain, address, src: logoUrl });

  const radius =
    rounded === 'full' ? 'rounded-full' : rounded === 'sm' ? 'rounded-sm' : '';

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-sic-border bg-sic-surface',
        radius,
        className,
      )}
      style={{ width: size, height: size }}
    >
      {src ? (
        // Same-origin proxy — intentional <img> for arbitrary upstream bytes.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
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
