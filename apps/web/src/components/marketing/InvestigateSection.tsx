'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import { Button, cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { MarketingTypeOut } from '@/components/marketing/MarketingTypeOut';
import Link from 'next/link';
import { TYPEWRITER_ENABLED } from '@/lib/typewriter';
import { SicSelect } from '@/components/ui/SicSelect';

import { TargetPreviewWidget } from '@/components/marketing/TargetPreviewWidget';
import {
  classifyHeuristically,
  classifyTargetRemote,
  fillTokenPreviewFromRank,
  fetchHottestTokens,
  fetchMarketMovers,
  moversToClassification,
  parseHottestIntent,
  parseMoversIntent,
  type DetectedMode,
  type RankTokenStats,
  type TargetClassification,
} from '@/lib/classify-target';

const EXAMPLES = [
  { label: 'Hottest tokens on Robinhood' },
  { label: 'Top Gainers on Robinhood' },
  { label: 'Top Gainers on Solana' },
  { label: 'Top Gainers on Ethereum' },
  { label: 'Top Losers on Solana' },
] as const;

const DEMO_QUERY = 'Hottest tokens on Robinhood';

type DemoPhase = 'idle' | 'typing' | 'waiting' | 'aiming' | 'clicking' | 'done';

function prefersReducedMotion() {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = window.setTimeout(() => resolve(), ms);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function DemoCursor({
  x,
  y,
  visible,
  clicking,
  instant,
}: {
  x: number;
  y: number;
  visible: boolean;
  clicking: boolean;
  instant?: boolean;
}) {
  if (!visible) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-50"
      style={{
        left: 0,
        top: 0,
        transform: `translate3d(${x}px, ${y}px, 0) scale(${clicking ? 0.82 : 1})`,
        transition: instant
          ? 'none'
          : 'transform 780ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
        opacity: 1,
      }}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]"
      >
        <path
          d="M5.5 3.2 18.8 12.1l-5.4 1.3 2.6 6.4-2.5 1-2.7-6.5-4.7 4.2V3.2Z"
          fill="var(--sic-foreground)"
          stroke="var(--sic-primary)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
      {clicking ? (
        <span className="absolute top-1 left-1 h-5 w-5 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-sic-primary/35" />
      ) : null}
    </div>
  );
}

