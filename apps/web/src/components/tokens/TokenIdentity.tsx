'use client';

import type { ReactNode } from 'react';

import { cn } from '@sic-ai/ui';

import { TokenLogo } from '@/components/tokens/TokenLogo';

function chainBadgeLabel(chain?: string | null): string | null {
  const c = (chain ?? '').trim().toLowerCase();
  if (!c) return null;
  if (c === 'robinhood' || c === 'rh' || c === 'hood') return 'RH';
  if (c === 'solana' || c === 'sol') return 'SOL';
  if (c === 'ethereum' || c === 'eth' || c === 'mainnet') return 'ETH';
  if (c === 'binance' || c === 'bsc' || c === 'bnb') return 'BSC';
  if (c === 'arbitrum' || c === 'arb') return 'ARB';
  if (c === 'optimism' || c === 'op') return 'OP';
  if (c === 'polygon' || c === 'matic') return 'POL';
  if (c === 'base') return 'BASE';
  if (c === 'avalanche' || c === 'avax') return 'AVAX';
  return c.slice(0, 4).toUpperCase();
}

type TokenIdentityProps = {
  chain?: string | null;
  address?: string | null;
  symbol?: string | null;
  logoUrl?: string | null;
  /** Pill beside the symbol — string label, custom node (e.g. chain logo), or null to hide. */
  badge?: ReactNode;
  showChainBadge?: boolean;
  /** Second line under the symbol (price, chain, etc.). */
  subtitle?: ReactNode;
  size?: number;
  className?: string;
  symbolClassName?: string;
};

export function TokenIdentity({
  chain,
  address,
  symbol,
  logoUrl,
  badge,
  showChainBadge = true,
  subtitle,
  size = 36,
  className,
  symbolClassName,
}: TokenIdentityProps) {
  const label = (symbol || '').trim() || 'TOKEN';

  let pill: ReactNode = null;
  if (badge === null) {
    pill = null;
  } else if (badge !== undefined) {
    if (typeof badge === 'string') {
      const text = badge.trim();
      pill = text ? (
        <span className="shrink-0 rounded-md border border-sic-border/80 bg-sic-surface px-1.5 py-0.5 font-mono text-[9px] tracking-wide text-sic-muted uppercase">
          {text}
        </span>
      ) : null;
    } else {
      pill = (
        <span className="inline-flex h-5 shrink-0 items-center justify-center rounded-md border border-sic-border/80 bg-sic-surface px-1">
          {badge}
        </span>
      );
    }
  } else if (showChainBadge) {
    const text = chainBadgeLabel(chain);
    pill = text ? (
      <span className="shrink-0 rounded-md border border-sic-border/80 bg-sic-surface px-1.5 py-0.5 font-mono text-[9px] tracking-wide text-sic-muted uppercase">
        {text}
      </span>
    ) : null;
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <TokenLogo
        chain={chain}
        address={address}
        symbol={label}
        logoUrl={logoUrl}
        size={size}
        rounded="full"
        className="border-sic-border/80 bg-sic-surface/80 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]"
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              'truncate text-[15px] font-semibold tracking-tight text-sic-foreground',
              symbolClassName,
            )}
          >
            {label}
          </span>
          {pill}
        </div>
        {subtitle != null && subtitle !== '' ? (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] leading-snug text-sic-muted">
            {subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
}
