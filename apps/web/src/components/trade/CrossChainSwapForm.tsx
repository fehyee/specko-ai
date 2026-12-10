'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeftRight, Check, ChevronDown, Loader2, Settings2, X } from 'lucide-react';

import { Button, cn } from '@sic-ai/ui';

import { TradeChainIcon, TradeChainOptionLabel } from '@/components/trade/TradeChainIcon';
import { TradeTokenIcon } from '@/components/trade/TradeTokenIcon';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { SicSelect } from '@/components/ui/SicSelect';
import {
  executeCustodySwap,
  fetchSwapTokens,
  isNativeSwapAddress,
  lookupSwapToken,
  mergeSwapTokenLists,
  quoteCustodySwap,
  type SwapQuote,
  type SwapTokenOption,
  type TradeBootstrap,
  type TradeHolding,
} from '@/lib/trade';
import { TRADE_CHAIN_MATRIX, isTradeLaunchChain } from '@/lib/trade-chain-matrix';

const CHAINS = TRADE_CHAIN_MATRIX.filter((chain) => isTradeLaunchChain(chain.id)).map((chain) => ({
  id: chain.id,
  label: chain.label.replace(/ Chain$/i, ''),
}));

const SLIPPAGE_PRESETS = [10, 50, 100] as const;

type PickerMode = 'from' | 'to' | null;
type Stage = 'form' | 'confirm';

