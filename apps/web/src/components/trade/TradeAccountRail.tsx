'use client';

import { useState } from 'react';
import { Button, cn } from '@sic-ai/ui';
import { Check, Copy, ExternalLink, Loader2, Wallet, X } from 'lucide-react';

import { SicSelect } from '@/components/ui/SicSelect';
import { useToast } from '@/components/ui/toast';
import { TradeChainIcon, TradeChainOptionLabel } from '@/components/trade/TradeChainIcon';
import { TradeDepositModal } from '@/components/trade/TradeDepositModal';
import { TradePositionsPanel } from '@/components/trade/TradePositionsPanel';
import { TradeTokenIcon } from '@/components/trade/TradeTokenIcon';
import {
  addWithdrawWhitelist,
  cancelStrategyOrder,
  orderIdFromOpenOrder,
  pauseCopyTask,
  stopCopyTask,
  type CopyTradeTask,
  type TradeBootstrap,
  type TradeHolding,
  type TradeOpenOrder,
  tradeCustodyLabel,
  tradeStatusLabel,
} from '@/lib/trade';
import { filterTradeLaunchWallets, isTradeLaunchChain } from '@/lib/trade-chain-matrix';
import { chainBadgeLabel, formatTradeUsd, tokenSymbolFromAddress } from '@/lib/trade-token-ui';

type MobileTab = 'chat' | 'orders' | 'wallet';

