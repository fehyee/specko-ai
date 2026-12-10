'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@sic-ai/ui';
import { Copy, Loader2, X } from 'lucide-react';

import { SicSelect } from '@/components/ui/SicSelect';
import { useToast } from '@/components/ui/toast';
import { TradeChainOptionLabel } from '@/components/trade/TradeChainIcon';
import { fetchTradeDeposit, qrCodeUrl } from '@/lib/trade';
import { filterTradeLaunchWallets } from '@/lib/trade-chain-matrix';
import { chainBadgeLabel } from '@/lib/trade-token-ui';

function chainLabel(chain: string) {
  return chainBadgeLabel(chain);
}

function nativeAssetHint(chain: string) {
  const hints: Record<string, string> = {
    sol: 'SOL (and USDC if supported)',
    robinhood: 'ETH, USDG, or WETH',
    eth: 'ETH, USDC, USDT, or WETH',
    bsc: 'BNB, USDT, USDC, or WBNB',
  };
  return hints[chain.toLowerCase()] ?? 'supported assets on this network only';
}

type DepositWallet = { chain: string; address: string; label?: string | null };

export function TradeDepositModal({
  open,
  onClose,
  initialWallets,
}: {
  open: boolean;
  onClose: () => void;
  /** Prefer account wallets from bootstrap so the dropdown appears immediately. */
  initialWallets?: DepositWallet[];
}) {
  const { push: pushToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [wallets, setWallets] = useState<DepositWallet[]>(
    () => filterTradeLaunchWallets(initialWallets ?? []),
  );
  const [disclaimer, setDisclaimer] = useState('');
  const [selectedChain, setSelectedChain] = useState(
    () =>
      filterTradeLaunchWallets(initialWallets ?? []).find((w) => w.chain === 'robinhood')?.chain ??
      filterTradeLaunchWallets(initialWallets ?? [])[0]?.chain ??
      'robinhood',
  );

  useEffect(() => {
    if (!open) return;

    if (initialWallets && initialWallets.length > 0) {
      const launch = filterTradeLaunchWallets(initialWallets);
      setWallets(launch);
      const preferred =
        launch.find((w) => w.chain === 'robinhood')?.chain ?? launch[0]?.chain;
      if (preferred) setSelectedChain(preferred);
    }

    let cancelled = false;
    setLoading(true);
    void fetchTradeDeposit()
      .then((data) => {
        if (cancelled) return;
        const launch = filterTradeLaunchWallets(data.wallets);
        setWallets(launch);
        setDisclaimer(data.disclaimer);
        const preferred =
          launch.find((w) => w.chain === 'robinhood')?.chain ?? launch[0]?.chain;
        if (preferred) setSelectedChain(preferred);
      })
      .catch((err) => {
        if (cancelled) return;
        if (!(initialWallets && initialWallets.length > 0)) {
          pushToast({
            tone: 'danger',
            title: 'Deposit',
            description: err instanceof Error ? err.message : 'Failed to load addresses',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, initialWallets, pushToast]);

  const options = useMemo(
    () =>
      wallets.map((w) => ({
        value: w.chain,
        label: <TradeChainOptionLabel chain={w.chain} label={chainLabel(w.chain)} />,
      })),
    [wallets],
  );

  const selected = wallets.find((w) => w.chain === selectedChain) ?? wallets[0];

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="relative z-[101] w-full max-w-md overflow-visible border border-sic-border bg-sic-surface p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-primary uppercase">
              Deposit
            </p>
            <p className="mt-1 text-sm text-sic-muted">
              Pick one chain from the dropdown — one address, one QR.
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

        {loading && wallets.length === 0 ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-sic-primary" />
          </div>
        ) : !selected ? (
          <p className="mt-6 text-sm text-sic-muted">
            No deposit wallets yet. Enable Specko Trade first.
          </p>
        ) : (
          <div className="mt-4 space-y-4 overflow-visible">
            <div className="relative z-[110]">
              <p className="mb-1.5 font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
                Chain
              </p>
              <SicSelect
                className="w-full"
                buttonClassName="h-10 px-3"
                menuClassName="z-[120]"
                aria-label="Deposit chain"
                value={selected.chain}
                onChange={setSelectedChain}
                options={options}
              />
            </div>

            <div className="border border-sic-border bg-sic-background/40 px-3 py-4 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrCodeUrl(selected.address)}
                alt={`QR for ${selected.chain} deposit`}
                className="mx-auto border border-sic-border bg-white p-2"
                width={180}
                height={180}
              />
              <p className="mt-3 break-all font-mono text-xs leading-relaxed text-sic-foreground">
                {selected.address}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3 w-full"
                onClick={() => {
                  void navigator.clipboard.writeText(selected.address);
                  pushToast({
                    tone: 'success',
                    title: 'Copied',
                    description: `${chainLabel(selected.chain)} address copied.`,
                  });
                }}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy {chainLabel(selected.chain)} address
              </Button>
            </div>

            <p className="border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-sic-foreground">
              Send only <span className="font-medium">{nativeAssetHint(selected.chain)}</span> on{' '}
              <span className="font-medium">{chainLabel(selected.chain)}</span>. Wrong network =
              lost funds.
            </p>

            {disclaimer ? (
              <p className="text-xs leading-relaxed text-sic-muted">{disclaimer}</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