export function InvestigateSection() {
  const router = useRouter();
  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<DetectedMode>('auto');
  const [modeLocked, setModeLocked] = useState(false);
  const [classification, setClassification] = useState<TargetClassification | null>(null);
  const [previewLabel, setPreviewLabel] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const firstMoverRef = useRef<HTMLButtonElement | null>(null);
  const demoAbortRef = useRef<AbortController | null>(null);
  const demoActiveRef = useRef(false);
  const userTouchedRef = useRef(false);
  const selectTokenRef = useRef<
    (
      address: string,
      chainId?: string,
      imageUrl?: string,
      symbol?: string,
      name?: string,
      stats?: RankTokenStats,
    ) => void
  >(() => undefined);
  const pendingTokenLogoRef = useRef<{
    address: string;
    imageUrl?: string;
    chainId?: string;
    symbol?: string;
    name?: string;
    stats?: RankTokenStats;
  } | null>(null);

  const demoTypedRef = useRef('');
  const demoPhaseRef = useRef<DemoPhase>('idle');

  const [demoPhase, setDemoPhase] = useState<DemoPhase>('idle');
  const [demoTyped, setDemoTyped] = useState('');
  const [demoHighlightTop, setDemoHighlightTop] = useState(false);
  const [cursor, setCursor] = useState({
    x: 0,
    y: 0,
    visible: false,
    clicking: false,
    instant: false,
  });

  useEffect(() => {
    demoTypedRef.current = demoTyped;
  }, [demoTyped]);

  useEffect(() => {
    demoPhaseRef.current = demoPhase;
  }, [demoPhase]);

  // Mobile/PWA: hero field must not steal focus on launch (opens soft keyboard).
  useEffect(() => {
    const coarse =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (!coarse) return;

    let armed = true;
    let userIntent = false;
    const markIntent = () => {
      userIntent = true;
    };
    const input = inputRef.current;
    input?.addEventListener('pointerdown', markIntent);
    input?.addEventListener('touchstart', markIntent, { passive: true });

    const rejectAutofocus = () => {
      if (!armed || userIntent) return;
      if (document.activeElement === inputRef.current) {
        inputRef.current?.blur();
      }
    };
    const onFocus = () => {
      if (!userIntent) requestAnimationFrame(rejectAutofocus);
    };
    input?.addEventListener('focus', onFocus);
    const timers = [0, 500, 1200].map((ms) => window.setTimeout(rejectAutofocus, ms));
    const disarm = window.setTimeout(() => {
      armed = false;
    }, 2500);

    return () => {
      input?.removeEventListener('pointerdown', markIntent);
      input?.removeEventListener('touchstart', markIntent);
      input?.removeEventListener('focus', onFocus);
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(disarm);
    };
  }, []);

  // Only focusing the investigate input cancels the demo
  const abortDemo = useCallback(() => {
    userTouchedRef.current = true;
    demoAbortRef.current?.abort();
    demoAbortRef.current = null;
    if (!demoActiveRef.current && demoPhaseRef.current === 'idle') return;
    if (demoPhaseRef.current === 'typing' && demoTypedRef.current) {
      setQuery(demoTypedRef.current);
    }
    demoActiveRef.current = false;
    setDemoPhase('done');
    setDemoTyped('');
    setDemoHighlightTop(false);
    setCursor((c) => ({ ...c, visible: false, clicking: false }));
  }, []);

  const onFirstMoverReady = useCallback((el: HTMLButtonElement | null) => {
    firstMoverRef.current = el;
  }, []);

  // Idle auto-demo — replays on every full page load; only input focus cancels
  useEffect(() => {
    let cancelled = false;

    const reduce = prefersReducedMotion();
    const controller = new AbortController();
    demoAbortRef.current = controller;
    const { signal } = controller;

    async function run() {
      try {
        await sleep(reduce ? 900 : 1600, signal);
        if (cancelled || userTouchedRef.current || document.activeElement === inputRef.current) {
          return;
        }

        demoActiveRef.current = true;

        const section = sectionRef.current;
        const input = inputRef.current;
        if (!section || !input) return;

        const sectionBox = section.getBoundingClientRect();
        const inputBox = input.getBoundingClientRect();
        const startX = inputBox.left - sectionBox.left + 28;
        const startY = inputBox.top - sectionBox.top + inputBox.height / 2;

        if (!reduce) {
          setCursor({ x: startX, y: startY, visible: true, clicking: false, instant: true });
          if (TYPEWRITER_ENABLED) {
            setDemoPhase('typing');
            for (let i = 1; i <= DEMO_QUERY.length; i++) {
              setDemoTyped(DEMO_QUERY.slice(0, i));
              await sleep(i === 1 ? 180 : 28 + (i % 5 === 0 ? 40 : 0), signal);
            }
            await sleep(220, signal);
          }
        } else {
          setDemoTyped(DEMO_QUERY);
        }

        setDemoTyped('');
        setQuery(DEMO_QUERY);
        setDemoPhase('waiting');

        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          if (firstMoverRef.current) break;
          await sleep(120, signal);
        }
        if (signal.aborted) return;

        const target = firstMoverRef.current;
        if (!target) {
          demoActiveRef.current = false;
          setDemoPhase('done');
          setCursor((c) => ({ ...c, visible: false }));
          return;
        }

        const latestSection = sectionRef.current?.getBoundingClientRect();
        if (!latestSection) return;
        const targetBox = target.getBoundingClientRect();
        const endX = targetBox.left - latestSection.left + Math.min(48, targetBox.width * 0.28);
        const endY = targetBox.top - latestSection.top + targetBox.height / 2;

        setDemoHighlightTop(true);
        setDemoPhase('aiming');

        if (reduce) {
          setCursor({ x: endX, y: endY, visible: true, clicking: false, instant: true });
          await sleep(200, signal);
        } else {
          setCursor({ x: startX, y: startY, visible: true, clicking: false, instant: true });
          await sleep(40, signal);
          setCursor({ x: endX, y: endY, visible: true, clicking: false, instant: false });
          await sleep(820, signal);
        }

        setDemoPhase('clicking');
        setCursor((c) => ({ ...c, clicking: true }));
        await sleep(reduce ? 160 : 280, signal);

        const address = target.dataset.address?.trim();
        const chain = target.dataset.chain?.trim();
        const logo = target.dataset.logo?.trim();
        const symbol = target.dataset.symbol?.trim();
        const name = target.dataset.name?.trim();
        let stats: RankTokenStats | undefined;
        try {
          stats = target.dataset.stats ? (JSON.parse(target.dataset.stats) as RankTokenStats) : undefined;
        } catch {
          stats = undefined;
        }
        if (address) selectTokenRef.current(address, chain, logo, symbol, name, stats);

        await sleep(reduce ? 120 : 320, signal);
        setCursor((c) => ({ ...c, visible: false, clicking: false }));
        setDemoHighlightTop(false);
        setDemoPhase('done');
        demoActiveRef.current = false;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        demoActiveRef.current = false;
        setDemoPhase('done');
        setCursor((c) => ({ ...c, visible: false }));
        setDemoHighlightTop(false);
      }
    }

    void run();

    return () => {
      cancelled = true;
      controller.abort();
      demoActiveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    const requestId = ++requestIdRef.current;

    if (!trimmed) {
      setClassification(null);
      setPreviewLabel(null);
      setDetectError(null);
      setDetecting(false);
      if (!modeLocked) setMode('auto');
      return;
    }

    const hottestIntent = parseHottestIntent(trimmed);
    if (hottestIntent) {
      setPreviewLabel(hottestIntent.label);
      setDetectError(null);
      setDetecting(true);
      setClassification(null);
      const handle = window.setTimeout(() => {
        void fetchHottestTokens(hottestIntent.chain)
          .then((data) => {
            if (requestIdRef.current !== requestId) return;
            setClassification(moversToClassification(data, { hot: true }));
            setPreviewLabel(`${data.title} · ${data.chainName}`);
            if (!modeLocked) setMode('token');
          })
          .catch((error: unknown) => {
            if (requestIdRef.current !== requestId) return;
            setDetectError(error instanceof Error ? error.message : 'Hottest tokens failed');
            setClassification(null);
          })
          .finally(() => {
            if (requestIdRef.current !== requestId) return;
            setDetecting(false);
          });
      }, 120);
      return () => {
        window.clearTimeout(handle);
      };
    }

    const moversIntent = parseMoversIntent(trimmed);
    if (moversIntent) {
      setPreviewLabel(moversIntent.label);
      setDetectError(null);
      setDetecting(true);
      setClassification(null);
      const handle = window.setTimeout(() => {
        void fetchMarketMovers(moversIntent.side, moversIntent.chain)
          .then((data) => {
            if (requestIdRef.current !== requestId) return;
            setClassification(moversToClassification(data));
            setPreviewLabel(`${data.title} · ${data.chainName}`);
            if (!modeLocked) setMode('token');
          })
          .catch((error: unknown) => {
            if (requestIdRef.current !== requestId) return;
            setDetectError(error instanceof Error ? error.message : 'Movers failed');
            setClassification(null);
          })
          .finally(() => {
            if (requestIdRef.current !== requestId) return;
            setDetecting(false);
          });
      }, 120);
      return () => {
        window.clearTimeout(handle);
      };
    }

    const heuristic = classifyHeuristically(trimmed);
    setPreviewLabel(heuristic.label);
    setDetectError(null);

    const shouldProbe =
      heuristic.family === 'evm' || heuristic.family === 'solana' || heuristic.family === 'bitcoin';

    if (!shouldProbe) {
      setClassification({
        query: trimmed,
        family: heuristic.family,
        kind: heuristic.kindHint,
        mode: 'auto',
        confidence: heuristic.confidence,
        label: heuristic.label,
        ambiguous: false,
        candidates: [],
        reasons: ['client-heuristic'],
        preview:
          heuristic.family === 'question'
            ? {
                kind: 'question',
                title: 'Question',
                subtitle: trimmed.length > 72 ? `${trimmed.slice(0, 72)}…` : trimmed,
                confidence: heuristic.confidence,
                metrics: [
                  { key: 'mode', label: 'Mode', value: 'Natural language' },
                  { key: 'target', label: 'Target', value: 'Unresolved' },
                  { key: 'path', label: 'Next', value: 'Plan → collect evidence' },
                  { key: 'model', label: 'Explain', value: 'After evidence only' },
                ],
                sources: [],
              }
            : undefined,
      });
      if (!modeLocked) setMode('auto');
      setDetecting(false);
      return;
    }

    setDetecting(true);
    setClassification(null);
    const handle = window.setTimeout(() => {
      void classifyTargetRemote(trimmed)
        .then((result) => {
          if (requestIdRef.current !== requestId) return;
          const pending = pendingTokenLogoRef.current;
          const extracted = (result.extracted || result.query || '').toLowerCase();
          const logoMatches =
            pending &&
            (extracted.includes(pending.address) || result.query.toLowerCase().includes(pending.address));
          if (logoMatches && result.preview) {
            const title = pending.symbol || pending.name || result.preview.title;
            setClassification({
              ...result,
              kind: 'token',
              mode: 'token',
              chainId: result.chainId || pending.chainId,
              label: pending.symbol
                ? `${pending.symbol} · ${result.chainName || pending.chainId || 'token'}`
                : result.label,
              preview: fillTokenPreviewFromRank(
                {
                  ...result.preview,
                  kind: 'token',
                  title,
                  subtitle: pending.name && pending.name !== title ? pending.name : result.preview.subtitle,
                  imageUrl: pending.imageUrl || result.preview.imageUrl,
                  chainId: result.preview.chainId || pending.chainId,
                },
                pending.stats,
              ),
            });
            return;
          }
          setClassification(result);
          setPreviewLabel(result.label);
          if (!modeLocked) {
            setMode(result.mode === 'auto' ? 'auto' : result.mode);
          }
        })
        .catch((error: unknown) => {
          if (requestIdRef.current !== requestId) return;
          setDetectError(error instanceof Error ? error.message : 'Detection failed');
          setClassification({
            query: trimmed,
            extracted: heuristic.extracted,
            family: heuristic.family,
            kind: heuristic.kindHint === 'unknown' ? 'unknown' : heuristic.kindHint,
            mode:
              heuristic.kindHint === 'wallet' ||
              heuristic.kindHint === 'token' ||
              heuristic.kindHint === 'contract'
                ? heuristic.kindHint
                : 'auto',
            confidence: heuristic.confidence,
            label: heuristic.label,
            ambiguous: true,
            candidates: [],
            reasons: ['client-heuristic', 'remote-failed'],
          });
        })
        .finally(() => {
          if (requestIdRef.current !== requestId) return;
          setDetecting(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(handle);
    };
  }, [query, modeLocked]);

  function selectTokenAddress(
    address: string,
    chainId?: string,
    imageUrl?: string,
    symbol?: string,
    name?: string,
    stats?: RankTokenStats,
  ) {
    const next = address.trim();
    if (!next) return;
    // Invalidate any in-flight movers/classify so stale results can't stick
    requestIdRef.current += 1;
    setModeLocked(false);
    setMode('token');
    setDetectError(null);
    setDetecting(true);
    setClassification(null);
    setPreviewLabel('Loading token…');
    const chain = chainId?.trim();
    pendingTokenLogoRef.current = {
      address: next.toLowerCase(),
      imageUrl: imageUrl?.trim() || undefined,
      chainId: chain,
      symbol: symbol?.trim() || undefined,
      name: name?.trim() || undefined,
      stats,
    };
    setQuery(chain ? `${next} on ${chain}` : next);
  }

  selectTokenRef.current = selectTokenAddress;

  function submit() {
    const trimmed = query.trim();
    if (!trimmed || detecting || !classification) return;
    if (!user) {
      document.getElementById('waitlist')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const params = new URLSearchParams({ q: trimmed, mode });
    if (classification.chainId) params.set('chain', classification.chainId);
    if (classification.kind) params.set('kind', classification.kind);
    if (classification.extracted) params.set('target', classification.extracted);
    router.push(`/app/investigations?${params.toString()}`);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  const canGo = Boolean(query.trim()) && !detecting && classification !== null;

  const chip = detecting
    ? previewLabel
      ? {
          label: previewLabel,
          ambiguous: false,
          confidence: 0.5,
          candidates: [] as TargetClassification['candidates'],
        }
      : null
    : classification;

  const inputValue = demoPhase === 'typing' ? demoTyped : query;

  return (
    <section
      ref={sectionRef}
      className="relative z-10 mx-auto grid w-full max-w-[1400px] gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-8 lg:px-8 lg:py-10"
    >
      <DemoCursor
        x={cursor.x}
        y={cursor.y}
        visible={cursor.visible}
        clicking={cursor.clicking}
        instant={cursor.instant}
      />

      <div>
        {/* <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">
          <MarketingTypeOut text="Investigate" speed={80} />
        </p> */}
        <h2 className="mt-2 max-w-xl font-display text-2xl leading-tight tracking-wide text-sic-foreground sm:text-3xl">
          <MarketingTypeOut text="SIC Web3 Intelligence." speed={60} delayMs={300} />
          <span className="block text-sic-muted">
            <MarketingTypeOut
              text="Onchain intelligence and automated execution."
              speed={40}
              delayMs={700}
            />
          </span>
          <span className="mt-1 block text-sic-foreground">
            <MarketingTypeOut text="Stop searching. Just ask." speed={40} delayMs={1600} />
          </span>
        </h2>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-sic-muted">
          <MarketingTypeOut
            text="Just Paste SIC a Contract, Token, ENS, Wallet Address or Question and SIC takes it from there."
            speed={20}
            delayMs={2200}
          />
        </p>

        <form onSubmit={onSubmit} className="mt-5">
          <div className="sic-investigate-field">
            <div className="sic-investigate-field-inner flex flex-col gap-2 bg-sic-surface/70 p-1.5 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="investigate-query">
                Investigation query
              </label>
              <input
                ref={inputRef}
                id="investigate-query"
                value={inputValue}
                onChange={(event) => {
                  setDemoTyped('');
                  setQuery(event.target.value);
                }}
                onFocus={() => {
                  abortDemo();
                }}
                placeholder="Paste wallet, token, contract or ask a question…"
                className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-sic-foreground outline-none placeholder:text-sic-muted/70"
                autoComplete="off"
                spellCheck={false}
              />
              <div className="flex items-center gap-2 px-1">
                <label className="sr-only" htmlFor="investigate-mode">
                  Mode
                </label>
                <SicSelect
                  id="investigate-mode"
                  value={mode}
                  onChange={(v) => {
                    setMode(v as DetectedMode);
                    setModeLocked(v !== 'auto');
                  }}
                  aria-label="Mode"
                  className="w-auto"
                  buttonClassName="h-8 font-mono text-[11px] tracking-wide text-sic-muted"
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'wallet', label: 'Wallet' },
                    { value: 'token', label: 'Token' },
                    { value: 'contract', label: 'Contract' },
                  ]}
                />
                <Button type="submit" size="sm" disabled={!canGo} className="rounded-md tracking-wide">
                  {detecting ? 'Detecting…' : <>Go _{'>'}</>}
                </Button>
              </div>
            </div>
          </div>
        </form>

        {chip || detecting || detectError ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {detecting ? (
              <span className="font-mono text-[10px] tracking-wider text-sic-muted uppercase">
                Detecting…
              </span>
            ) : null}
            {chip && !detecting ? (
              <span
                className={cn(
                  'inline-flex max-w-full items-center gap-2 border px-2.5 py-1 font-mono text-[10px] tracking-wide',
                  classification?.ambiguous
                    ? 'border-sic-warning/40 bg-sic-warning/10 text-sic-warning'
                    : 'border-sic-primary/35 bg-sic-primary-muted text-sic-primary',
                )}
              >
                <span className="uppercase opacity-70">Detected</span>
                <span className="truncate text-sic-foreground">{chip.label}</span>
                {classification ? (
                  <span className="text-sic-muted">
                    {Math.round(classification.confidence * 100)}%
                  </span>
                ) : null}
              </span>
            ) : null}
            {classification?.ambiguous && classification.candidates.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] text-sic-muted">Chain:</span>
                {classification.candidates.slice(0, 4).map((candidate) => {
                  const selected = classification.chainId === candidate.chainId;
                  return (
                    <button
                      key={`${candidate.chainId}-${candidate.source}`}
                      type="button"
                      onClick={() => {
                        setClassification({
                          ...classification,
                          chainId: candidate.chainId,
                          chainName: candidate.chainName,
                          ambiguous: false,
                          confidence: Math.min(0.95, classification.confidence + 0.1),
                          label: candidate.isToken
                            ? `${candidate.chainName} · token${candidate.tokenSymbol ? ` · ${candidate.tokenSymbol}` : ''}`
                            : candidate.hasCode === false
                              ? `EVM wallet · ${candidate.chainName}`
                              : `${candidate.chainName} · contract`,
                          kind: candidate.isToken
                            ? 'token'
                            : candidate.hasCode === false
                              ? 'wallet'
                              : 'contract',
                          mode: candidate.isToken
                            ? 'token'
                            : candidate.hasCode === false
                              ? 'wallet'
                              : 'contract',
                        });
                        if (!modeLocked) {
                          setMode(
                            candidate.isToken
                              ? 'token'
                              : candidate.hasCode === false
                                ? 'wallet'
                                : 'contract',
                          );
                        }
                      }}
                      className={cn(
                        'border px-2 py-0.5 font-mono text-[10px] tracking-wide transition-colors',
                        selected
                          ? 'border-sic-primary/50 bg-sic-primary-muted text-sic-primary'
                          : 'border-sic-border text-sic-muted hover:border-sic-primary/40 hover:text-sic-foreground',
                      )}
                    >
                      {candidate.chainName}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {detectError ? (
              <span className="font-mono text-[10px] text-sic-danger">{detectError}</span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4">
          <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
            Try examples
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example.label}
                type="button"
                onClick={() => {
                  setModeLocked(false);
                  setQuery(example.label);
                }}
                className={cn(
                  'border border-sic-border bg-sic-surface/40 px-2.5 py-1 text-left text-xs text-sic-muted transition-colors',
                  'hover:border-sic-primary/40 hover:bg-sic-primary-muted hover:text-sic-foreground',
                )}
              >
                {example.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex max-w-lg flex-wrap gap-2">
          <Link href="/signup">
            <Button type="button" variant="primary" size="md" className="rounded-md">
              Launch Specko
            </Button>
          </Link>
          <Link href="/login">
            <Button type="button" variant="secondary" size="md" className="rounded-md">
              Log in
            </Button>
          </Link>
        </div>
      </div>

      <TargetPreviewWidget
        classification={classification}
        detecting={detecting}
        onSelectAddress={selectTokenAddress}
        onFirstMoverReady={onFirstMoverReady}
        demoHighlightTop={demoHighlightTop}
      />
    </section>
  );
}
