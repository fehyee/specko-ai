'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, History, MessageSquare, MessageSquarePlus, Send, Trash2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { ChatSpaceWatermark } from '@/components/brand/ChatSpaceWatermark';
import { ChatMarkdown } from '@/components/investigate/ChatMarkdown';
import { timeAgo } from '@/components/investigate/investigate-ui';
import { HighlightedText } from '@/lib/chat-highlights';
import { CopyShareButtons } from '@/components/chat/CopyShareButtons';
import { SuggestedFollowUps } from '@/components/chat/SuggestedFollowUps';
import { UpgradeNodesHint } from '@/components/billing/UpgradeNodesHint';
import { SicComposerDisclaimer } from '@/components/chat/SicComposerDisclaimer';
import { FeedbackButton } from '@/components/feedback/FeedbackButton';
import { QuickAnswerVote } from '@/components/feedback/QuickAnswerVote';
import { LoadingGif, PageLoader } from '@/components/ui/PageLoader';
import { SicSelect } from '@/components/ui/SicSelect';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { SpeakButton } from '@/components/voice/SpeakButton';
import { VoiceActivityIndicator } from '@/components/voice/VoiceActivityIndicator';
import { VoiceMicButton, type VoiceMicHandle } from '@/components/voice/VoiceMicButton';
import {
  createAskThread,
  deleteAskThread,
  getAskThread,
  listAskThreads,
  streamAskMessage,
  isAiCooldownMessage,
  type AskMessage,
  type AskThreadDetail,
  type AskThreadListItem,
} from '@/lib/ask';
import { SessionExpiredError } from '@/lib/auth';
import { TYPEWRITER_ENABLED } from '@/lib/typewriter';
import { parseChartToolArgs, useChartWorkspaceOptional } from '@/lib/chart-workspace';
import { fetchSuggestedFollowUps, type SuggestedFollowUp } from '@/lib/suggested-followups';
import {
  buildEvmChainResolution,
  entityTypeLabel,
  enrichEvmPickerCandidates,
  hasExplicitEvmSelection,
  needsEvmChainClarification,
  withExplicitSelection,
} from '@/lib/evm-chain-gate';
import {
  formatUsdCompact,
  resolveQuery,
  type ResolveCandidate,
  type ResolveResult,
} from '@/lib/search-resolve';
import { speakText, stopSpeaking } from '@/lib/tts-player';
import { getVoicePrefs } from '@/lib/voice-prefs';
import { shortAddress } from '@/lib/entities';

type ProcessStep = {
  id: string;
  label: string;
  state: 'active' | 'done';
};

function toolLabel(name: string) {
  switch (name) {
    case 'resolve_target':
      return 'Resolving target';
    case 'solana_wallet_overview':
      return 'Solana wallet';
    case 'token_security':
      return 'Token security';
    case 'address_security':
      return 'Address security';
    case 'coin_market_lookup':
      return 'Market lookup';
    case 'token_top_holders':
      return 'Top holders';
    case 'sic_holder_analysis':
      return 'Holder analysis';
    case 'sic_token_window_stats':
      return 'Window stats';
    case 'sic_open_chart':
      return 'Opening chart';
    case 'sic_market_movers':
      return 'Market movers';
    case 'sic_token_snapshot':
      return 'Token snapshot';
    case 'sic_token_dev_leads':
      return 'Dev / early cluster leads';
    case 'sic_token_search':
      return 'Token search';
    case 'sic_market_overview':
      return 'Market overview';
    case 'sic_address_risk':
      return 'Address risk';
    case 'sic_address_path':
      return 'Address path';
    case 'sic_social_buzz':
      return 'Social buzz';
    case 'sic_live_intel':
      return 'Live intel';
    case 'nansen_token_ohlcv':
      return 'Token candles';
    case 'nansen_token_dex_trades':
      return 'DEX trade tape';
    case 'nansen_address_dex_trades':
      return 'Wallet DEX trades';
    case 'nansen_token_who_bought_sold':
      return 'Who bought / sold';
    case 'nansen_smart_money_balances':
      return 'Smart Money holdings';
    case 'nansen_smart_money_dex_trades':
      return 'Smart Money trades';
    default:
      if (name.startsWith('nansen_')) {
        return name
          .replace(/^nansen_/, '')
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
      }
      return name.replace(/_/g, ' ');
  }
}