function shortAddress(value: string) {
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function walletFor(bootstrap: TradeBootstrap, chain: string) {
  return bootstrap.account.wallets.find((wallet) => wallet.chain === chain)?.address ?? null;
}

function holdingsForChain(bootstrap: TradeBootstrap, chain: string): TradeHolding[] {
  const row = bootstrap.rail.balances.find((item) => item.chain === chain);
  if (!row || !Array.isArray(row.holdings)) return [];
  return row.holdings.filter(
    (item): item is TradeHolding =>
      Boolean(item) &&
      typeof item === 'object' &&
      Number(String((item as TradeHolding).balance ?? 0).replace(/,/g, '')) > 0,
  );
}

function sameToken(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function tokenKey(token: { address?: string | null; symbol?: string | null }) {
  return (token.address || token.symbol || '').toLowerCase();
}

function sameSwapToken(
  chain: string,
  a: { address?: string | null; symbol?: string | null },
  b: { address?: string | null; symbol?: string | null },
) {
  if (sameToken(tokenKey(a), tokenKey(b))) return true;
  return (
    isNativeSwapAddress(chain, a.address || a.symbol) &&
    isNativeSwapAddress(chain, b.address || b.symbol)
  );
}

function holdingAsSwapToken(item: TradeHolding): SwapTokenOption {
  return {
    address: item.address || item.symbol || '',
    symbol: item.symbol || 'TOKEN',
    name: item.name || item.symbol || 'Token',
    decimals: item.decimals ?? 18,
    logoURI: item.logo,
  };
}

export function CrossChainSwapForm({
  bootstrap,
  onEnable,
  enabling,
  onDone,
}: {
  bootstrap: TradeBootstrap;
  onEnable: () => void;
  enabling: boolean;
  onDone: () => void;
}) {
  const chainOptions = CHAINS.map((chain) => ({
    value: chain.id,
    label: <TradeChainOptionLabel chain={chain.id} label={chain.label} />,
  }));

  const [fromChain, setFromChain] = useState('robinhood');
  const [toChain, setToChain] = useState('eth');
  const [fromToken, setFromToken] = useState<SwapTokenOption | null>(null);
  const [toToken, setToToken] = useState<SwapTokenOption | null>(null);
  const [amount, setAmount] = useState('');
  const [slippageBps, setSlippageBps] = useState(50);
  const [customSlippage, setCustomSlippage] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [picker, setPicker] = useState<PickerMode>(null);
  const [stage, setStage] = useState<Stage>('form');
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const fromHoldings = useMemo(
    () => holdingsForChain(bootstrap, fromChain),
    [bootstrap, fromChain],
  );

  const fromListed = useQuery({
    queryKey: ['trade', 'swap-tokens', fromChain],
    queryFn: () => fetchSwapTokens(fromChain),
  });

  const toTokens = useQuery({
    queryKey: ['trade', 'swap-tokens', toChain],
    queryFn: () => fetchSwapTokens(toChain),
  });

  const fromOptions = useMemo(
    () =>
      mergeSwapTokenLists(
        fromChain,
        fromHoldings.map(holdingAsSwapToken),
        fromListed.data,
      ),
    [fromChain, fromHoldings, fromListed.data],
  );

  const toOptions = useMemo(
    () => mergeSwapTokenLists(toChain, toTokens.data),
    [toChain, toTokens.data],
  );

  useEffect(() => {
    if (!fromOptions.length) {
      setFromToken(null);
      return;
    }
    setFromToken((current) => {
      if (current && fromOptions.some((row) => sameSwapToken(fromChain, row, current))) {
        return current;
      }
      const firstHolding = fromHoldings[0];
      if (firstHolding) {
        const match = fromOptions.find((row) => sameSwapToken(fromChain, row, firstHolding));
        if (match) return match;
        return holdingAsSwapToken(firstHolding);
      }
      return fromOptions[0]!;
    });
  }, [fromChain, fromHoldings, fromOptions]);

  useEffect(() => {
    if (!toOptions.length) return;
    setToToken((current) => {
      if (current && toOptions.some((row) => sameSwapToken(toChain, row, current))) {
        return current;
      }
      const stable = toOptions.find((token) => /^(USDC|USDT|USDG)$/i.test(token.symbol));
      return stable ?? toOptions[Math.min(1, toOptions.length - 1)] ?? toOptions[0]!;
    });
  }, [toChain, toOptions]);

  const quoteKey = `${fromChain}|${toChain}|${fromToken?.address ?? ''}|${toToken?.address ?? ''}|${amount}|${slippageBps}`;
  useEffect(() => {
    setQuote(null);
    setResult(null);
    setStage('form');
  }, [quoteKey]);

  const fromAddress = walletFor(bootstrap, fromChain);
  const toAddress = walletFor(bootstrap, toChain);
  const ready = bootstrap.account.status === 'ACTIVE' && Boolean(fromAddress && toAddress);

  const selectedFromBalance = fromHoldings.find((row) =>
    fromToken ? sameSwapToken(fromChain, row, fromToken) : false,
  );
  const balanceLabel =
    selectedFromBalance?.balance != null ? String(selectedFromBalance.balance) : null;

  function flipLegs() {
    const nextFrom = toChain;
    const nextTo = fromChain;
    const nextFromToken = toToken;
    const nextToToken = fromToken;
    setFromChain(nextFrom);
    setToChain(nextTo);
    setFromToken(nextFromToken);
    setToToken(nextToToken);
    setAmount('');
  }

  async function onQuote() {
    if (!fromToken || !toToken) return;
    setError(null);
    setResult(null);
    setQuoting(true);
    try {
      const next = await quoteCustodySwap({
        fromChain,
        toChain,
        fromToken: fromToken.address,
        toToken: toToken.address,
        amount,
        slippageBps,
      });
      setQuote(next);
      setStage('confirm');
    } catch (err) {
      setQuote(null);
      setStage('form');
      setError(err instanceof Error ? err.message : 'Could not quote this swap');
    } finally {
      setQuoting(false);
    }
  }

  async function onSwap() {
    if (!quote) return;
    setError(null);
    setSending(true);
    try {
      const filled = await executeCustodySwap(quote.confirmId);
      setResult(
        filled.hash
          ? `Submitted ${filled.amountIn ?? ''} ${filled.fromSymbol} → ${filled.amountOut ?? ''} ${filled.toSymbol}. ${shortAddress(filled.hash)}`
          : 'Swap submitted.',
      );
      setQuote(null);
      setAmount('');
      setStage('form');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Swap failed');
    } finally {
      setSending(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="font-display text-xl tracking-wide text-sic-foreground">Cross-chain swap</p>
        <p className="mt-2 max-w-md text-sm text-sic-muted">
          Enable Specko Trade to swap between your Specko custody wallets.
        </p>
        <Button type="button" className="mt-6" disabled={enabling} onClick={onEnable}>
          {enabling ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enable Specko Trade'}
        </Button>
      </div>
    );
  }

  return (
    <div
      data-tour="portfolio-swap"
      className="relative flex min-h-0 flex-1 justify-center overflow-y-auto px-4 py-6"
    >
      <div className="w-full max-w-[420px]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">
              Cross-chain
            </p>
            <h2 className="mt-1 font-display text-xl tracking-wide text-sic-foreground">Swap</h2>
          </div>
          <button
            type="button"
            aria-label="Slippage settings"
            onClick={() => setSettingsOpen((open) => !open)}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center border border-sic-border text-sic-muted hover:text-sic-foreground',
              settingsOpen && 'border-sic-primary/50 text-sic-primary',
            )}
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>

        {settingsOpen ? (
          <div className="mt-3 border border-sic-border bg-sic-surface/50 p-3">
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Max slippage
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SLIPPAGE_PRESETS.map((bps) => (
                <button
                  key={bps}
                  type="button"
                  onClick={() => {
                    setSlippageBps(bps);
                    setCustomSlippage('');
                  }}
                  className={cn(
                    'border px-2.5 py-1 font-mono text-[11px]',
                    slippageBps === bps && !customSlippage
                      ? 'border-sic-primary bg-sic-primary/10 text-sic-primary'
                      : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                  )}
                >
                  {(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%
                </button>
              ))}
              <label className="flex items-center gap-1 border border-sic-border px-2 py-1">
                <input
                  value={customSlippage}
                  onChange={(event) => {
                    const next = event.target.value.replace(/[^\d.]/g, '');
                    setCustomSlippage(next);
                    const pct = Number(next);
                    if (Number.isFinite(pct) && pct > 0 && pct <= 5) {
                      setSlippageBps(Math.round(pct * 100));
                    }
                  }}
                  inputMode="decimal"
                  placeholder="Custom"
                  className="w-14 bg-transparent font-mono text-[11px] text-sic-foreground outline-none"
                />
                <span className="font-mono text-[11px] text-sic-muted">%</span>
              </label>
            </div>
          </div>
        ) : null}

        <div className="mt-4 space-y-1">
          <SwapCard
            title="From"
            wallet={fromAddress!}
            chain={fromChain}
            chainOptions={chainOptions}
            onChain={setFromChain}
            token={fromToken}
            amount={amount}
            onAmount={setAmount}
            amountEditable
            balance={balanceLabel}
            onMax={balanceLabel ? () => setAmount(balanceLabel) : undefined}
            onPickToken={() => setPicker('from')}
          />

          <div className="relative z-10 -my-3.5 flex justify-center">
            <button
              type="button"
              aria-label="Switch from and to"
              onClick={flipLegs}
              className="group inline-flex h-10 w-10 items-center justify-center rounded-full border border-sic-border bg-sic-surface-elevated text-sic-foreground shadow-[0_0_0_4px_var(--sic-background)] transition-colors hover:border-sic-primary/50 hover:bg-sic-primary hover:text-sic-background"
            >
              <ArrowDown className="h-4 w-4 transition-transform duration-200 group-hover:rotate-180" />
            </button>
          </div>

          <SwapCard
            title="To"
            wallet={toAddress!}
            chain={toChain}
            chainOptions={chainOptions}
            onChain={setToChain}
            token={toToken}
            amount={quote?.amountOut ?? ''}
            amountEditable={false}
            placeholder={quoting ? 'Fetching…' : '0'}
            onPickToken={() => setPicker('to')}
          />
        </div>

        {quote && stage === 'confirm' ? (
          <div className="mt-4 border border-sic-border bg-sic-surface/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-sic-primary uppercase">
                Review swap
              </p>
              <p className="font-mono text-[10px] text-sic-muted">
                {(quote.slippageBps ?? slippageBps) / 100}% slip
              </p>
            </div>
            <p className="mt-2 text-sm text-sic-foreground">
              {quote.amountIn} {quote.fromSymbol}
              <span className="text-sic-muted"> → </span>
              {quote.amountOut} {quote.toSymbol}
            </p>
            {quote.amountOutMin ? (
              <p className="mt-1 text-xs text-sic-muted">
                Minimum received {quote.amountOutMin} {quote.toSymbol}
              </p>
            ) : null}
            {quote.route?.length ? (
              <div className="mt-3 space-y-1.5 border-t border-sic-border pt-3">
                <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
                  Route
                </p>
                {quote.route.map((step, index) => (
                  <div
                    key={`${step.tool}-${index}`}
                    className="flex items-center gap-2 text-xs text-sic-foreground"
                  >
                    <ArrowLeftRight className="h-3 w-3 shrink-0 text-sic-muted" />
                    <span className="min-w-0 flex-1 truncate">
                      {step.tool}
                      {step.fromSymbol && step.toSymbol
                        ? ` · ${step.fromSymbol} → ${step.toSymbol}`
                        : ''}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-sic-muted uppercase">
                      {step.type}
                    </span>
                  </div>
                ))}
              </div>
            ) : quote.tool ? (
              <p className="mt-2 text-xs text-sic-muted">Route · {quote.tool}</p>
            ) : null}
            <p className="mt-3 text-[11px] text-sic-muted">
              Confirm within 90 seconds. Funds leave your Specko custody wallet. This cannot be undone.
            </p>
          </div>
        ) : null}

        {error ? (
          <p className="mt-3 break-words border border-sic-danger/40 bg-sic-danger/10 px-2 py-1.5 text-sm text-sic-danger">
            {error}
          </p>
        ) : null}
        {result ? (
          <p className="mt-3 flex items-start gap-2 border border-sic-primary/30 bg-sic-primary/10 px-2 py-1.5 text-sm text-sic-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-sic-primary" />
            <span>{result}</span>
          </p>
        ) : null}

        <div className="mt-4 flex gap-2">
          {stage === 'confirm' && quote ? (
            <>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                disabled={sending}
                onClick={() => {
                  setStage('form');
                  setQuote(null);
                }}
              >
                Back
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={sending}
                onClick={() => void onSwap()}
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm swap'}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              className="w-full"
              disabled={
                quoting ||
                !amount.trim() ||
                !fromToken ||
                !toToken ||
                Number(amount) <= 0
              }
              onClick={() => void onQuote()}
            >
              {quoting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Review quote'}
            </Button>
          )}
        </div>
      </div>

      {picker ? (
        <TokenPicker
          mode={picker}
          chain={picker === 'from' ? fromChain : toChain}
          holdings={picker === 'from' ? fromHoldings : undefined}
          listed={picker === 'from' ? fromOptions : toOptions}
          listedLoading={
            picker === 'from' ? fromListed.isLoading && !fromOptions.length : toTokens.isLoading
          }
          selected={picker === 'from' ? fromToken?.address : toToken?.address}
          onClose={() => setPicker(null)}
          onSelect={(token) => {
            if (picker === 'from') setFromToken(token);
            else setToToken(token);
            setPicker(null);
          }}
        />
      ) : null}
    </div>
  );
}

function SwapCard({
  title,
  wallet,
  chain,
  chainOptions,
  onChain,
  token,
  amount,
  onAmount,
  amountEditable,
  placeholder = '0',
  balance,
  onMax,
  onPickToken,
}: {
  title: string;
  wallet: string;
  chain: string;
  chainOptions: { value: string; label: React.ReactNode }[];
  onChain: (value: string) => void;
  token: SwapTokenOption | null;
  amount: string;
  onAmount?: (value: string) => void;
  amountEditable: boolean;
  placeholder?: string;
  balance?: string | null;
  onMax?: () => void;
  onPickToken: () => void;
}) {
  return (
    <div className="border border-sic-border bg-sic-surface/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">{title}</p>
        <div className="flex min-w-0 items-center gap-2">
          <p
            className="max-w-[7.5rem] truncate font-mono text-[10px] text-sic-muted sm:max-w-[9rem]"
            title={wallet}
          >
            {shortAddress(wallet)}
          </p>
          <SicSelect
            aria-label={`${title} chain`}
            value={chain}
            onChange={onChain}
            options={chainOptions}
            className="w-[148px] shrink-0"
            buttonClassName="h-8 px-2 text-[11px]"
          />
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        {amountEditable ? (
          <input
            value={amount}
            onChange={(event) => onAmount?.(event.target.value.replace(/[^\d.]/g, ''))}
            inputMode="decimal"
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent font-display text-3xl tracking-wide text-sic-foreground outline-none placeholder:text-sic-muted/40"
          />
        ) : (
          <p
            className={cn(
              'min-w-0 flex-1 font-display text-3xl tracking-wide',
              amount ? 'text-sic-foreground' : 'text-sic-muted/40',
            )}
          >
            {amount || placeholder}
          </p>
        )}

        <button
          type="button"
          onClick={onPickToken}
          className="inline-flex shrink-0 items-center gap-2 border border-sic-border bg-sic-background px-2.5 py-2 hover:border-sic-primary/40"
        >
          {token ? (
            <TradeTokenIcon
              address={token.address}
              symbol={token.symbol}
              chain={chain}
              logo={token.logoURI}
              size={24}
            />
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-sic-border text-[10px] text-sic-muted">
              ?
            </span>
          )}
          <span className="font-mono text-sm text-sic-foreground">{token?.symbol ?? 'Select'}</span>
          <ChevronDown className="h-3.5 w-3.5 text-sic-muted" />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-sic-muted">
        <p className="inline-flex items-center gap-1.5">
          <TradeChainIcon chain={chain} size={14} />
          {CHAINS.find((item) => item.id === chain)?.label ?? chain}
        </p>
        {balance != null ? (
          <button
            type="button"
            onClick={onMax}
            className="font-mono hover:text-sic-primary"
            disabled={!onMax}
          >
            Balance {balance}
            {onMax ? ' · Max' : ''}
          </button>
        ) : (
          <span className="font-mono">No balance</span>
        )}
      </div>
    </div>
  );
}

function looksLikeTokenAddress(value: string, chain: string): boolean {
  const v = value.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return true;
  const c = chain.toLowerCase();
  if (
    (c === 'sol' || c === 'solana') &&
    /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(v) &&
    !/\s/.test(v)
  ) {
    return true;
  }
  return false;
}

function TokenPicker({
  mode,
  chain,
  holdings,
  listed,
  listedLoading,
  selected,
  onClose,
  onSelect,
}: {
  mode: 'from' | 'to';
  chain: string;
  holdings?: TradeHolding[];
  listed?: SwapTokenOption[];
  listedLoading?: boolean;
  selected?: string;
  onClose: () => void;
  onSelect: (token: SwapTokenOption) => void;
}) {
  const [query, setQuery] = useState('');
  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<SwapTokenOption | null>(null);

  const rows: SwapTokenOption[] = useMemo(
    () => mergeSwapTokenLists(chain, listed, holdings?.map(holdingAsSwapToken)),
    [chain, holdings, listed],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = !q
      ? rows
      : rows.filter(
          (token) =>
            token.symbol.toLowerCase().includes(q) ||
            token.name.toLowerCase().includes(q) ||
            token.address.toLowerCase().includes(q),
        );
    if (
      resolved &&
      !base.some((token) => sameSwapToken(chain, token, resolved))
    ) {
      return [resolved, ...base];
    }
    return base;
  }, [chain, query, resolved, rows]);

  const runLookup = useCallback(
    async (value: string, selectOnHit: boolean) => {
      const address = value.trim();
      if (!address || !looksLikeTokenAddress(address, chain)) return;
      setLooking(true);
      setLookupError(null);
      try {
        const token = await lookupSwapToken(chain, address);
        setResolved(token);
        if (selectOnHit) onSelect(token);
      } catch (err) {
        setResolved(null);
        setLookupError(err instanceof Error ? err.message : 'Token not found');
      } finally {
        setLooking(false);
      }
    },
    [chain, onSelect],
  );

  useEffect(() => {
    const value = query.trim();
    if (!looksLikeTokenAddress(value, chain)) {
      setResolved(null);
      setLookupError(null);
      return;
    }
    const local = rows.find((token) => sameSwapToken(chain, token, { address: value }));
    if (local) {
      setResolved(local);
      setLookupError(null);
      return;
    }
    const handle = window.setTimeout(() => {
      void runLookup(value, false);
    }, 280);
    return () => window.clearTimeout(handle);
  }, [chain, query, rows, runLookup]);

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 p-4 sm:items-center">
      <div className="flex max-h-[min(80vh,560px)] w-full max-w-[420px] flex-col border border-sic-border bg-sic-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-sic-border px-4 py-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Select token
            </p>
            <p className="text-sm text-sic-foreground">
              {mode === 'from' ? 'Wallet + native' : 'Destination asset'} ·{' '}
              {CHAINS.find((item) => item.id === chain)?.label ?? chain}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="text-sic-muted hover:text-sic-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 border-b border-sic-border px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center border border-sic-border bg-sic-surface focus-within:border-sic-primary/50">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, symbol, or paste address"
                className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-sic-foreground outline-none"
              />
              <SearchFieldActions value={query} onValueChange={setQuery} />
            </div>
            {looksLikeTokenAddress(query, chain) ? (
              <Button
                type="button"
                variant="secondary"
                disabled={looking}
                onClick={() => void runLookup(query, true)}
              >
                {looking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Use'}
              </Button>
            ) : null}
          </div>
          <p className="text-[10px] text-sic-muted">
            Paste a Robinhood / ERC-20 / SPL contract to resolve tokens that are not in the
            default list.
          </p>
          {lookupError ? <p className="text-xs text-sic-danger">{lookupError}</p> : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {listedLoading && !resolved ? (
            <div className="flex justify-center py-10 text-sic-muted">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : looking && filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-sic-muted">
              <Loader2 className="h-5 w-5 animate-spin" />
              <p className="text-sm">Looking up token…</p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-sic-muted">
              No tokens matched. Paste a full contract address to look it up.
            </p>
          ) : (
            <ul className="divide-y divide-sic-border">
              {filtered.map((token) => {
                const holding =
                  mode === 'from'
                    ? holdings?.find((row) => sameSwapToken(chain, row, token))
                    : undefined;
                const native = isNativeSwapAddress(chain, token.address);
                const on = selected
                  ? sameSwapToken(chain, { address: selected }, token)
                  : false;
                const fromLookup =
                  resolved != null && sameSwapToken(chain, token, resolved);
                return (
                  <li key={`${token.address}-${token.symbol}`}>
                    <button
                      type="button"
                      onClick={() => onSelect(token)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sic-surface',
                        on && 'bg-sic-primary/10',
                      )}
                    >
                      <TradeTokenIcon
                        address={token.address}
                        symbol={token.symbol}
                        chain={chain}
                        logo={token.logoURI || holding?.logo}
                        size={32}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-sic-foreground">
                          {token.symbol}
                          {fromLookup ? (
                            <span className="ml-1.5 font-mono text-[9px] tracking-wide text-sic-primary uppercase">
                              looked up
                            </span>
                          ) : null}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-sic-muted">
                          {native ? 'Native' : token.name}
                          {!native && token.address ? ` · ${shortAddress(token.address)}` : ''}
                        </span>
                      </span>
                      {holding?.balance != null ? (
                        <span className="shrink-0 text-right font-mono text-xs text-sic-muted">
                          {String(holding.balance)}
                        </span>
                      ) : native ? (
                        <span className="shrink-0 font-mono text-[10px] text-sic-muted">0</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
