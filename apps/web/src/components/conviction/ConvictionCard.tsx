'use client';

import { BadgeCheck } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { InfoTip } from '@/components/conviction/InfoTip';
import { TradeTokenIcon } from '@/components/trade/TradeTokenIcon';
import type { PublicConviction } from '@/lib/convictions';
import { chainBadgeLabel, formatTradeUsd } from '@/lib/trade-token-ui';

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function sizeLabel(card: PublicConviction): string | null {
  if (card.size.mode === 'exact') return formatTradeUsd(card.size.usd);
  if (card.size.mode === 'bucket') return card.size.label;
  return null;
}

function holdingLabel(card: PublicConviction): string {
  // Prefer live holding view over a stale EXITED DB flag.
  if (card.holding === 'holding') return 'Still holding';
  if (card.holding === 'exited') return 'Exited';
  if (card.holding === 'frozen') return 'Snapshot';
  if (card.status === 'EXITED') return 'Exited';
  return 'Verified buy';
}

function formatMcap(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return formatTradeUsd(n);
}

export function ConvictionCard({
  card,
  className,
}: {
  card: PublicConviction;
  className?: string;
}) {
  const size = sizeLabel(card);
  const holding = holdingLabel(card);
  const price = formatTradeUsd(card.priceUsd);
  const mcap = formatMcap(card.marketCapUsd);
  const exited = card.holding === 'exited' || (card.holding !== 'holding' && card.status === 'EXITED');
  const pnl =
    card.pnlPct != null && Number.isFinite(card.pnlPct)
      ? `${card.pnlPct > 0 ? '+' : ''}${card.pnlPct.toFixed(1)}%`
      : null;

  return (
    <article
      className={cn(
        'overflow-hidden border border-sic-primary/35 bg-sic-surface shadow-[0_12px_40px_rgba(0,0,0,0.35)]',
        className,
      )}
    >
      <div className="flex items-start gap-3 bg-gradient-to-br from-sic-primary-muted/55 to-transparent px-4 py-3.5">
        <TradeTokenIcon
          address={card.token.mint}
          symbol={card.token.symbol}
          chain={card.token.chain}
          size={40}
        />
        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 font-mono text-[9px] tracking-[0.18em] text-sic-primary uppercase">
            <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2} />
            Conviction Call-out
            <InfoTip
              label="Verified buy"
              text="Specko attested this buy from its custodial Trade wallet. The badge is not a wallet address or transaction."
            />
          </p>
          <p className="mt-0.5 font-display text-2xl tracking-wide text-sic-foreground">
            ${card.token.symbol}
          </p>
          <p className="mt-0.5 text-xs text-sic-muted">
            {chainBadgeLabel(card.token.chain)}
            {card.token.name && card.token.name !== card.token.symbol
              ? ` · ${card.token.name}`
              : ''}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-sic-border/70 bg-sic-border/70">
        <div className="bg-sic-surface px-4 py-3">
          <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
            Trader
            <InfoTip
              label="About trader"
              text="Public Specko tag (@username). Never a legal/full name or wallet address."
            />
          </dt>
          <dd className="mt-1 truncate text-sm text-sic-foreground">@{card.handle}</dd>
        </div>
        <div className="bg-sic-surface px-4 py-3">
          <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
            Bought
            <InfoTip
              label="About bought date"
              text="When Specko recorded the fill. Not a transaction hash — explorers cannot use this to find the wallet."
            />
          </dt>
          <dd className="mt-1 text-sm text-sic-foreground">{formatWhen(card.boughtAt)}</dd>
        </div>
        {size ? (
          <div className="bg-sic-surface px-4 py-3">
            <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
              Size
              <InfoTip
                label="About size"
                text={
                  card.size.mode === 'exact'
                    ? 'USD notional at fill. On a tiny token this can still be matched on-chain.'
                    : 'A size bucket, not the exact fill, so the trade cannot be uniquely matched on-chain.'
                }
              />
            </dt>
            <dd className="mt-1 font-mono text-sm text-sic-foreground">{size}</dd>
          </div>
        ) : null}
        {price ? (
          <div className="bg-sic-surface px-4 py-3">
            <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
              Price
              <InfoTip label="About price" text="Live mark in USD when available. Not your entry." />
            </dt>
            <dd className="mt-1 font-mono text-sm text-sic-foreground">{price}</dd>
          </div>
        ) : null}
        {mcap ? (
          <div className="bg-sic-surface px-4 py-3">
            <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
              Market cap
              <InfoTip
                label="About market cap"
                text="Live market capitalization when available. Independent of your bag size."
              />
            </dt>
            <dd className="mt-1 font-mono text-sm text-sic-foreground">{mcap}</dd>
          </div>
        ) : null}
        <div className="bg-sic-surface px-4 py-3">
          <dt className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
            Status
            <InfoTip
              label="About holding status"
              text="Still holding: live and you have not sold. Snapshot: frozen at publish. Exited: you sold after going live. Quantity is never shown."
            />
          </dt>
          <dd
            className={cn(
              'mt-1 text-sm',
              exited ? 'text-sic-muted' : 'text-sic-primary',
            )}
          >
            {holding}
            {pnl ? <span className="ml-1.5 font-mono text-xs text-sic-muted">{pnl}</span> : null}
          </dd>
        </div>
      </dl>

      {card.note ? (
        <p className="border-t border-sic-border/70 px-4 py-3 text-sm leading-relaxed text-sic-foreground">
          {card.note}
        </p>
      ) : null}

      <p className="flex w-full items-center gap-1 border-t border-sic-border/70 px-4 py-2 font-mono text-[10px] text-sic-muted">
        Verified by Specko · wallet private
        <InfoTip
          label="About verification fingerprint"
          text="Checksum of the attestation. It is not a wallet, tx hash, or amount. Anyone can check the card; nobody can reverse it to your address."
        />
        <span>· {card.fingerprint}</span>
      </p>
    </article>
  );
}
