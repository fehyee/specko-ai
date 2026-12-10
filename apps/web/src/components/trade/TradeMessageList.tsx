'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Button, cn } from '@sic-ai/ui';
import {
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  Timer,
} from 'lucide-react';

import { ChatSpaceWatermark } from '@/components/brand/ChatSpaceWatermark';
import { ChatMarkdown } from '@/components/investigate/ChatMarkdown';
import { CallOutButton } from '@/components/conviction/ConvictionComposer';
import { TradeChainIcon } from '@/components/trade/TradeChainIcon';
import { TradeTokenIcon } from '@/components/trade/TradeTokenIcon';
import { resolveExplorerLink } from '@/lib/explorer';
import type { TradeBalanceRow, TradeCardMeta, TradeHolding, TradeMessage } from '@/lib/trade';
import { parseTradeCardMeta } from '@/lib/trade';
import {
  chainBadgeLabel,
  formatTradeUsd,
  mintFromTradeSymbol,
  parseAmountLabel,
  tokenSymbolFromAddress,
} from '@/lib/trade-token-ui';
import { useToast } from '@/components/ui/toast';

function useQuoteSecondsLeft(expiresAt?: string) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() => {
    if (!expiresAt) return null;
    return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000));
  });

  useEffect(() => {
    if (!expiresAt) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  return secondsLeft;
}

function shortHash(value: string, head = 6, tail = 6) {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

function asHoldings(raw: unknown): TradeHolding[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is TradeHolding => Boolean(item) && typeof item === 'object',
  );
}

function HoldingRow({
  holding,
  chain,
  compact,
}: {
  holding: TradeHolding;
  chain: string;
  compact?: boolean;
}) {
  const symbol =
    holding.symbol ||
    holding.name ||
    tokenSymbolFromAddress(holding.address, 'Token');
  const balance = holding.balance != null && holding.balance !== '' ? String(holding.balance) : '—';
  const usd = formatTradeUsd(holding.usdValue);
  const price = formatTradeUsd(holding.priceUsd);

  return (
    <div className={cn('flex items-center gap-2.5', compact ? 'py-1' : 'py-1.5')}>
      <TradeTokenIcon
        address={holding.address}
        symbol={holding.symbol}
        chain={chain}
        logo={holding.logo}
        size={compact ? 24 : 32}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-sic-foreground">{symbol}</p>
        {price ? (
          <p className="font-mono text-[10px] text-sic-muted">{price}</p>
        ) : holding.name && holding.name !== symbol ? (
          <p className="truncate text-[10px] text-sic-muted">{holding.name}</p>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <p className="font-mono text-sm text-sic-foreground">{balance}</p>
        {usd ? <p className="font-mono text-[10px] text-sic-muted">{usd}</p> : null}
      </div>
    </div>
  );
}

function BalancesCard({ card }: { card: NonNullable<TradeCardMeta['card']> }) {
  const { push: pushToast } = useToast();
  const rows = (card.balances ?? []) as TradeBalanceRow[];
  const funded = rows.filter((r) => asHoldings(r.holdings).length > 0);
  const totalUsd = formatTradeUsd(card.totalUsd);

  if (funded.length === 0) {
    return (
      <div className="border border-sic-border bg-sic-surface px-4 py-3">
        <p className="font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
          Balances
        </p>
        <p className="mt-2 text-sm text-sic-muted">No positions yet — deposit to get started.</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden border border-sic-border bg-sic-surface">
      <div className="flex items-center justify-between gap-3 border-b border-sic-border/70 px-4 py-3">
        <div>
          <p className="font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
            Portfolio
          </p>
          <p className="mt-0.5 text-xs text-sic-muted">
            {funded.length} chain{funded.length === 1 ? '' : 's'}
          </p>
        </div>
        {totalUsd ? (
          <p className="font-mono text-lg font-semibold text-sic-foreground">{totalUsd}</p>
        ) : null}
      </div>
      <div className="divide-y divide-sic-border/60">
        {funded.map((row) => {
          const holdings = asHoldings(row.holdings);
          const rowUsd = formatTradeUsd(row.totalUsd);
          return (
            <div key={`${row.chain}-${row.wallet}`} className="px-4 py-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <TradeChainIcon chain={row.chain} size={22} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-sic-foreground">
                      {chainBadgeLabel(row.chain)}
                    </p>
                    <p className="font-mono text-[10px] text-sic-muted">
                      {shortHash(row.wallet, 4, 4)}
                    </p>
                  </div>
                  <button
                    type="button"
                    title="Copy address"
                    aria-label={`Copy ${chainBadgeLabel(row.chain)} address`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-sic-border text-sic-muted transition-colors hover:border-sic-primary/40 hover:text-sic-foreground"
                    onClick={() => {
                      void navigator.clipboard.writeText(row.wallet).then(() => {
                        pushToast({
                          tone: 'success',
                          title: 'Copied',
                          description: `${chainBadgeLabel(row.chain)} address copied.`,
                        });
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
                {rowUsd ? (
                  <p className="font-mono text-xs text-sic-muted">{rowUsd}</p>
                ) : null}
              </div>
              <div className="max-h-80 space-y-0.5 overflow-y-auto">
                {holdings.map((h, i) => (
                  <HoldingRow
                    key={`${h.address ?? h.symbol ?? i}-${h.balance}`}
                    holding={h}
                    chain={row.chain}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {Array.isArray(card.emptyChains) && card.emptyChains.length > 0 ? (
        <p className="border-t border-sic-border/70 px-4 py-2 text-[11px] text-sic-muted">
          No positions on {card.emptyChains.join(', ')}
        </p>
      ) : null}
    </div>
  );
}

function SwapLeg({
  side,
  amountDisplay,
  tokenAddress,
  chain,
  accent,
}: {
  side: 'sell' | 'buy';
  amountDisplay?: string | null;
  tokenAddress?: string | null;
  chain?: string | null;
  accent?: boolean;
}) {
  const parsed = parseAmountLabel(amountDisplay);
  const symbol =
    parsed.symbol ||
    tokenSymbolFromAddress(tokenAddress) ||
    (side === 'sell' ? 'SOL' : 'TOKEN');

  return (
    <div
      className={cn(
        'relative rounded-2xl border px-3.5 py-3.5',
        accent
          ? 'border-sic-primary/35 bg-gradient-to-br from-sic-primary-muted/50 to-sic-background'
          : 'border-sic-border bg-sic-background/70',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
          {side === 'sell' ? 'You sell' : 'You buy'}
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sic-border/80 bg-sic-surface/80 px-2 py-0.5">
          <TradeTokenIcon address={tokenAddress} symbol={symbol} chain={chain} size={18} />
          <span className="font-mono text-[11px] font-medium text-sic-foreground">{symbol}</span>
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="min-w-0 truncate font-display text-3xl tracking-wide text-sic-foreground tabular-nums">
          {parsed.amount}
        </p>
        <TradeTokenIcon address={tokenAddress} symbol={symbol} chain={chain} size={40} />
      </div>
    </div>
  );
}

function HashRow({
  label,
  value,
  chain,
  kind,
}: {
  label: string;
  value: string;
  chain?: string;
  kind: 'tx' | 'address';
}) {
  const { push: toast } = useToast();
  const link = resolveExplorerLink({
    kind: kind === 'tx' ? 'tx' : 'address',
    value,
    chain: chain ?? 'sol',
  });
  const href =
    link?.href ??
    (kind === 'tx' && /^[1-9A-HJ-NP-Za-km-z]{64,128}$/.test(value)
      ? `https://solscan.io/tx/${value}`
      : null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast({ tone: 'success', title: 'Copied', description: `${label} copied.` });
    } catch {
      toast({ tone: 'danger', title: 'Copy failed', description: 'Clipboard unavailable.' });
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-sic-border/80 bg-sic-background/50 px-3 py-2">
      <div className="min-w-0">
        <p className="font-mono text-[9px] tracking-[0.16em] text-sic-muted uppercase">{label}</p>
        <p className="mt-0.5 truncate font-mono text-xs text-sic-foreground">{shortHash(value)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-7 w-7 items-center justify-center text-sic-muted transition-colors hover:text-sic-foreground"
          aria-label={`Copy ${label}`}
        >
          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted transition-colors hover:text-sic-primary"
            aria-label={`Open ${label} in explorer`}
          >
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
          </a>
        ) : null}
      </div>
    </div>
  );
}

function QuoteExpiryBar({ secondsLeft, total = 90 }: { secondsLeft: number; total?: number }) {
  const ratio = Math.max(0, Math.min(1, secondsLeft / total));
  const urgent = secondsLeft <= 15;
  return (
    <div className="mt-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wide uppercase',
            urgent ? 'text-sic-danger' : 'text-sic-muted',
          )}
        >
          <Timer className="h-3 w-3" strokeWidth={1.75} />
          {secondsLeft}s left
        </span>
        <span className="font-mono text-[10px] text-sic-muted">quote lock</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-sic-border/60">
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-1000 ease-linear',
            urgent ? 'bg-sic-danger' : 'bg-sic-primary',
          )}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

function QuoteCard({
  card,
  messageId,
  confirmingId,
  onConfirm,
}: {
  card: NonNullable<TradeCardMeta['card']>;
  messageId: string;
  confirmingId: string | null;
  onConfirm?: (messageId: string, confirmId: string, totpCode?: string) => void;
}) {
  const secondsLeft = useQuoteSecondsLeft(card.expiresAt);
  const confirmId = card.confirmId;
  const expired = secondsLeft === 0;
  const canConfirm = Boolean(
    confirmId && card.executable !== false && onConfirm && !expired,
  );
  const pay = card.inputAmountDisplay || card.inputAmount;
  const receive = card.estimatedOutput;
  const chain = card.chain ?? 'sol';

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border bg-sic-surface shadow-[0_12px_40px_rgba(0,0,0,0.35)]',
        expired ? 'border-sic-danger/40' : 'border-sic-border',
      )}
    >
      <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-3.5">
        <div>
          <p className="font-display text-base tracking-wide text-sic-foreground">Swap</p>
          <p className="mt-0.5 font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
            {chainBadgeLabel(chain)}
          </p>
        </div>
        {secondsLeft != null ? (
          <span
            className={cn(
              'inline-flex min-w-[3.5rem] items-center justify-center rounded-full px-2.5 py-1 font-mono text-sm font-semibold tabular-nums',
              expired || secondsLeft <= 15
                ? 'bg-sic-danger/15 text-sic-danger'
                : 'bg-sic-primary-muted text-sic-primary',
            )}
          >
            {expired ? '0' : secondsLeft}s
          </span>
        ) : null}
      </div>

      <div className="relative px-3 pb-3 pt-2">
        <SwapLeg
          side="sell"
          amountDisplay={pay}
          tokenAddress={card.inputToken}
          chain={chain}
        />

        <div className="relative z-[1] -my-3 flex justify-center">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-sic-border bg-sic-surface text-sic-primary shadow-md">
            <ArrowDown className="h-4 w-4" strokeWidth={2} />
          </span>
        </div>

        <SwapLeg
          side="buy"
          amountDisplay={receive}
          tokenAddress={card.outputToken}
          chain={chain}
          accent
        />

        {card.minOutput ? (
          <p className="mt-2 px-1 text-[11px] text-sic-muted">
            Min received · {card.minOutput}
          </p>
        ) : null}

        {card.fees ? (
          <div className="mt-3 space-y-1.5 rounded-xl border border-sic-border/70 bg-sic-background/40 px-3 py-2.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-sic-muted">Rate</span>
              <span className="font-mono text-sic-foreground">
                {pay && receive ? `${pay} → ${receive}` : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-sic-muted">Max slippage</span>
              <span className="font-mono text-sic-foreground">
                {card.fees.slippageBps != null
                  ? `${(card.fees.slippageBps / 100).toFixed(2)}%`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-sic-muted">Network</span>
              <span className="font-mono text-sic-foreground">
                {card.fees.networkFeeEstimate ?? '—'}
              </span>
            </div>
          </div>
        ) : null}

        {secondsLeft != null && confirmId ? (
          expired ? (
            <p className="mt-3 text-center text-xs text-sic-danger">
              Quote expired — request a new swap.
            </p>
          ) : (
            <QuoteExpiryBar secondsLeft={secondsLeft} />
          )
        ) : null}

        {confirmId ? (
          <Button
            type="button"
            className="mt-3 h-11 w-full rounded-xl text-sm font-semibold"
            disabled={card.executable === false || confirmingId === confirmId || expired}
            onClick={() => (canConfirm ? onConfirm?.(messageId, confirmId) : undefined)}
          >
            {confirmingId === confirmId ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : expired ? (
              'Quote expired'
            ) : card.executable === false ? (
              'Confirm (pending execution)'
            ) : (
              `Swap ${parseAmountLabel(pay).symbol || 'tokens'}`
            )}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function ExecutionCard({ card }: { card: NonNullable<TradeCardMeta['card']> }) {
  const chain = card.chain ?? 'sol';
  const tx = card.txHash;
  const orderId = card.orderId;
  const sell = parseAmountLabel(card.inputAmountDisplay);
  const buy = parseAmountLabel(card.estimatedOutput);
  const isWithdraw = /withdraw/i.test(card.title ?? '');
  const boughtMint =
    (card.outputToken ?? '').trim() || mintFromTradeSymbol(buy.symbol, chain) || '';
  const canCallOut = !isWithdraw;

  return (
    <div className="overflow-hidden rounded-2xl border border-sic-primary/30 bg-sic-surface shadow-[0_12px_40px_rgba(0,0,0,0.3)]">
      <div className="flex items-start gap-3 bg-gradient-to-br from-sic-primary-muted/55 to-transparent px-4 py-3.5">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sic-primary/45 bg-sic-background text-sic-primary">
          <CheckCircle2 className="h-4.5 w-4.5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[9px] tracking-[0.18em] text-sic-primary uppercase">
            Swap complete
          </p>
          <p className="mt-0.5 font-display text-lg tracking-wide text-sic-foreground">
            {card.title ?? 'Submitted on-chain'}
          </p>
          <p className="mt-1 text-xs text-sic-muted">{chainBadgeLabel(chain)}</p>
        </div>
      </div>

      {(card.inputAmountDisplay || card.estimatedOutput) && (
        <div className="flex items-center gap-3 border-b border-sic-border/70 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TradeTokenIcon
              address={card.inputToken}
              symbol={sell.symbol}
              chain={chain}
              size={28}
            />
            <div className="min-w-0">
              <p className="font-mono text-[9px] text-sic-muted uppercase">Sold</p>
              <p className="truncate font-mono text-sm text-sic-foreground">
                {sell.amount} {sell.symbol}
              </p>
            </div>
          </div>
          <ArrowDown className="h-4 w-4 shrink-0 rotate-[-90deg] text-sic-primary" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TradeTokenIcon
              address={card.outputToken}
              symbol={buy.symbol}
              chain={chain}
              size={28}
            />
            <div className="min-w-0">
              <p className="font-mono text-[9px] text-sic-muted uppercase">Bought</p>
              <p className="truncate font-mono text-sm text-sic-primary">
                {buy.amount} {buy.symbol}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-2 px-3 py-3">
        {tx ? <HashRow label="Transaction" value={tx} chain={chain} kind="tx" /> : null}
        {orderId && orderId !== tx ? (
          <HashRow label="Order" value={orderId} chain={chain} kind="tx" />
        ) : null}
        {canCallOut ? (
          <div className="border-t border-sic-border/70 pt-2">
            <CallOutButton
              draft={{
                chain,
                tokenMint: boughtMint,
                tokenSymbol: buy.symbol || tokenSymbolFromAddress(boughtMint, 'Token'),
                executionOrderId: orderId || tx,
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GenericTradeCard({
  cardType,
  card,
  messageId,
  confirmingId,
  onConfirm,
}: {
  cardType: string;
  card: NonNullable<TradeCardMeta['card']>;
  messageId: string;
  confirmingId: string | null;
  onConfirm?: (messageId: string, confirmId: string, totpCode?: string) => void;
}) {
  const confirmId = card.confirmId;
  const needsTotp = card.kind === 'withdraw' && card.totpRequired === true;
  const [totpCode, setTotpCode] = useState('');
  const totpReady = !needsTotp || /^\d{6}$/.test(totpCode);
  const canConfirm = Boolean(confirmId && card.executable !== false && onConfirm && totpReady);

  return (
    <div className="border border-sic-border bg-sic-surface px-3 py-3 text-sm">
      <p className="font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
        {cardType.replace(/_/g, ' ')}
      </p>
      {card.kind ? (
        <p className="mt-1 text-xs text-sic-muted">{card.kind.replace(/_/g, ' ')}</p>
      ) : null}
      {card.title ? <p className="mt-2 font-medium text-sic-foreground">{card.title}</p> : null}
      {card.body ? <p className="mt-1 text-sic-muted">{card.body}</p> : null}
      {card.note ? <p className="mt-2 text-xs text-sic-muted">{card.note}</p> : null}
      {needsTotp ? (
        <label className="mt-3 block">
          <span className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
            Authenticator code
          </span>
          <input
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6-digit code"
            className="mt-1 h-10 w-full border border-sic-border bg-sic-background px-3 font-mono text-sm tracking-[0.2em] text-sic-foreground outline-none focus:border-sic-primary/50"
          />
        </label>
      ) : null}
      {confirmId ? (
        <Button
          type="button"
          size="sm"
          className="mt-3"
          disabled={card.executable === false || confirmingId === confirmId || !totpReady}
          onClick={() => (canConfirm ? onConfirm?.(messageId, confirmId, needsTotp ? totpCode : undefined) : undefined)}
        >
          {confirmingId === confirmId ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : card.executable === false ? (
            'Confirm (pending execution)'
          ) : (
            'Confirm'
          )}
        </Button>
      ) : null}
    </div>
  );
}

function cardSectionLabel(cardType: string): string {
  if (cardType === 'quote_card') return 'Confirmation';
  if (cardType === 'execution_result') return 'Fill';
  if (cardType === 'balances_card') return 'Balances';
  return cardType.replace(/_/g, ' ');
}

function cardSectionSummary(
  cardType: string,
  card: NonNullable<TradeCardMeta['card']>,
): string {
  if (cardType === 'quote_card') {
    const pay = card.inputAmountDisplay || card.inputAmount;
    const receive = card.estimatedOutput;
    if (pay && receive) return `${pay} → ${receive}`;
    return 'Swap quote';
  }
  if (cardType === 'execution_result') {
    return card.title ?? 'Submitted on-chain';
  }
  if (cardType === 'balances_card' || card.kind === 'balances') {
    return formatTradeUsd(card.totalUsd) ?? 'Portfolio';
  }
  return card.title || card.body || card.kind?.replace(/_/g, ' ') || 'Details';
}

function TradeInlineCard({
  message,
  confirmingId,
  onConfirm,
}: {
  message: TradeMessage;
  confirmingId: string | null;
  onConfirm?: (messageId: string, confirmId: string, totpCode?: string) => void;
}) {
  const meta = parseTradeCardMeta(message.metadata);
  const card = meta?.card;
  if (!meta?.cardType || !card) return null;

  if (meta.cardType === 'quote_card') {
    return (
      <QuoteCard
        card={card}
        messageId={message.id}
        confirmingId={confirmingId}
        onConfirm={onConfirm}
      />
    );
  }

  if (meta.cardType === 'execution_result') {
    return <ExecutionCard card={card} />;
  }

  if (meta.cardType === 'balances_card' || card.kind === 'balances') {
    return <BalancesCard card={card} />;
  }

  return (
    <GenericTradeCard
      cardType={meta.cardType}
      card={card}
      messageId={message.id}
      confirmingId={confirmingId}
      onConfirm={onConfirm}
    />
  );
}

function CollapsibleSection({
  label,
  summary,
  defaultOpen,
  children,
}: {
  label: string;
  summary?: string;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);

  return (
    <div className="overflow-hidden border border-sic-border/80 bg-sic-surface/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-sic-surface-elevated/40"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-sic-muted" strokeWidth={1.75} />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-sic-muted" strokeWidth={1.75} />
        )}
        <span className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
          {label}
        </span>
        {!open && summary ? (
          <span className="min-w-0 flex-1 truncate text-xs text-sic-muted">{summary}</span>
        ) : null}
      </button>
      {open ? <div className="border-t border-sic-border/70 p-0">{children}</div> : null}
    </div>
  );
}

function previewLine(text: string, max = 72): string {
  const one = text.replace(/\s+/g, ' ').trim();
  if (!one) return '';
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

export function TradeMessageList({
  messages,
  confirmingId,
  onConfirm,
}: {
  messages: TradeMessage[];
  confirmingId: string | null;
  onConfirm?: (messageId: string, confirmId: string, totpCode?: string) => void;
}) {
  if (messages.length === 0) {
    return (
      <div className="relative flex min-h-[min(22rem,50vh)] flex-col items-center justify-center px-4 py-8 text-center">
        <ChatSpaceWatermark emphasis="strong" />
        <div className="relative z-[1]">
          <p className="font-display text-lg tracking-wide text-sic-foreground">Specko Trade</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-sic-muted">
            Say what you want to trade. Specko quotes it, shows every fee, you confirm once, it executes.
          </p>
        </div>
      </div>
    );
  }

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'USER') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) lastUserIdx = messages.length - 1;

  return (
    <div className="space-y-3 px-3 py-4 sm:px-4">
      {messages.map((message, index) => {
        const isUser = message.role === 'USER';
        const isCurrent = index >= lastUserIdx;
        const meta = !isUser ? parseTradeCardMeta(message.metadata) : null;
        const hideMarkdown =
          meta?.cardType === 'quote_card' ||
          meta?.cardType === 'execution_result' ||
          meta?.cardType === 'balances_card';
        const hasCard = Boolean(meta?.cardType && meta.card);

        return (
          <div
            key={message.id}
            className={cn(
              'min-w-0 max-w-[min(100%,28rem)] space-y-2 overflow-hidden transition-opacity sm:max-w-[92%]',
              isUser ? 'ml-auto' : 'mr-auto',
              isCurrent ? 'opacity-100' : 'opacity-45',
            )}
          >
            {isUser ? (
              <CollapsibleSection
                label="You"
                summary={previewLine(message.content)}
                defaultOpen={isCurrent}
              >
                <p className="px-3 py-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-sic-foreground">
                  {message.content}
                </p>
              </CollapsibleSection>
            ) : (
              <>
                {!hideMarkdown ? (
                  <CollapsibleSection
                    label="Specko Trade"
                    summary={previewLine(message.content)}
                    defaultOpen={isCurrent}
                  >
                    <div className="px-3 py-2.5">
                      <ChatMarkdown content={message.content} />
                    </div>
                  </CollapsibleSection>
                ) : null}
                {hasCard && meta?.cardType && meta.card ? (
                  <CollapsibleSection
                    label={cardSectionLabel(meta.cardType)}
                    summary={cardSectionSummary(meta.cardType, meta.card)}
                    defaultOpen={isCurrent}
                  >
                    <div className="p-2">
                      <TradeInlineCard
                        message={message}
                        confirmingId={confirmingId}
                        onConfirm={onConfirm}
                      />
                      {meta.cardType === 'quote_card' ? (
                        <p className="mt-1.5 px-1 font-mono text-[10px] text-sic-muted">
                          Confirm within 90s · irreversible once submitted
                        </p>
                      ) : null}
                    </div>
                  </CollapsibleSection>
                ) : null}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
