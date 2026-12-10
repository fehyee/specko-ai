'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';

import { Button, cn } from '@sic-ai/ui';

import { CrossChainSwapForm } from '@/components/trade/CrossChainSwapForm';
import { TradeAccountRail } from '@/components/trade/TradeAccountRail';
import { TradeChainOptionLabel } from '@/components/trade/TradeChainIcon';
import { TradeMessageList } from '@/components/trade/TradeMessageList';
import { ConvictionComposerProvider } from '@/components/conviction/ConvictionComposer';
import { LoadingGif, PageLoader } from '@/components/ui/PageLoader';
import { SicSelect } from '@/components/ui/SicSelect';
import { useToast } from '@/components/ui/toast';
import { useFeatureFlag } from '@/lib/use-feature-flags';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import {
  confirmTradeAction,
  enableTradeAccount,
  fetchTradeBootstrap,
  sendTradeMessage,
  type TradeBootstrap,
  type TradeMessage,
} from '@/lib/trade';

const CHAIN_OPTIONS = [
  {
    value: 'robinhood',
    label: <TradeChainOptionLabel chain="robinhood" label="Robinhood" />,
  },
  { value: 'sol', label: <TradeChainOptionLabel chain="sol" label="Solana" /> },
  { value: 'eth', label: <TradeChainOptionLabel chain="eth" label="Ethereum" /> },
  { value: 'bsc', label: <TradeChainOptionLabel chain="bsc" label="BNB Chain" /> },
];

const PROMPTS_BY_CHAIN: Record<string, string[]> = {
  sol: [
    'Show my balances',
    'Buy 0.01 SOL of USDC',
    'Sell 100% of USDC',
    'Limit buy mint at $0.05 with 0.1 SOL',
    'Set TP 2x SL -30% on mint',
    'Withdraw 0.01 SOL to …',
  ],
  robinhood: [
    'Show my balances',
    'Buy 0.001 ETH of token 0x… on robinhood',
    'Sell 100% of 0x… on robinhood',
    'Limit buy 0x… at $0.05 with 0.01 ETH on robinhood',
    'Set TP 2x SL -30% on 0x… on robinhood',
    'Copy wallet 0x… on robinhood with 0.01 ETH max per buy',
    'Withdraw 10 USDG to 0x… on robinhood',
  ],
  eth: [
    'Show my balances',
    'Buy 0.01 ETH of token 0x…',
    'Sell 100% of 0x…',
    'Limit buy 0x… at $1 with 0.01 ETH',
    'Set TP 2x SL -30% on 0x…',
    'Withdraw 0.01 ETH to 0x…',
  ],
  bsc: [
    'Show my balances',
    'Buy 0.05 BNB of token 0x…',
    'Sell 100% of 0x…',
    'Limit buy 0x… at $0.10 with 0.05 BNB',
    'Set TP 2x SL -30% on 0x…',
    'Withdraw 0.05 BNB to 0x…',
  ],
};

type MobileTab = 'chat' | 'orders' | 'wallet';
type TradeDesk = 'ai' | 'swap';