function pushProcessStep(prev: ProcessStep[], id: string, label: string): ProcessStep[] {
  const next = prev.map((step) =>
    step.state === 'active' ? { ...step, state: 'done' as const } : step,
  );
  const existing = next.findIndex((step) => step.id === id);
  if (existing >= 0) {
    return next.map((step, i) =>
      i === existing ? { ...step, label, state: 'active' } : step,
    );
  }
  return [...next, { id, label, state: 'active' }];
}

const ASK_AGENT_MODE_KEY = 'sic.ask.agentMode';

function readAskAgentMode(): 'fast' | 'expert' {
  if (typeof window === 'undefined') return 'expert';
  try {
    const raw = window.localStorage.getItem(ASK_AGENT_MODE_KEY);
    if (raw === 'fast') return 'fast';
    return 'expert';
  } catch {
    return 'expert';
  }
}

/** Reveal `target` into the chat at a typing pace (faster for long replies). */
function useTypewriter(target: string, enabled: boolean) {
  const [shown, setShown] = useState('');
  const shownRef = useRef('');

  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  useEffect(() => {
    if (!TYPEWRITER_ENABLED) return;
    if (!enabled) {
      setShown('');
      shownRef.current = '';
      return;
    }
    if (!target) {
      setShown('');
      shownRef.current = '';
      return;
    }
    if (target.length < shownRef.current.length || !target.startsWith(shownRef.current)) {
      setShown('');
      shownRef.current = '';
    }

    let cancelled = false;
    let frame = 0;

    const tick = () => {
      if (cancelled) return;
      const current = shownRef.current;
      if (current.length >= target.length) return;

      const remaining = target.length - current.length;
      // Faster catch-up for large buffered replies; still reads as typing.
      const step =
        remaining > 400 ? 18 : remaining > 160 ? 10 : remaining > 60 ? 5 : remaining > 20 ? 3 : 2;
      const next = target.slice(0, current.length + step);
      shownRef.current = next;
      setShown(next);
      frame = window.setTimeout(tick, remaining > 200 ? 12 : 18);
    };

    frame = window.setTimeout(tick, 12);
    return () => {
      cancelled = true;
      window.clearTimeout(frame);
    };
  }, [target, enabled]);

  if (!TYPEWRITER_ENABLED) {
    return { text: enabled ? target : '', done: true };
  }
  const done = !target || shown.length >= target.length;
  return { text: shown, done };
}

/** Survives React Strict Mode remounts so ?q= only sends once. */
const bootstrappedAskQueries = new Set<string>();
let inflightAskQuery: string | null = null;