function shortAddr(value: string) {
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function chainLabel(chain: string) {
  return chainBadgeLabel(chain);
}

function CopyAddressButton({
  address,
  chain,
  className,
}: {
  address: string;
  chain?: string;
  className?: string;
}) {
  const { push: pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      title="Copy address"
      aria-label={`Copy ${chainLabel(chain ?? '')} address`}
      className={cn(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center border border-sic-border text-sic-muted transition-colors hover:border-sic-primary/40 hover:text-sic-foreground',
        className,
      )}
      onClick={() => {
        void navigator.clipboard.writeText(address).then(() => {
          setCopied(true);
          pushToast({
            tone: 'success',
            title: 'Copied',
            description: `${chainLabel(chain ?? 'wallet')} address copied.`,
          });
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-sic-primary" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function WalletsList({ wallets }: { wallets: Array<{ chain: string; address: string }> }) {
  const launch = filterTradeLaunchWallets(wallets);
  if (launch.length === 0) {
    return <p className="mt-2 text-sm text-sic-muted">No wallets yet.</p>;
  }
  return (
    <ul className="mt-2 space-y-2">
      {launch.map((w) => (
        <li
          key={`${w.chain}-${w.address}`}
          className="flex items-center gap-2 border border-sic-border px-2.5 py-2"
        >
          <TradeChainIcon chain={w.chain} size={22} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-sic-foreground">{chainLabel(w.chain)}</p>
            <p className="truncate font-mono text-[11px] text-sic-muted" title={w.address}>
              {shortAddr(w.address)}
            </p>
          </div>
          <CopyAddressButton address={w.address} chain={w.chain} />
        </li>
      ))}
    </ul>
  );
}

function WithdrawSheet({
  open,
  onClose,
  handoffUrl,
  wallets,
  allowlist,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  handoffUrl?: string;
  wallets: Array<{ chain: string; address: string }>;
  allowlist: Array<{ chain: string; address: string; label: string | null; status: string }>;
  onAdded?: () => void;
}) {
  const { push: pushToast } = useToast();
  const chainOptions =
    wallets.length > 0
      ? filterTradeLaunchWallets(wallets).map((w) => ({
          value: w.chain,
          label: <TradeChainOptionLabel chain={w.chain} label={chainLabel(w.chain)} />,
        }))
      : (['robinhood', 'sol', 'eth', 'bsc'] as const).map((c) => ({
          value: c,
          label: <TradeChainOptionLabel chain={c} label={chainLabel(c)} />,
        }));
  const [chain, setChain] = useState(
    () =>
      wallets.find((w) => w.chain === 'robinhood')?.chain ??
      wallets[0]?.chain ??
      'robinhood',
  );
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const selectedChain = chainOptions.some((o) => o.value === chain)
    ? chain
    : chainOptions[0]?.value ?? 'robinhood';

  const visibleAllowlist = allowlist.filter(
    (row) =>
      row.chain === selectedChain ||
      (selectedChain === 'sol' && row.chain === 'solana') ||
      (selectedChain === 'solana' && row.chain === 'sol'),
  );

  async function onAddAllowlist() {
    if (!address.trim()) return;
    setBusy(true);
    try {
      await addWithdrawWhitelist(selectedChain, address.trim(), label.trim() || undefined);
      pushToast({ tone: 'success', title: 'Allowlist', description: 'Address added.' });
      setAddress('');
      setLabel('');
      onAdded?.();
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: 'Allowlist',
        description: err instanceof Error ? err.message : 'Failed',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="w-full max-w-md overflow-visible border border-sic-border bg-sic-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-primary uppercase">
              Withdraw
            </p>
            <p className="mt-1 text-sm text-sic-muted">
              Add allowlist addresses, then say in chat:{' '}
              <span className="font-mono text-sic-foreground">
                Withdraw 0.01 SOL to &lt;address&gt;
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sic-muted hover:text-sic-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 space-y-2">
          <div className="relative z-[110]">
            <p className="mb-1.5 font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
              Chain
            </p>
            <SicSelect
              className="w-full"
              buttonClassName="h-10 px-3"
              menuClassName="z-[120]"
              aria-label="Withdraw chain"
              value={selectedChain}
              onChange={setChain}
              options={chainOptions}
            />
          </div>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Destination address"
            className="w-full border border-sic-border bg-sic-background px-3 py-2 font-mono text-sm"
          />
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (optional)"
            className="w-full border border-sic-border bg-sic-background px-3 py-2 text-sm"
          />
          <Button type="button" className="w-full" disabled={busy} onClick={() => void onAddAllowlist()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add to allowlist'}
          </Button>
          <div className="border-t border-sic-border pt-3">
            <p className="mb-1.5 font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
              Allowlisted on {chainLabel(selectedChain)}
            </p>
            {visibleAllowlist.length === 0 ? (
              <p className="text-xs text-sic-muted">None yet — add an address above.</p>
            ) : (
              <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                {visibleAllowlist.map((row) => (
                  <li
                    key={`${row.chain}:${row.address}`}
                    className="flex items-center justify-between gap-2 font-mono text-xs text-sic-foreground"
                  >
                    <span className="truncate" title={row.address}>
                      {row.label ? `${row.label} · ` : ''}
                      {shortAddr(row.address)}
                    </span>
                    <span className="shrink-0 text-[10px] text-sic-muted">{row.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {handoffUrl ? (
            <a
              href={handoffUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 border border-sic-border py-2 text-xs text-sic-muted hover:text-sic-foreground"
            >
              Legacy withdraw handoff
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <p className="text-center text-[11px] text-sic-muted">
              Confirm in chat — funds leave your Specko trading wallet on-chain.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function formatHoldingRows(holdings: unknown): TradeHolding[] {
  if (!Array.isArray(holdings)) return [];
  return holdings.filter(
    (item): item is TradeHolding => Boolean(item) && typeof item === 'object',
  );
}

function BalancesList({ balances }: { balances: TradeBootstrap['rail']['balances'] }) {
  const launchBalances = balances.filter((b) => isTradeLaunchChain(b.chain));
  const [chain, setChain] = useState(
    () =>
      launchBalances.find((b) => b.chain === 'robinhood')?.chain ??
      launchBalances[0]?.chain ??
      'robinhood',
  );

  if (launchBalances.length === 0) {
    return <p className="mt-2 text-sm text-sic-muted">No balances loaded yet.</p>;
  }

  const selected = launchBalances.find((b) => b.chain === chain) ?? launchBalances[0];
  if (!selected) {
    return <p className="mt-2 text-sm text-sic-muted">No balances loaded yet.</p>;
  }
  const preview = formatHoldingRows(selected.holdings);
  const totalUsd = formatTradeUsd(selected.totalUsd);

  return (
    <div className="mt-2 space-y-2">
      <SicSelect
        className="w-full"
        buttonClassName="h-9 px-2.5 text-xs"
        aria-label="Balance chain"
        value={selected.chain}
        onChange={setChain}
        options={launchBalances.map((b) => ({
          value: b.chain,
          label: <TradeChainOptionLabel chain={b.chain} label={chainLabel(b.chain)} />,
        }))}
      />
      <div className="border border-sic-border px-2.5 py-2 text-xs">
        <div className="flex items-center gap-2">
          <TradeChainIcon chain={selected.chain} size={18} />
          <p
            className="min-w-0 flex-1 truncate font-mono text-sic-foreground"
            title={selected.wallet}
          >
            {shortAddr(selected.wallet)}
          </p>
          {totalUsd ? (
            <p className="shrink-0 font-mono text-[11px] text-sic-muted">{totalUsd}</p>
          ) : null}
          <CopyAddressButton address={selected.wallet} chain={selected.chain} />
        </div>
        {preview.length === 0 ? (
          <p className="mt-1 text-sic-muted">Empty — use Deposit to fund this chain.</p>
        ) : (
          <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
            {preview.map((h, i) => {
              const symbol =
                h.symbol || h.name || tokenSymbolFromAddress(h.address, 'Token');
              const balance =
                h.balance != null && h.balance !== '' ? String(h.balance) : '—';
              const usd = formatTradeUsd(h.usdValue);
              return (
                <li
                  key={`${h.address ?? symbol}-${balance}-${i}`}
                  className="flex items-center gap-2"
                >
                  <TradeTokenIcon
                    address={h.address}
                    symbol={h.symbol}
                    chain={selected.chain}
                    logo={h.logo}
                    size={22}
                  />
                  <span className="min-w-0 flex-1 truncate text-sic-foreground">{symbol}</span>
                  <span className="shrink-0 text-right font-mono text-sic-muted">
                    <span className="block text-sic-foreground">{balance}</span>
                    {usd ? <span className="block text-[10px]">{usd}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function OpenOrdersList({
  orders,
  onCancel,
  cancellingId,
}: {
  orders: TradeOpenOrder[];
  onCancel: (chain: string, orderId: string) => void;
  cancellingId: string | null;
}) {
  if (orders.length === 0) {
    return <p className="mt-2 text-sm text-sic-muted">No open orders.</p>;
  }
  return (
    <ul className="mt-2 space-y-2">
      {orders.map((order) => {
        const orderId = orderIdFromOpenOrder(order);
        const orderChain = String(order.chain ?? 'sol');
        return (
          <li key={orderId || JSON.stringify(order)} className="border border-sic-border px-2 py-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-sic-foreground">
                  {orderId ? shortAddr(orderId) : 'Order'}
                </p>
                <p className="text-sic-muted">
                  {order.sub_order_type ?? 'strategy'} · {orderChain}
                  {order.check_price ? ` @ ${order.check_price}` : ''}
                </p>
              </div>
              {orderId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={cancellingId === orderId}
                  onClick={() => onCancel(orderChain, orderId)}
                >
                  {cancellingId === orderId ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    'Cancel'
                  )}
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CopyTasksList({
  tasks,
  onPause,
  onStop,
  busyId,
}: {
  tasks: CopyTradeTask[];
  onPause: (id: string) => void;
  onStop: (id: string) => void;
  busyId: string | null;
}) {
  if (tasks.length === 0) {
    return <p className="mt-2 text-sm text-sic-muted">No active copy tasks.</p>;
  }
  return (
    <ul className="mt-2 space-y-2">
      {tasks.map((task) => (
        <li key={task.id} className="border border-sic-border px-2 py-2 text-xs">
          <p className="font-mono text-sic-foreground">{shortAddr(task.targetWallet)}</p>
          <p className="text-sic-muted">
            {task.chain} · {task.status}
            {task.lastMirroredAt
              ? ` · last mirror ${new Date(task.lastMirroredAt).toLocaleString()}`
              : ' · waiting for target buys'}
          </p>
          <div className="mt-2 flex gap-1">
            {task.status === 'ARMED' ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busyId === task.id}
                onClick={() => onPause(task.id)}
              >
                Pause
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busyId === task.id}
              onClick={() => onStop(task.id)}
            >
              Stop
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TradeAccountRail({
  bootstrap,
  mobileTab,
  onEnable,
  enabling,
  onRefresh,
  showOrdersOnly,
}: {
  bootstrap: TradeBootstrap;
  mobileTab?: MobileTab;
  onEnable?: () => void;
  enabling?: boolean;
  onRefresh?: () => void;
  showOrdersOnly?: boolean;
}) {
  const { push: pushToast } = useToast();
  const { account, rail, executionProvider, gmgnHandoffUrl } = bootstrap;
  const isSelfCustody =
    executionProvider === 'turnkey_lifi' || account.provider === 'SELF_CUSTODY';
  const setupRequired =
    account.status === 'PENDING_SETUP' ||
    account.status === 'SUSPENDED' ||
    account.wallets.length === 0;
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [copyBusyId, setCopyBusyId] = useState<string | null>(null);

  async function handleCancelOrder(orderChain: string, orderId: string) {
    setCancellingId(orderId);
    try {
      await cancelStrategyOrder(orderChain, orderId);
      pushToast({ tone: 'success', title: 'Cancelled', description: 'Order cancelled.' });
      onRefresh?.();
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: 'Cancel failed',
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setCancellingId(null);
    }
  }

  async function handlePauseCopy(id: string) {
    setCopyBusyId(id);
    try {
      await pauseCopyTask(id);
      onRefresh?.();
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: 'Pause failed',
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setCopyBusyId(null);
    }
  }

  async function handleStopCopy(id: string) {
    setCopyBusyId(id);
    try {
      await stopCopyTask(id);
      onRefresh?.();
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: 'Stop failed',
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setCopyBusyId(null);
    }
  }

  const ordersSection = (
    <section>
      <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Open orders</p>
      <OpenOrdersList
        orders={rail.openOrders}
        cancellingId={cancellingId}
        onCancel={(orderChain, orderId) => void handleCancelOrder(orderChain, orderId)}
      />
    </section>
  );

  const body = showOrdersOnly ? (
    <div className="flex h-full min-h-0 flex-col px-4 py-4">{ordersSection}</div>
  ) : (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-sic-border px-4 py-3">
        <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Account</p>
        <p className="mt-1 font-display text-sm tracking-wide text-sic-foreground capitalize">
          {tradeCustodyLabel(bootstrap)} · {tradeStatusLabel(account.status)}
        </p>
      </div>
      {setupRequired ? (
        <div className="border-b border-sic-border px-4 py-4">
          <p className="text-sm leading-relaxed text-sic-muted">
            {account.status === 'SUSPENDED'
              ? 'Your trading wallet needs to be re-enabled. Tap Enable, then deposit before your first swap.'
              : 'Enable trading to provision your Specko trading wallet. Deposit before your first swap.'}
          </p>
          <Button type="button" className="mt-3 w-full" disabled={enabling} onClick={onEnable}>
            {enabling ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enable Specko Trade'}
          </Button>
        </div>
      ) : null}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {!setupRequired ? (
          <TradePositionsPanel
            enabled
            chains={filterTradeLaunchWallets(account.wallets).map((w) => w.chain)}
          />
        ) : null}
        {!setupRequired ? (
          <section>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Wallets
            </p>
            <WalletsList wallets={account.wallets} />
          </section>
        ) : null}
        <section>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Balances</p>
          <BalancesList balances={rail.balances} />
        </section>
        {ordersSection}
        <section>
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Copy tasks</p>
          <CopyTasksList
            tasks={rail.copyTasks}
            busyId={copyBusyId}
            onPause={(id) => void handlePauseCopy(id)}
            onStop={(id) => void handleStopCopy(id)}
          />
        </section>
        <section className="flex flex-wrap gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={setupRequired}
            onClick={() => setDepositOpen(true)}
          >
            <Wallet className="mr-1.5 h-3.5 w-3.5" />
            Deposit
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={setupRequired}
            onClick={() => setWithdrawOpen(true)}
          >
            Withdraw
          </Button>
        </section>
      </div>
      <TradeDepositModal
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        initialWallets={account.wallets}
      />
      <WithdrawSheet
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        handoffUrl={isSelfCustody ? undefined : gmgnHandoffUrl}
        wallets={account.wallets}
        allowlist={account.withdrawWhitelist ?? []}
        onAdded={() => onRefresh?.()}
      />
    </div>
  );

  if (mobileTab) {
    return (
      <div className={cn('flex min-h-0 flex-1 flex-col lg:hidden', mobileTab !== 'wallet' && 'hidden')}>
        {body}
      </div>
    );
  }

  if (showOrdersOnly) {
    return (
      <div className="flex min-h-0 flex-1 flex-col border-t border-sic-border lg:hidden">{body}</div>
    );
  }

  return (
    <aside
      data-tour="portfolio-rail"
      className="hidden h-full min-h-0 w-72 shrink-0 border-l border-sic-border bg-sic-surface/50 lg:flex lg:flex-col"
    >
      {body}
    </aside>
  );
}