export function TradeWorkspace({ desk: forcedDesk }: { desk?: TradeDesk } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { enabled: tradeFlag, isLoading: flagLoading } = useFeatureFlag('trade_execution');

  const chainParam = searchParams.get('chain') ?? 'robinhood';
  const tokenParam = searchParams.get('token') ?? undefined;
  const sideParam = searchParams.get('side') ?? undefined;
  const walletParam = searchParams.get('wallet') ?? undefined;
  const actionParam = searchParams.get('action') ?? undefined;
  const seededRef = useRef(false);
  const { push: pushToast } = useToast();

  const activeChain = CHAIN_OPTIONS.some((o) => o.value === chainParam) ? chainParam : 'robinhood';
  const prompts = PROMPTS_BY_CHAIN[activeChain] ?? PROMPTS_BY_CHAIN.robinhood!;
  const desk: TradeDesk = forcedDesk ?? (searchParams.get('mode') === 'swap' ? 'swap' : 'ai');

  const [messages, setMessages] = useState<TradeMessage[]>([]);
  const [bootstrap, setBootstrap] = useState<TradeBootstrap | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('chat');
  const scrollRef = useRef<HTMLDivElement>(null);

  const showTradeError = useCallback(
    (title: string, err: unknown) => {
      const description = err instanceof Error ? err.message : 'Something went wrong';
      setError(description);
      pushToast({
        tone: 'danger',
        title,
        description,
        durationMs: Math.min(12_000, Math.max(6500, description.length * 40)),
      });
    },
    [pushToast],
  );

  const bootstrapQuery = useQuery({
    queryKey: queryKeys.tradeBootstrap,
    queryFn: fetchTradeBootstrap,
    enabled: tradeFlag,
    staleTime: queryStaleTime.tradeBootstrap,
  });

  useEffect(() => {
    if (!bootstrapQuery.data) return;
    setBootstrap(bootstrapQuery.data);
    setMessages(bootstrapQuery.data.session.messages);
  }, [bootstrapQuery.data]);

  useEffect(() => {
    if (!tradeFlag || seededRef.current) return;
    if (walletParam && actionParam === 'copy') {
      seededRef.current = true;
      setDraft(
        `Copy wallet ${walletParam} on ${activeChain} with 0.2 SOL max per buy`,
      );
      return;
    }
    if (!tokenParam && !sideParam) return;
    seededRef.current = true;
    const parts = [
      sideParam === 'buy' ? 'Buy' : sideParam === 'sell' ? 'Sell' : 'Trade',
      tokenParam ? `token ${tokenParam}` : null,
      `on ${activeChain}`,
    ].filter(Boolean);
    setDraft(parts.join(' '));
  }, [tradeFlag, tokenParam, sideParam, activeChain, walletParam, actionParam]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const replaceTradeParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const setActiveChain = useCallback(
    (next: string) => {
      replaceTradeParams((params) => {
        // Default chain in the URL is robinhood (`?? 'robinhood'`). Clearing the
        // param for Solana snapped the desk back to Robinhood and made Sol
        // unselectable.
        if (next === 'robinhood') params.delete('chain');
        else params.set('chain', next);
      });
    },
    [replaceTradeParams],
  );

  const setDesk = useCallback(
    (next: TradeDesk) => {
      replaceTradeParams((params) => {
        if (next === 'ai') params.delete('mode');
        else params.set('mode', next);
      });
    },
    [replaceTradeParams],
  );

  const refreshBootstrap = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.tradeBootstrap }),
      queryClient.invalidateQueries({ queryKey: ['trade', 'positions'] }),
    ]);
  }, [queryClient]);

  const handleEnable = useCallback(async () => {
    setEnabling(true);
    setError(null);
    try {
      await enableTradeAccount();
      await refreshBootstrap();
    } catch (err) {
      showTradeError('Enable trade failed', err);
    } finally {
      setEnabling(false);
    }
  }, [refreshBootstrap, showTradeError]);

  const handleSend = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busy) return;
      setBusy(true);
      setError(null);
      setDraft('');
      try {
        const result = await sendTradeMessage(content, activeChain);
        setMessages((prev) => [...prev, result.userMessage, result.assistantMessage]);
      } catch (err) {
        showTradeError('Trade message failed', err);
        setDraft(content);
      } finally {
        setBusy(false);
      }
    },
    [busy, activeChain, showTradeError],
  );

  const handleConfirm = useCallback(
    async (messageId: string, confirmId: string, totpCode?: string) => {
      setConfirmingId(confirmId);
      setError(null);
      try {
        const result = await confirmTradeAction(messageId, confirmId, totpCode);
        setMessages((prev) => [...prev, result.assistantMessage]);
        await refreshBootstrap();
      } catch (err) {
        showTradeError('Confirm failed', err);
      } finally {
        setConfirmingId(null);
      }
    },
    [refreshBootstrap, showTradeError],
  );

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void handleSend(draft);
  }

  if (flagLoading) {
    return <PageLoader label="Loading Specko Trade…" />;
  }

  if (!tradeFlag) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center px-6 text-center">
        <p className="font-display text-xl tracking-wide text-sic-foreground">Specko Trade</p>
        <p className="mt-2 max-w-md text-sm text-sic-muted">
          Trade execution is not enabled for your account yet. An admin can turn on the{' '}
          <span className="font-mono text-sic-primary">trade_execution</span> feature flag.
        </p>
        <Button type="button" variant="secondary" className="mt-6" onClick={() => router.push('/app')}>
          Back to dashboard
        </Button>
      </div>
    );
  }

  const aiErrorMessage = bootstrapQuery.isError
    ? bootstrapQuery.error instanceof Error
      ? bootstrapQuery.error.message
      : 'Failed to load Specko Trade'
    : null;

  return (
    <ConvictionComposerProvider>
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-sic-border px-3 py-1 sm:gap-3 sm:px-4 sm:py-2.5 lg:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="hidden font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase sm:block">
              Execution
            </p>
            <h1 className="truncate font-display text-sm tracking-wide text-sic-foreground sm:text-lg">
              {desk === 'swap' ? 'Swap' : 'Specko Trade'}
            </h1>
          </div>
          {forcedDesk ? null : (
          <div className="inline-flex border border-sic-border" role="tablist" aria-label="Trade mode">
            {(
              [
                ['ai', 'Specko AI'],
                ['swap', 'Cross-chain swap'],
              ] as const
            ).map(([id, label]) => {
              const on = desk === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setDesk(id)}
                  className={cn(
                    'px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] uppercase',
                    on
                      ? 'bg-sic-primary text-sic-background'
                      : 'text-sic-muted hover:bg-sic-surface hover:text-sic-foreground',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          )}
        </div>
        {desk === 'ai' ? (
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div data-tour="portfolio-chain">
              <SicSelect
                className="w-[128px] sm:w-[180px]"
                buttonClassName="h-7 px-2 text-xs sm:h-8 sm:px-2.5"
                aria-label="Trade chain"
                value={activeChain}
                onChange={setActiveChain}
                options={CHAIN_OPTIONS}
              />
            </div>
            <p className="hidden text-xs text-sic-muted sm:block">
              Text commands · confirm before every fill
            </p>
          </div>
        ) : (
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
            Specko custody · no wallet connect
          </p>
        )}
      </div>

      {desk === 'swap' ? (
        bootstrap ? (
          <CrossChainSwapForm
            bootstrap={bootstrap}
            enabling={enabling}
            onEnable={() => void handleEnable()}
            onDone={() => void refreshBootstrap()}
          />
        ) : aiErrorMessage ? null : (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <PageLoader fullScreen={false} label="Loading swap" size={120} />
          </div>
        )
      ) : null}

      {(desk === 'ai' || (desk === 'swap' && !bootstrap)) && aiErrorMessage ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="font-display text-xl tracking-wide text-sic-foreground">Specko Trade</p>
          <p className="mt-2 max-w-md text-sm text-sic-danger">{aiErrorMessage}</p>
          <p className="mt-2 max-w-md text-xs text-sic-muted">
            Check that the API is running on port 4000 and you are logged into the same environment
            as this database.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="mt-6"
            onClick={() => void bootstrapQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {desk === 'ai' && !aiErrorMessage && !bootstrap ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <PageLoader fullScreen={false} label="Loading Specko Trade" size={120} />
        </div>
      ) : null}

      {desk === 'ai' && bootstrap ? (
      <>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col',
            mobileTab !== 'chat' && 'hidden lg:flex',
          )}
        >
          <div ref={scrollRef} data-tour="portfolio-chat" className="min-h-0 flex-1 overflow-y-auto">
            <TradeMessageList
              messages={messages}
              confirmingId={confirmingId}
              onConfirm={(messageId, confirmId) => void handleConfirm(messageId, confirmId)}
            />
            {busy ? (
              <div className="mr-auto min-w-0 max-w-[92%] px-4 pb-3">
                <div className="overflow-hidden border border-sic-primary/25 bg-sic-primary-muted/30 px-3 py-2.5">
                  <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
                    Specko
                  </p>
                  <LoadingGif height={72} className="mt-2" />
                  <p className="mt-2 text-sm text-sic-muted">Processing…</p>
                </div>
              </div>
            ) : null}
          </div>

          <div
            data-tour="portfolio-prompts"
            className="grid min-w-0 auto-cols-max grid-flow-col grid-rows-2 gap-2 overflow-x-auto border-t border-sic-border px-4 py-2 md:flex md:flex-wrap md:overflow-visible"
          >
            {prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                className="whitespace-nowrap border border-sic-border bg-sic-surface px-2.5 py-1 text-xs text-sic-muted transition-colors hover:border-sic-primary/40 hover:text-sic-foreground disabled:opacity-50"
                onClick={() => void handleSend(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            data-tour="portfolio-composer"
            onSubmit={onSubmit}
            className="border-t border-sic-border bg-sic-surface/80 p-3 sm:p-4"
          >
            {error ? (
              <p className="mb-2 max-h-28 overflow-y-auto break-words border border-sic-danger/40 bg-sic-danger/10 px-2 py-1.5 text-sm text-sic-danger">
                {error}
              </p>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
                placeholder={
                  activeChain === 'robinhood'
                    ? 'Buy 0.001 ETH of 0x… · Limit buy 0x… at $0.05 with 0.01 ETH · TP 2x SL -30% · Withdraw 10 USDG to 0x…'
                    : activeChain === 'eth'
                      ? 'Buy 0.01 ETH of 0x… · Limit buy 0x… at $1 with 0.01 ETH · TP 2x SL -30% · Withdraw 0.01 ETH to 0x…'
                      : activeChain === 'bsc'
                        ? 'Buy 0.05 BNB of 0x… · Limit buy 0x… at $0.10 with 0.05 BNB · TP 2x SL -30% · Withdraw 0.05 BNB to 0x…'
                        : 'Buy 0.01 SOL of USDC · Limit buy mint at $0.05 with 0.1 SOL · TP 2x SL -30% · Withdraw 0.01 SOL to …'
                }
                disabled={busy}
                className="min-h-[52px] flex-1 resize-none border border-sic-border bg-sic-background px-3 py-2 text-sm text-sic-foreground outline-none focus:border-sic-primary/50"
              />
              <Button type="submit" disabled={busy || !draft.trim()} aria-label="Send">
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-sic-muted">
              Trades are irreversible. Fees are shown on the confirm card before execution. Research
              is not advice.
            </p>
          </form>
        </div>

        {mobileTab === 'orders' ? (
          <TradeAccountRail
            bootstrap={bootstrap}
            showOrdersOnly
            onRefresh={() => void refreshBootstrap()}
          />
        ) : null}

        {mobileTab === 'wallet' ? (
          <TradeAccountRail
            bootstrap={bootstrap}
            mobileTab="wallet"
            onEnable={() => void handleEnable()}
            enabling={enabling}
            onRefresh={() => void refreshBootstrap()}
          />
        ) : null}

        <TradeAccountRail
          bootstrap={bootstrap}
          onEnable={() => void handleEnable()}
          enabling={enabling}
          onRefresh={() => void refreshBootstrap()}
        />
      </div>

      <div data-tour="portfolio-mobile-tabs" className="flex border-t border-sic-border lg:hidden">
        {(['chat', 'orders', 'wallet'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={cn(
              'flex-1 py-1 text-center font-mono text-[10px] tracking-[0.14em] uppercase',
              mobileTab === tab
                ? 'bg-sic-primary-muted text-sic-foreground'
                : 'text-sic-muted hover:bg-sic-surface-elevated',
            )}
          >
            {tab}
          </button>
        ))}
      </div>
      </>
      ) : null}
    </div>
    </ConvictionComposerProvider>
  );
}
