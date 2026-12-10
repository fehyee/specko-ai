'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { FileText, Loader2, RefreshCw, Send } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import {
  shortenAddress,
  StatusPill,
  typeTone,
} from '@/components/investigate/investigate-ui';
import { ChatSpaceWatermark } from '@/components/brand/ChatSpaceWatermark';
import { ChatMarkdown } from '@/components/investigate/ChatMarkdown';
import { HighlightedText } from '@/lib/chat-highlights';
import { inferChainFromText, resolveExplorerLink } from '@/lib/explorer';
import { CopyShareButtons } from '@/components/chat/CopyShareButtons';
import { SuggestedFollowUps } from '@/components/chat/SuggestedFollowUps';
import { UpgradeNodesHint } from '@/components/billing/UpgradeNodesHint';
import { SicComposerDisclaimer } from '@/components/chat/SicComposerDisclaimer';
import { FeedbackButton } from '@/components/feedback/FeedbackButton';
import { QuickAnswerVote } from '@/components/feedback/QuickAnswerVote';
import { LoadingGif, PageLoader } from '@/components/ui/PageLoader';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { SpeakButton } from '@/components/voice/SpeakButton';
import { VoiceActivityIndicator } from '@/components/voice/VoiceActivityIndicator';
import { VoiceMicButton, type VoiceMicHandle } from '@/components/voice/VoiceMicButton';
import { useChartWorkspaceOptional } from '@/lib/chart-workspace';
import type { InvestigationDetail } from '@/lib/investigations';
import { fetchSuggestedFollowUps, type SuggestedFollowUp } from '@/lib/suggested-followups';
import {
  formatUsdCompact,
  type ResolveCandidate,
  type ResolveResult,
} from '@/lib/search-resolve';
import { entityTypeLabel } from '@/lib/evm-chain-gate';
import { isAiCooldownMessage } from '@/lib/ask';
import { speakText, stopSpeaking } from '@/lib/tts-player';
import { getVoicePrefs } from '@/lib/voice-prefs';

function metaActiveToken(metadata: unknown): {
  address: string;
  chain: string;
  symbol?: string | null;
} | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const token = (metadata as { activeToken?: unknown }).activeToken;
  if (!token || typeof token !== 'object') return null;
  const obj = token as { address?: unknown; chain?: unknown; symbol?: unknown };
  if (typeof obj.address !== 'string' || !obj.address.trim()) return null;
  return {
    address: obj.address,
    chain: typeof obj.chain === 'string' && obj.chain ? obj.chain : 'ethereum',
    symbol: typeof obj.symbol === 'string' ? obj.symbol : null,
  };
}