export function AskSicWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const charts = useChartWorkspaceOptional();
  const confirm = useConfirm();
  const idParam = searchParams.get('id');
  const qParam = searchParams.get('q');

  const [threads, setThreads] = useState<AskThreadListItem[]>([]);
  const [thread, setThread] = useState<AskThreadDetail | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [composer, setComposer] = useState(() => qParam?.trim() || '');
  const [composerFocused, setComposerFocused] = useState(false);
  const composerRef = useRef(composer);
  composerRef.current = composer;
  const voiceMicRef = useRef<VoiceMicHandle | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [agentMode, setAgentMode] = useState<'fast' | 'expert'>('expert');
  const [networkBusy, setNetworkBusy] = useState(false);
  const [processSteps, setProcessSteps] = useState<ProcessStep[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [typingTarget, setTypingTarget] = useState('');
  const [pendingAssistant, setPendingAssistant] = useState<AskMessage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingResolution, setPendingResolution] = useState<ResolveResult | null>(null);
  const [pendingSendText, setPendingSendText] = useState<string | null>(null);
  const [knownEntity, setKnownEntity] = useState<{
    address: string;
    chain: string;
    symbol?: string | null;
    name?: string | null;
  } | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('chat');
  const scrollerRef = useRef<HTMLDivElement>(null);
  const autoSpokenRef = useRef<string | null>(null);
  const loadGenRef = useRef(0);
  const creatingNewRef = useRef(false);
  const typingEnabled = Boolean(typingTarget) || Boolean(pendingAssistant);
  const { text: streamText, done: typingDone } = useTypewriter(typingTarget, typingEnabled);
  const busy = networkBusy || Boolean(pendingAssistant) || (Boolean(typingTarget) && !typingDone);

  useEffect(() => {
    if (idParam && inflightAskQuery) {
      bootstrappedAskQueries.delete(inflightAskQuery);
      inflightAskQuery = null;
      return;
    }
    const q = qParam?.trim();
    if (!q || idParam || bootstrappedAskQueries.has(q)) return;
    bootstrappedAskQueries.add(q);
    inflightAskQuery = q;
    creatingNewRef.current = true;
    setComposer(q);
    void sendMessage(q);
    // sendMessage is recreated each render; bootstrap is guarded by the set above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idParam, qParam]);

  useEffect(() => {
    setAgentMode(readAskAgentMode());
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(ASK_AGENT_MODE_KEY, agentMode);
    } catch {
      // ignore
    }
  }, [agentMode]);

  const refreshList = useCallback(async () => {
    const items = await listAskThreads();
    setThreads(items);
    return items;
  }, []);

  const resetLiveState = useCallback(() => {
    stopSpeaking();
    setPendingAssistant(null);
    setTypingTarget('');
    setProcessSteps([]);
    setStatus(null);
    setError(null);
    setPendingResolution(null);
    setPendingSendText(null);
    autoSpokenRef.current = null;
  }, []);

  const loadThread = useCallback(async (id: string) => {
    const gen = ++loadGenRef.current;
    setDetailLoading(true);
    setError(null);
    resetLiveState();
    try {
      const data = await getAskThread(id);
      if (gen !== loadGenRef.current) return null;
      setThread(data);
      return data;
    } catch (err) {
      if (gen !== loadGenRef.current) return null;
      setThread(null);
      setError(err instanceof Error ? err.message : 'Failed to load chat');
      return null;
    } finally {
      if (gen === loadGenRef.current) setDetailLoading(false);
    }
  }, [resetLiveState]);

  useEffect(() => {
    void (async () => {
      setListLoading(true);
      try {
        await refreshList();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load chats');
      } finally {
        setListLoading(false);
      }
    })();
  }, [refreshList]);

  useEffect(() => {
    if (!idParam) {
      if (creatingNewRef.current) return;
      loadGenRef.current += 1;
      setThread(null);
      resetLiveState();
      return;
    }
    if (thread?.id === idParam) {
      creatingNewRef.current = false;
      return;
    }
    // New-chat flow: thread cleared/replaced while URL still points at the previous id.
    if (creatingNewRef.current) return;
    void loadThread(idParam);
  }, [idParam, loadThread, thread?.id, resetLiveState]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [thread?.messages.length, streamText, status, processSteps.length]);

  // Commit once after typewriter finishes — use a ref so React Strict Mode
  // cannot enqueue the same assistant message twice.
  const committingIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingAssistant || !typingDone) return;
    if (typingTarget.length > 0 && streamText.length < typingTarget.length) return;
    if (committingIdRef.current === pendingAssistant.id) return;
    committingIdRef.current = pendingAssistant.id;

    const message = pendingAssistant;
    setPendingAssistant(null);
    setTypingTarget('');
    setStatus(null);
    setProcessSteps([]);
    setThread((prev) => {
      if (!prev) return prev;
      const withoutOptimisticAssistant = prev.messages.filter(
        (m) => !(m.role === 'ASSISTANT' && m.id.startsWith('local-')),
      );
      const has = withoutOptimisticAssistant.some((m) => m.id === message.id);
      return {
        ...prev,
        messages: has ? withoutOptimisticAssistant : [...withoutOptimisticAssistant, message],
      };
    });
    void refreshList();

    if (
      getVoicePrefs().autoSpeak &&
      message.content.trim() &&
      autoSpokenRef.current !== message.id
    ) {
      autoSpokenRef.current = message.id;
      void speakText(message.content).catch(() => undefined);
    }
  }, [pendingAssistant, typingDone, streamText.length, typingTarget.length, refreshList]);

  // Allow a later reply to commit after this turn finishes.
  useEffect(() => {
    if (!pendingAssistant) committingIdRef.current = null;
  }, [pendingAssistant]);

  async function onNewChat() {
    if (busy) return;
    setNetworkBusy(true);
    setError(null);
    creatingNewRef.current = true;
    loadGenRef.current += 1;
    resetLiveState();
    setKnownEntity(null);
    setThread(null);
    try {
      const created = await createAskThread();
      loadGenRef.current += 1;
      setThread(created);
      await refreshList();
      setMobilePane('chat');
      router.replace(`/app/ask?id=${encodeURIComponent(created.id)}`);
    } catch (err) {
      creatingNewRef.current = false;
      setError(err instanceof Error ? err.message : 'Failed to create chat');
    } finally {
      setNetworkBusy(false);
    }
  }

  async function onSelect(id: string) {
    if (busy) return;
    resetLiveState();
    setKnownEntity(null);
    setMobilePane('chat');
    router.replace(`/app/ask?id=${encodeURIComponent(id)}`);
    await loadThread(id);
  }

  async function onDelete(id: string) {
    if (busy) return;
    const ok = await confirm({
      title: 'Delete this chat?',
      description: 'This cannot be undone.',
      confirmLabel: 'Delete chat',
    });
    if (!ok) return;
    setNetworkBusy(true);
    try {
      await deleteAskThread(id);
      await refreshList();
      if (thread?.id === id) {
        loadGenRef.current += 1;
        resetLiveState();
        setThread(null);
        router.replace('/app/ask');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete chat');
    } finally {
      setNetworkBusy(false);
    }
  }

  async function sendMessage(text: string, opts?: { skipChainGate?: boolean }) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    // When Ask is on the Nansen research engine, send the question straight through
    // (no chain/type picker). Picker only applies to the SIC tools engine.
    const askEngine = (process.env.NEXT_PUBLIC_ASK_ENGINE || 'nansen').trim().toLowerCase();
    const useSicChainGate = askEngine === 'sic' || askEngine === 'openai' || askEngine === 'legacy';

    const gate = needsEvmChainClarification(trimmed, knownEntity);
    const maySkip = Boolean(opts?.skipChainGate) && hasExplicitEvmSelection(trimmed);
    if (useSicChainGate && gate.needed && !maySkip) {
      setNetworkBusy(true);
      setError(null);
      setStatus('Checking this address across chains…');
      try {
        const resolution = await resolveQuery({ query: trimmed });
        const candidates = await enrichEvmPickerCandidates(
          trimmed,
          gate.address,
          resolution,
        );
        setPendingSendText(trimmed);
        setPendingResolution({
          ...resolution,
          resolved: null,
          candidates,
          requiresUserSelection: true,
        });
        setComposer('');
        setStatus(null);
        return;
      } catch {
        setPendingSendText(trimmed);
        setPendingResolution(buildEvmChainResolution(trimmed, gate.address));
        setComposer('');
        setStatus(null);
        return;
      } finally {
        setNetworkBusy(false);
      }
    }

    stopSpeaking();
    setPendingResolution(null);
    setPendingSendText(null);
    setNetworkBusy(true);
    setError(null);
    setStatus('Reading your question…');
    setProcessSteps([{ id: 'start', label: 'Reading your question…', state: 'active' }]);
    setTypingTarget('');
    setPendingAssistant(null);
    setComposer('');

    let activeId = thread?.id;
    try {
      if (!activeId) {
        const created = await createAskThread();
        activeId = created.id;
        setThread(created);
        router.replace(`/app/ask?id=${encodeURIComponent(created.id)}`);
      }

      const optimisticUser: AskMessage = {
        id: `local-${Date.now()}`,
        threadId: activeId,
        role: 'USER',
        content: trimmed,
        metadata: null,
        createdAt: new Date().toISOString(),
      };
      setThread((prev) =>
        prev
          ? { ...prev, messages: [...prev.messages, optimisticUser] }
          : {
              id: activeId!,
              title: 'New chat',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              messages: [optimisticUser],
              _count: { messages: 1 },
            },
      );

      await streamAskMessage(activeId, trimmed, {
        onUserMessage: (message) => {
          setThread((prev) => {
            if (!prev) return prev;
            const withoutLocal = prev.messages.filter((m) => !m.id.startsWith('local-'));
            return { ...prev, messages: [...withoutLocal, message] };
          });
        },
        onClarify: (payload) => {
          void (async () => {
            const candidates = await enrichEvmPickerCandidates(
              payload.query,
              payload.address,
              {
                query: payload.query,
                intent: 'address',
                resolved: null,
                candidates: payload.candidates,
                requiresUserSelection: true,
                reasons: payload.reasons ?? [],
              },
            );
            setPendingSendText(payload.query);
            setPendingResolution({
              query: payload.query,
              intent: 'address',
              resolved: null,
              candidates,
              requiresUserSelection: true,
              reasons: payload.reasons ?? ['evm:ask_hard_gate'],
            });
          })();
        },
        onThread: ({ title }) => {
          setThread((prev) => (prev ? { ...prev, title } : prev));
          void refreshList();
        },
        onStatus: (message) => {
          setStatus(message);
          setProcessSteps((prev) => pushProcessStep(prev, `status-${message}`, message));
        },
        onTool: ({ phase, name, args }) => {
          if (phase === 'start') {
            const label = `${toolLabel(name)}…`;
            setStatus(label);
            setProcessSteps((prev) => pushProcessStep(prev, `tool-${name}`, label));
            if (charts && (name === 'sic_open_chart' || name === 'nansen_token_ohlcv')) {
              const token = parseChartToolArgs(args);
              if (token) charts.openChart(token);
            }
          } else {
            setProcessSteps((prev) =>
              prev.map((step) =>
                step.id === `tool-${name}` ? { ...step, state: 'done' as const } : step,
              ),
            );
          }
        },
        onContext: (context) => {
          const token = context.activeToken;
          const wallet = context.activeWallet;
          if (token?.address && token.chain) {
            setKnownEntity({
              address: token.address,
              chain: token.chain,
              symbol: token.symbol ?? null,
              name: token.name ?? null,
            });
          } else if (wallet?.address && wallet.chain) {
            setKnownEntity({ address: wallet.address, chain: wallet.chain });
          }
          if (!charts || !context.activeToken?.address) return;
          const askedChart = /\b(chart|candles?|ohlcv|price action)\b/i.test(trimmed);
          if (askedChart) {
            charts.openChart({
              chain: context.activeToken.chain,
              address: context.activeToken.address,
              symbol: context.activeToken.symbol,
            });
          }
        },
        onClear: () => {
          setTypingTarget('');
        },
        onToken: (chunk) => {
          setStatus('Writing answer…');
          setProcessSteps((prev) =>
            pushProcessStep(prev, 'writing', 'Writing answer…'),
          );
          setTypingTarget((prev) => prev + chunk);
        },
        onAssistantMessage: (message) => {
          setTypingTarget(message.content);
          setPendingAssistant(message);
          setProcessSteps((prev) =>
            prev.map((step) => ({ ...step, state: 'done' as const })),
          );
          setStatus(null);
        },
        onError: (message) => setError(message),
        onDone: () => {
          setProcessSteps((prev) =>
            prev.map((step) => ({ ...step, state: 'done' as const })),
          );
        },
      }, { agentMode });
    } catch (err) {
      if (err instanceof SessionExpiredError) return;
      setError(err instanceof Error ? err.message : 'Failed to send');
      setTypingTarget('');
      setPendingAssistant(null);
      setProcessSteps([]);
      if (activeId) await loadThread(activeId);
    } finally {
      setNetworkBusy(false);
    }
  }

  async function onSelectChain(candidate: ResolveCandidate) {
    const base = pendingSendText || pendingResolution?.query || composer;
    if (!base.trim()) return;
    const next = withExplicitSelection(base, candidate);
    setKnownEntity({
      address: candidate.address,
      chain: candidate.chainId,
      symbol: candidate.symbol ?? null,
      name: candidate.name ?? null,
    });
    setPendingResolution(null);
    setPendingSendText(null);
    await sendMessage(next, { skipChainGate: true });
  }

  async function onSend(event: FormEvent) {
    event.preventDefault();
    // While mic is recording/transcribing, hold the typed draft — send both together when voice finishes.
    if (voiceMicRef.current?.isBusy()) {
      voiceMicRef.current.deferSendUntilDone();
      return;
    }
    await sendMessage(composer);
  }

  async function onVoiceTranscript(fullText: string, meta: { autoSend: boolean }) {
    // VoiceMicButton already merges typed draft + spoken transcript.
    setComposer(fullText);
    if (meta.autoSend) {
      await sendMessage(fullText);
    }
  }

  const messages = thread?.messages ?? [];
  // Do not key the live bubble off stale streamText — after commit, typewriter
  // text can briefly remain while the same reply is already in `messages`.
  const showLiveBubble =
    networkBusy ||
    Boolean(pendingAssistant) ||
    (Boolean(typingTarget) && !typingDone) ||
    processSteps.length > 0 ||
    Boolean(status);

  const lastUser = [...messages].reverse().find((m) => m.role === 'USER');
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'ASSISTANT');
  const [followUps, setFollowUps] = useState<SuggestedFollowUp[]>([]);
  const showFollowUps =
    !busy &&
    !pendingResolution &&
    !showLiveBubble &&
    lastAssistant != null &&
    messages[messages.length - 1]?.role === 'ASSISTANT';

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
        surface: 'ask',
        entity: {
          kind: knownEntity?.address ? 'token' : null,
          address: knownEntity?.address ?? null,
          chain: knownEntity?.chain ?? null,
          symbol:
            knownEntity?.symbol?.trim() ||
            (thread?.title && /^[A-Za-z0-9]{2,12}$/.test(thread.title.trim())
              ? thread.title.trim()
              : null),
          name:
            knownEntity?.name?.trim() ||
            (thread?.title &&
            thread.title.trim().length >= 3 &&
            !/^[A-Za-z0-9]{2,12}$/.test(thread.title.trim())
              ? thread.title.trim()
              : null),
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
    thread?.title,
    knownEntity?.address,
    knownEntity?.chain,
    knownEntity?.symbol,
    knownEntity?.name,
  ]);

  const chatList = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-sic-border p-3">
        <p className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Chats</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onNewChat()}
          className="inline-flex items-center gap-1 border border-sic-primary/40 bg-sic-primary-muted px-2 py-1 font-mono text-[10px] tracking-wide text-sic-primary uppercase hover:bg-sic-primary hover:text-sic-background disabled:opacity-50"
        >
          <MessageSquarePlus className="h-3 w-3" />
          New
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {listLoading ? (
          <p className="px-2 py-4 text-center text-xs text-sic-muted">Loading…</p>
        ) : threads.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-sic-muted">No chats yet</p>
        ) : (
          threads.map((item) => {
            const active = thread?.id === item.id;
            return (
              <div
                key={item.id}
                className={cn(
                  'group mb-1 flex items-start gap-1 border px-2 py-2',
                  active
                    ? 'border-sic-primary/40 bg-sic-primary-muted/50'
                    : 'border-transparent hover:border-sic-border hover:bg-sic-surface/40',
                )}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => void onSelect(item.id)}
                >
                  <p className="truncate text-sm text-sic-foreground">{item.title || 'New chat'}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-sic-muted">
                    {item._count?.messages ?? item.messages?.length ?? 0} msgs
                    {item.updatedAt ? ` · ${timeAgo(item.updatedAt)}` : ''}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Delete chat"
                  className="shrink-0 p-1 text-sic-muted opacity-100 transition-opacity hover:text-sic-danger md:opacity-0 md:group-hover:opacity-100"
                  onClick={() => void onDelete(item.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden border-0 bg-sic-background/40 md:rounded-2xl md:border md:border-sic-border/80">
      {/* Mobile: History | Chat */}
      <div className="flex shrink-0 border-b border-sic-border md:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight',
            mobilePane === 'list'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted',
          )}
        >
          <History className="h-3.5 w-3.5" strokeWidth={1.7} />
          History
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight',
            mobilePane === 'chat'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted',
          )}
        >
          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.7} />
          Chat
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside
          className={cn(
            'w-full shrink-0 flex-col border-r border-sic-border md:flex md:w-64',
            mobilePane === 'list' ? 'flex' : 'hidden',
          )}
        >
          {chatList}
        </aside>

        <section
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col',
            mobilePane === 'chat' ? 'flex' : 'hidden',
            'md:flex',
          )}
        >
        <div className="shrink-0 border-b border-sic-border px-3 py-2 sm:px-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="shrink-0 font-mono text-[10px] tracking-[0.16em] text-sic-primary uppercase">
                  Ask Specko
                </p>
                <h2 className="min-w-0 font-display text-sm tracking-wide text-sic-foreground break-words">
                  {thread?.title ?? 'New conversation'}
                </h2>
              </div>
              <UpgradeNodesHint suffix="for advanced algorithms" />
            </div>
            <VoiceActivityIndicator />
          </div>
        </div>

        <div
          ref={scrollerRef}
          className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4"
        >
          {!detailLoading && !thread && !busy && messages.length === 0 ? (
            <ChatSpaceWatermark emphasis="strong" />
          ) : null}
          <div className="relative z-[1] min-h-full space-y-3">
          {detailLoading ? (
            <div className="flex justify-center py-16">
              <PageLoader fullScreen={false} label="Loading chat" size={28} />
            </div>
          ) : !thread && !busy ? (
            <div className="mx-auto flex min-h-[min(24rem,55vh)] max-w-lg flex-col items-center justify-center py-16 text-center">
              <p className="font-display text-lg tracking-wide text-sic-foreground">Stop Searching. Just Ask.</p>
              <p className="mt-2 text-sm text-sic-muted">
                Free-form chat with streaming answers and live on-chain tools — resolve tokens, check
                security, look up wallets and markets.
              </p>
              {/* <button
                type="button"
                onClick={() => void onNewChat()}
                className="mt-6 inline-flex items-center gap-2 border border-sic-primary/40 bg-sic-primary-muted px-4 py-2 text-sm text-sic-primary hover:bg-sic-primary hover:text-sic-background"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Start chatting
              </button> */}
            </div>
          ) : (
            <>
              {messages.map((message) => {
                const isUser = message.role === 'USER';
                return (
                  <div
                    key={message.id}
                    className={cn(
                      'min-w-0 max-w-[92%] overflow-hidden px-3 py-2.5',
                      isUser
                        ? 'ml-auto border border-sic-border bg-sic-surface/60'
                        : 'mr-auto border border-sic-primary/25 bg-sic-primary-muted/30',
                    )}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
                        {isUser ? 'You' : 'Specko'}
                      </p>
                      {!isUser ? (
                        <div className="flex w-full items-center justify-end gap-0.5 sm:w-auto">
                          <QuickAnswerVote
                            context={{
                              source: 'ask',
                              threadId: thread?.id,
                              messageId: message.id,
                              contentSnippet: message.content.slice(0, 280),
                            }}
                            onError={(msg) => setError(msg)}
                          />
                          <CopyShareButtons
                            text={message.content}
                            title="Specko"
                            messageId={message.id}
                            source="ask"
                            onError={(msg) => setError(msg)}
                          />
                          <SpeakButton text={message.content} onError={(msg) => setError(msg)} />
                          <FeedbackButton
                            kind="ANSWER_REPORT"
                            context={{
                              source: 'ask',
                              threadId: thread?.id,
                              messageId: message.id,
                              contentSnippet: message.content.slice(0, 280),
                            }}
                            onError={(msg) => setError(msg)}
                          />
                        </div>
                      ) : null}
                    </div>
                    {isUser ? (
                      <p className="mt-1 min-w-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-sic-foreground [overflow-wrap:anywhere]">
                        <HighlightedText
                          text={message.content}
                          chain={knownEntity?.chain}
                          nearbyText={message.content}
                        />
                      </p>
                    ) : (
                      <ChatMarkdown content={message.content} className="mt-1" chain={knownEntity?.chain} />
                    )}
                  </div>
                );
              })}

              {showLiveBubble && (
                <div className="mr-auto min-w-0 max-w-[92%] overflow-hidden border border-sic-primary/25 bg-sic-primary-muted/30 px-3 py-2.5">
                  <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Specko</p>

                  {!streamText ? <LoadingGif height={72} className="mt-2" /> : null}

                  {!streamText && processSteps.length > 0 ? (
                    <ul className="mt-2 space-y-1.5" aria-live="polite">
                      {processSteps.map((step) => (
                        <li
                          key={step.id}
                          className="flex items-center gap-2 text-xs text-sic-muted"
                        >
                          {step.state === 'active' ? (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sic-primary" />
                          ) : (
                            <Check className="h-3.5 w-3.5 shrink-0 text-sic-primary/80" strokeWidth={2} />
                          )}
                          <span className={step.state === 'active' ? 'text-sic-foreground' : undefined}>
                            {step.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {!streamText && processSteps.length === 0 && status ? (
                    <p className="mt-2 text-sm text-sic-muted">{status}</p>
                  ) : null}

                  {streamText ? (
                    <div className="mt-1">
                      <ChatMarkdown content={streamText} className="mt-0" chain={knownEntity?.chain} />
                      {!typingDone ? (
                        <span
                          className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-sic-primary align-middle"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )}

              {showFollowUps ? (
                <SuggestedFollowUps
                  questions={followUps}
                  disabled={busy}
                  onPick={(question) => void sendMessage(question)}
                />
              ) : null}
            </>
          )}

          {error ? (
            <div
              className={cn(
                'px-3 py-2.5 text-sm',
                isAiCooldownMessage(error)
                  ? 'border border-sic-border bg-sic-surface/70 text-sic-muted'
                  : 'border border-sic-danger/40 bg-sic-danger/10 text-sic-danger',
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

          {pendingResolution ? (
            <div className="border border-sic-primary/30 bg-sic-primary-muted/20 px-3 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase">
                    {pendingResolution.candidates.some((c) => c.type !== 'wallet')
                      ? 'Select what this address is'
                      : 'Select chain'}
                  </p>
                  <p className="mt-1 text-sm text-sic-foreground">
                    {pendingResolution.candidates.some((c) => c.type === 'token') &&
                    pendingResolution.candidates.some((c) => c.type === 'wallet')
                      ? 'This address can be a wallet on one chain and a token on another. Pick what you mean — we won’t guess.'
                      : 'This address can live on multiple chains. Pick one — we won’t guess.'}{' '}
                    <span className="font-mono text-sic-primary">
                      “{pendingResolution.query}”
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const draft = pendingSendText;
                    setPendingResolution(null);
                    setPendingSendText(null);
                    if (draft) setComposer(draft);
                  }}
                  className="font-mono text-[10px] text-sic-muted uppercase hover:text-sic-foreground"
                >
                  Cancel
                </button>
              </div>
              <ul className="mt-3 space-y-2">
                {pendingResolution.candidates.map((candidate) => {
                  const mcap = formatUsdCompact(candidate.marketCapUsd);
                  const liq = formatUsdCompact(candidate.liquidityUsd);
                  return (
                    <li key={`${candidate.type}-${candidate.chainId}-${candidate.address}`}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onSelectChain(candidate)}
                        className="flex w-full items-center justify-between gap-3 border border-sic-border bg-sic-background/60 px-3 py-2.5 text-left transition-colors hover:border-sic-primary/40 hover:bg-sic-primary-muted/30 disabled:opacity-50"
                      >
                        <div className="min-w-0">
                          <p className="text-sm text-sic-foreground">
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
                          </p>
                          {candidate.name && candidate.symbol !== candidate.name ? (
                            <p className="mt-0.5 text-xs text-sic-muted">{candidate.name}</p>
                          ) : null}
                          {candidate.reason ? (
                            <p className="mt-0.5 text-xs text-sic-muted">{candidate.reason}</p>
                          ) : null}
                          <p className="mt-1 truncate font-mono text-[10px] text-sic-muted">
                            {shortAddress(candidate.address, 6)}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[10px] text-sic-muted">
                            {mcap ? <span>MCap {mcap}</span> : null}
                            {liq ? <span>Liq {liq}</span> : null}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] tracking-wide text-sic-primary uppercase">
                          Continue →
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          </div>
        </div>

        <form
          data-tour="ask-composer"
          onSubmit={onSend}
          className="shrink-0 border-t border-sic-border bg-sic-surface/40 p-3"
        >
          <div className="flex flex-nowrap items-stretch gap-2">
            <SicSelect
              value={agentMode}
              onChange={(v) => setAgentMode(v === 'expert' ? 'expert' : 'fast')}
              disabled={busy}
              menuPlacement="top"
              aria-label="Answer depth"
              title={
                agentMode === 'expert'
                  ? 'Expert — deeper multi-step analysis'
                  : 'Fast — quicker lookups'
              }
              className="w-[76px] shrink-0"
              buttonClassName={cn(
                'h-[42px] border-sic-primary/40 bg-sic-primary/10 px-1.5 font-mono text-[10px] tracking-wide text-sic-primary uppercase',
                'shadow-[0_0_12px_rgba(189,255,0,0.28)] hover:border-sic-primary/55 hover:bg-sic-primary/15',
                'hover:shadow-[0_0_18px_rgba(189,255,0,0.4)]',
              )}
              options={[
                { value: 'expert', label: 'Expert' },
                { value: 'fast', label: 'Fast' },
              ]}
            />
            <div className="relative min-w-0 flex-1">
              {!composer.trim() && !composerFocused ? (
                <div
                  className="sic-composer-placeholder-host pointer-events-none absolute inset-0 flex items-center overflow-hidden px-3"
                  aria-hidden
                >
                  <span className="sic-composer-placeholder-marquee whitespace-nowrap text-sm text-sic-muted">
                    Ask about a wallet, ticker, or token address…
                  </span>
                </div>
              ) : null}
              <input
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                disabled={busy}
                aria-label="Ask about a wallet, ticker, or token address"
                placeholder={
                  composerFocused ? 'Ask about a wallet, ticker, or token address…' : ''
                }
                className="w-full rounded-xl border border-sic-border bg-sic-background px-3 py-2 text-sm text-sic-foreground placeholder:text-sic-muted focus:border-sic-primary/50 focus:outline-none disabled:opacity-60"
              />
            </div>
            <VoiceMicButton
              ref={voiceMicRef}
              disabled={busy}
              getComposerText={() => composerRef.current}
              onTranscript={onVoiceTranscript}
              onBusyChange={setVoiceBusy}
              onError={(msg) => setError(msg)}
            />
            <button
              type="submit"
              disabled={busy || (!composer.trim() && !voiceBusy)}
              title={voiceBusy ? 'Will send typed + voice when recording finishes' : 'Send'}
              className="inline-flex items-center justify-center border border-sic-primary/40 bg-sic-primary-muted px-3 text-sic-primary transition-colors hover:bg-sic-primary hover:text-sic-background disabled:opacity-50"
              aria-label={voiceBusy ? 'Send when voice finishes' : 'Send'}
            >
              <Send className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-sic-muted">
            {agentMode === 'expert' ? 'Expert depth' : 'Fast depth'} · Global chat — tap the mic to
            dictate. Voice prefs live in Settings.
          </p>
          <SicComposerDisclaimer className="mt-1.5" />
        </form>
        </section>
      </div>
    </div>
  );
}