export function ChatPane({
  detail,
  loading,
  creating,
  startingQuery,
  busy,
  awaitingReply = false,
  error,
  onStart,
  onSend,
  onRerun,
  onSaveReport,
  draft,
  onDraftChange,
  pendingResolution,
  onSelectCandidate,
  onDismissResolution,
}: {
  detail: InvestigationDetail | null;
  loading: boolean;
  creating: boolean;
  startingQuery: string | null;
  busy: boolean;
  awaitingReply?: boolean;
  error: string | null;
  onStart: (query: string) => void;
  onSend: (content: string) => void;
  onRerun: () => void;
  onSaveReport?: () => void;
  draft: string;
  onDraftChange: (value: string) => void;
  pendingResolution: ResolveResult | null;
  onSelectCandidate: (candidate: ResolveCandidate) => void;
  onDismissResolution: () => void;
}) {
  const charts = useChartWorkspaceOptional();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [composer, setComposer] = useState('');
  const composerRef = useRef(composer);
  composerRef.current = composer;
  const voiceMicRef = useRef<VoiceMicHandle | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const autoSpokenRef = useRef<string | null>(null);
  const primedRef = useRef(false);
  const detailIdRef = useRef<string | null>(null);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [detail?.messages.length, creating, loading, pendingResolution?.candidates.length, awaitingReply]);

  useEffect(() => {
    const id = detail?.id ?? null;
    if (detailIdRef.current !== id) {
      detailIdRef.current = id;
      primedRef.current = false;
      autoSpokenRef.current = null;
    }
  }, [detail?.id]);

  useEffect(() => {
    if (!detail || awaitingReply || busy) return;
    const last = [...detail.messages].reverse().find((m) => m.role === 'ASSISTANT');
    if (!last) return;

    if (!primedRef.current) {
      primedRef.current = true;
      autoSpokenRef.current = last.id;
      return;
    }

    if (autoSpokenRef.current === last.id) return;
    autoSpokenRef.current = last.id;
    if (getVoicePrefs().autoSpeak && last.content.trim()) {
      void speakText(last.content).catch(() => undefined);
    }
  }, [detail, detail?.messages, awaitingReply, busy]);

  function submitText(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || busy) return;
    stopSpeaking();
    setVoiceError(null);
    if (!detail) {
      onStart(trimmed);
      setComposer('');
      return;
    }
    onSend(trimmed);
    setComposer('');
  }

  function submitComposer(event: FormEvent) {
    event.preventDefault();
    // While mic is recording/transcribing, hold the typed draft — send both together when voice finishes.
    if (voiceMicRef.current?.isBusy()) {
      voiceMicRef.current.deferSendUntilDone();
      return;
    }
    submitText(composer);
  }

  async function onVoiceTranscript(fullText: string, meta: { autoSend: boolean }) {
    // VoiceMicButton already merges typed draft + spoken transcript.
    setComposer(fullText);
    if (meta.autoSend) submitText(fullText);
  }

  const lastUser = [...(detail?.messages ?? [])]
    .reverse()
    .find((m) => m.role === 'USER');
  const lastAssistant = [...(detail?.messages ?? [])]
    .reverse()
    .find((m) => m.role === 'ASSISTANT');
  const chartToken =
    metaActiveToken(lastAssistant?.metadata) ??
    (detail?.type === 'TOKEN' && detail.target
      ? { address: detail.target, chain: 'ethereum', symbol: detail.title }
      : null);

  const [followUps, setFollowUps] = useState<SuggestedFollowUp[]>([]);
  const showFollowUps =
    !busy &&
    !awaitingReply &&
    !creating &&
    !pendingResolution &&
    lastAssistant != null &&
    detail?.messages[detail.messages.length - 1]?.role === 'ASSISTANT';

  useEffect(() => {
    if (!showFollowUps || !lastAssistant?.content?.trim()) {
      setFollowUps([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchSuggestedFollowUps({
        lastUser: lastUser?.content,
        lastAssistant: lastAssistant.content,
        surface: 'investigate',
        entity: {
          kind:
            detail?.type === 'WALLET'
              ? 'wallet'
              : detail?.type === 'TRANSACTION'
                ? 'tx'
                : detail?.type === 'TOKEN' || detail?.type === 'CONTRACT'
                  ? 'token'
                  : null,
          address: detail?.target ?? chartToken?.address ?? null,
          chain: chartToken?.chain ?? null,
          symbol:
            chartToken?.symbol && /^[A-Za-z0-9$]{2,12}$/.test(String(chartToken.symbol).trim())
              ? String(chartToken.symbol).replace(/^\$/, '')
              : detail?.title && /^[A-Za-z0-9]{2,12}$/.test(detail.title.trim())
                ? detail.title.trim()
                : null,
          name:
            detail?.title && !/^[A-Za-z0-9]{2,12}$/.test(detail.title.trim())
              ? detail.title.trim()
              : null,
        },
      })
        .then((questions) => {
          if (!cancelled) setFollowUps(questions);
        })
        .catch(() => {
          if (!cancelled) setFollowUps([]);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    showFollowUps,
    lastUser?.content,
    lastAssistant?.content,
    lastAssistant?.id,
    detail?.type,
    detail?.title,
    detail?.target,
    chartToken?.symbol,
    chartToken?.address,
    chartToken?.chain,
  ]);

  const explorerChain =
    chartToken?.chain || inferChainFromText(`${detail?.query ?? ''} ${lastAssistant?.content ?? ''}`);

  const showStart = !detail && !creating && !loading && !pendingResolution;

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col bg-sic-background/40">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sic-border px-4 py-1.5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
            Workspace
          </p>
          <h2 className="truncate font-display text-sm tracking-wide text-sic-foreground">
            {detail?.title ??
              (pendingResolution
                ? 'Select a target'
                : creating
                  ? 'Starting investigation…'
                  : 'New investigation')}
          </h2>
          {detail?.target ? (
            (() => {
              const scan = resolveExplorerLink({
                value: detail.target,
                chain: explorerChain,
                nearbyText: `${detail.query ?? ''} ${detail.title ?? ''}`,
              });
              const label = shortenAddress(detail.target, 10, 8);
              return scan ? (
                <a
                  href={scan.href}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open on ${scan.label}`}
                  className="mt-0.5 block truncate font-mono text-[11px] text-sic-primary hover:underline"
                >
                  {label}
                </a>
              ) : (
                <p className="mt-0.5 truncate font-mono text-[11px] text-sic-muted">{label}</p>
              );
            })()
          ) : startingQuery ? (
            <p className="mt-0.5 truncate font-mono text-[11px] text-sic-muted">{startingQuery}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {detail ? (
            <>
              {chartToken && charts ? (
                <button
                  type="button"
                  onClick={() =>
                    charts.openChart({
                      chain: chartToken.chain,
                      address: chartToken.address,
                      symbol: chartToken.symbol,
                    })
                  }
                  className="inline-flex items-center gap-1 border border-sic-border px-2 py-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-foreground"
                >
                  Chart
                </button>
              ) : null}
              <span
                className={cn(
                  'border px-1.5 py-0.5 font-mono text-[9px] tracking-wide uppercase',
                  typeTone(String(detail.type)),
                )}
              >
                {String(detail.type).toLowerCase()}
              </span>
              <StatusPill
                status={String(detail.status)}
                pulse={detail.status === 'COLLECTING' || detail.status === 'ANALYZING'}
              />
              <button
                type="button"
                disabled={busy}
                onClick={onRerun}
                className="inline-flex items-center gap-1 border border-sic-border px-2 py-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase transition-colors hover:border-sic-primary/40 hover:text-sic-primary disabled:opacity-50"
              >
                <RefreshCw className={cn('h-3 w-3', busy && 'animate-spin')} strokeWidth={1.8} />
                Re-run
              </button>
              {onSaveReport ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onSaveReport}
                  className="inline-flex items-center gap-1 border border-sic-border px-2 py-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase transition-colors hover:border-sic-primary/40 hover:text-sic-primary disabled:opacity-50"
                >
                  <FileText className="h-3 w-3" strokeWidth={1.8} />
                  Save report
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          className={cn(
            'shrink-0 px-4 py-2.5 text-sm',
            isAiCooldownMessage(error)
              ? 'border-b border-sic-border bg-sic-surface/70 text-sic-muted'
              : 'border-b border-sic-danger/30 bg-sic-danger/10 text-sic-danger',
          )}
        >
          {isAiCooldownMessage(error) ? (
            <>
              <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
                Cooldown
              </p>
              <p className="mt-1 text-sic-foreground/80">{error}</p>
            </>
          ) : (
            error
          )}
        </div>
      ) : null}

      <div
        ref={scrollerRef}
        className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4"
      >
        {showStart ? <ChatSpaceWatermark emphasis="strong" /> : null}
        <div className="relative z-[1] h-full min-h-[12rem] space-y-3">
        {loading && !detail ? (
          <div className="flex h-full items-center justify-center">
            <PageLoader fullScreen={false} label="Loading case" size={72} />
          </div>
        ) : showStart ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
              Investigate
            </p>
            <h3 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">
              Start a case
            </h3>
            <p className="mt-2 max-w-md text-sm text-sic-muted">
              Paste an address, ENS name, or token ticker like PEPE. Ambiguous names will ask you to
              pick the right entity before evidence collection.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = draft.trim();
                if (!trimmed || busy) return;
                onStart(trimmed);
              }}
              className="mt-6 flex w-full max-w-lg gap-2"
            >
              <div className="flex min-w-0 flex-1 items-center border border-sic-border bg-sic-surface focus-within:border-sic-primary/50">
                <input
                  value={draft}
                  onChange={(event) => onDraftChange(event.target.value)}
                  placeholder="PEPE, vitalik.eth, or 0x…"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-sic-foreground placeholder:text-sic-muted outline-none"
                />
                <SearchFieldActions value={draft} onValueChange={onDraftChange} />
              </div>
              <button
                type="submit"
                disabled={busy || !draft.trim()}
                className="sic-btn-noise bg-sic-primary px-3 text-sm font-medium text-sic-background disabled:opacity-50"
              >
                <span className="relative z-[1]">Go</span>
              </button>
            </form>
          </div>
        ) : (
          <>
            {creating ? (
              <div className="flex items-start gap-3 border border-sic-border/80 bg-sic-surface/40 px-3 py-3">
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-sic-primary" />
                <div>
                  <p className="text-sm text-sic-foreground">Resolving & collecting evidence…</p>
                  <p className="mt-1 font-mono text-[11px] text-sic-muted">
                    Search resolver runs first, then Specko collects evidence. This can take a few seconds.
                  </p>
                </div>
              </div>
            ) : null}

            {pendingResolution ? (
              <div className="border border-sic-primary/30 bg-sic-primary-muted/20 px-3 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase">
                      {pendingResolution.candidates.some((c) => c.type === 'token') &&
                      pendingResolution.candidates.some((c) => c.type === 'wallet')
                        ? 'Select what this address is'
                        : pendingResolution.intent === 'address' ||
                            pendingResolution.candidates.every(
                              (c) =>
                                c.address.toLowerCase() ===
                                pendingResolution.candidates[0]?.address.toLowerCase(),
                            )
                          ? 'Select chain'
                          : 'Select entity'}
                    </p>
                    <p className="mt-1 text-sm text-sic-foreground">
                      {pendingResolution.candidates.some((c) => c.type === 'token') &&
                      pendingResolution.candidates.some((c) => c.type === 'wallet') ? (
                        <>
                          This address can be a wallet on one chain and a token on another. Pick
                          what you mean for{' '}
                          <span className="font-mono text-sic-primary">
                            “{pendingResolution.query}”
                          </span>{' '}
                          — we won&apos;t guess.
                        </>
                      ) : pendingResolution.intent === 'address' ||
                        pendingResolution.candidates.every(
                          (c) =>
                            c.address.toLowerCase() ===
                            pendingResolution.candidates[0]?.address.toLowerCase(),
                        ) ? (
                        <>
                          This address can live on multiple chains. Pick one for{' '}
                          <span className="font-mono text-sic-primary">
                            “{pendingResolution.query}”
                          </span>{' '}
                          — we won&apos;t guess.
                        </>
                      ) : (
                        <>
                          Multiple matches for{' '}
                          <span className="font-mono text-sic-primary">
                            “{pendingResolution.query}”
                          </span>
                          . Pick one to continue — we won&apos;t guess.
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onDismissResolution}
                    className="font-mono text-[10px] text-sic-muted uppercase hover:text-sic-foreground"
                  >
                    Cancel
                  </button>
                </div>
                <ul className="mt-3 space-y-2">
                  {pendingResolution.candidates.map((candidate) => {
                    const mcap = formatUsdCompact(candidate.marketCapUsd);
                    const liq = formatUsdCompact(candidate.liquidityUsd);
                    const vol = formatUsdCompact(candidate.volume24hUsd);
                    const sameAddress =
                      pendingResolution.candidates.length > 1 &&
                      pendingResolution.candidates.every(
                        (c) => c.address.toLowerCase() === candidate.address.toLowerCase(),
                      );
                    const typedMix = pendingResolution.candidates.some(
                      (c) => c.type !== pendingResolution.candidates[0]?.type,
                    );
                    return (
                      <li key={`${candidate.type}-${candidate.chainId}-${candidate.address}`}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onSelectCandidate(candidate)}
                          className="flex w-full items-start gap-3 border border-sic-border bg-sic-background/60 px-3 py-2.5 text-left transition-colors hover:border-sic-primary/40 hover:bg-sic-primary-muted/30 disabled:opacity-50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-sic-foreground">
                              {sameAddress || typedMix ? (
                                <>
                                  <span className="font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                                    {entityTypeLabel(candidate.type)}
                                  </span>
                                  <span className="mx-1.5 text-sic-muted">·</span>
                                  {candidate.chain}
                                  {candidate.symbol ? (
                                    <span className="ml-2 font-mono text-xs text-sic-muted">
                                      {candidate.symbol}
                                    </span>
                                  ) : null}
                                </>
                              ) : (
                                <>
                                  {candidate.symbol || candidate.name || 'Unknown'}
                                  <span className="ml-2 font-mono text-[10px] text-sic-muted">
                                    {candidate.chain}
                                  </span>
                                </>
                              )}
                            </p>
                            {candidate.name && candidate.symbol && candidate.name !== candidate.symbol ? (
                              <p className="mt-0.5 text-xs text-sic-muted">{candidate.name}</p>
                            ) : null}
                            {candidate.reason ? (
                              <p className="mt-0.5 text-xs text-sic-muted">{candidate.reason}</p>
                            ) : null}
                            <p className="mt-1 truncate font-mono text-[10px] text-sic-muted">
                              {shortenAddress(candidate.address, 10, 8)}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[10px] text-sic-muted">
                              {mcap ? <span>MCap {mcap}</span> : null}
                              {liq ? <span>Liq {liq}</span> : null}
                              {vol ? <span>Vol {vol}</span> : null}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                            Investigate →
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {detail?.messages.map((message) => {
              const isUser = message.role === 'USER';
              const isSystem = message.role === 'SYSTEM';
              return (
                <div
                  key={message.id}
                  className={cn(
                    'min-w-0 max-w-[92%] overflow-hidden border px-3 py-2.5',
                    isUser
                      ? 'ml-auto border-sic-primary/30 bg-sic-primary-muted/40'
                      : isSystem
                        ? 'border-sic-border/70 bg-sic-surface/20'
                        : 'mr-auto border-sic-border bg-sic-surface/50',
                  )}
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
                      {isUser ? 'You' : isSystem ? 'System' : 'Specko'}
                    </p>
                    {!isUser && !isSystem ? (
                      <div className="flex w-full items-center justify-end gap-0.5 sm:w-auto">
                        <QuickAnswerVote
                          context={{
                            source: 'investigate',
                            investigationId: detail?.id,
                            messageId: message.id,
                            contentSnippet: message.content.slice(0, 280),
                          }}
                          onError={(msg) => setVoiceError(msg)}
                        />
                        <CopyShareButtons
                          text={message.content}
                          title="Specko"
                          messageId={message.id}
                          source="investigate"
                          onError={(msg) => setVoiceError(msg)}
                        />
                        <SpeakButton
                          text={message.content}
                          onError={(msg) => setVoiceError(msg)}
                        />
                        <FeedbackButton
                          kind="ANSWER_REPORT"
                          context={{
                            source: 'investigate',
                            investigationId: detail?.id,
                            messageId: message.id,
                            contentSnippet: message.content.slice(0, 280),
                          }}
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                    ) : null}
                  </div>
                  {isUser ? (
                    <p className="mt-1 min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-sic-foreground [overflow-wrap:anywhere]">
                      <HighlightedText
                        text={message.content}
                        chain={explorerChain}
                        nearbyText={message.content}
                      />
                    </p>
                  ) : (
                    <ChatMarkdown
                      content={message.content}
                      compact={isSystem}
                      className="mt-1"
                      chain={explorerChain}
                    />
                  )}
                </div>
              );
            })}

            {detail && detail.messages.length === 0 ? (
              <p className="py-8 text-center text-sm text-sic-muted">No messages in this case yet.</p>
            ) : null}

            {awaitingReply && detail ? (
              <div className="mr-auto min-w-0 max-w-[92%] overflow-hidden border border-sic-primary/25 bg-sic-primary-muted/40 px-3 py-2.5">
                <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Specko</p>
                <LoadingGif height={72} className="mt-2" />
                <p className="mt-2 text-sm text-sic-muted">Thinking about this case…</p>
              </div>
            ) : null}

            {showFollowUps ? (
              <SuggestedFollowUps
                questions={followUps}
                disabled={busy}
                onPick={(question) => submitText(question)}
              />
            ) : null}
          </>
        )}
        </div>
      </div>

      {!showStart && !pendingResolution ? (
        <form
          onSubmit={submitComposer}
          className="shrink-0 border-t border-sic-border bg-sic-surface/40 p-3"
        >
          {voiceError ? (
            <p className="mb-2 border border-sic-danger/40 bg-sic-danger/10 px-3 py-2 text-sm text-sic-danger">
              {voiceError}
            </p>
          ) : null}
          <div className="mb-2 flex justify-end">
            <VoiceActivityIndicator />
          </div>
          <div className="flex gap-2">
            <input
              value={composer}
              onChange={(event) => setComposer(event.target.value)}
              disabled={busy || creating}
              placeholder={
                detail ? 'Ask Specko about this case…' : 'Address, ENS, or token ticker…'
              }
              className="min-w-0 flex-1 border border-sic-border bg-sic-background px-3 py-2 text-sm text-sic-foreground placeholder:text-sic-muted focus:border-sic-primary/50 focus:outline-none disabled:opacity-60"
            />
            <VoiceMicButton
              ref={voiceMicRef}
              disabled={busy || creating}
              getComposerText={() => composerRef.current}
              onTranscript={onVoiceTranscript}
              onBusyChange={setVoiceBusy}
              onError={(msg) => setVoiceError(msg)}
            />
            <button
              type="submit"
              disabled={busy || creating || (!composer.trim() && !voiceBusy)}
              title={voiceBusy ? 'Will send typed + voice when recording finishes' : 'Send'}
              className="inline-flex items-center justify-center border border-sic-primary/40 bg-sic-primary-muted px-3 text-sic-primary transition-colors hover:bg-sic-primary hover:text-sic-background disabled:opacity-50"
              aria-label={voiceBusy ? 'Send when voice finishes' : 'Send'}
            >
              <Send className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
          {detail ? (
            <p className="mt-1.5 font-mono text-[10px] text-sic-muted">
              Case follow-ups can use live tools. Mic dictation auto-sends unless disabled in{' '}
              <a href="/app/settings" className="text-sic-primary hover:underline">
                Settings
              </a>
              .
            </p>
          ) : null}
          <UpgradeNodesHint className="mt-1.5" suffix="for advanced algorithms" />
          <SicComposerDisclaimer className="mt-1.5" />
        </form>
      ) : null}
    </section>
  );
}
