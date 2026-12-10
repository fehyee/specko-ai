'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';

import { cn } from '@sic-ai/ui';

const ASK_AGENT_MODE_KEY = 'sic.ask.agentMode';

const PROMPTS = [
  'What Solana pools are trending in the last 24h?',
  'Which moves still have real liquidity?',
  'Suggest 3 tokens smart money holds that the crowd has not found',
  'Who is buying the hottest Solana pool right now?',
  'What changed in the market today?',
] as const;

type AgentMode = 'fast' | 'expert';

function readAskAgentMode(): AgentMode {
  if (typeof window === 'undefined') return 'expert';
  try {
    return window.localStorage.getItem(ASK_AGENT_MODE_KEY) === 'fast' ? 'fast' : 'expert';
  } catch {
    return 'expert';
  }
}

function storeAskAgentMode(mode: AgentMode) {
  try {
    window.localStorage.setItem(ASK_AGENT_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function DashboardAskPrompt() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<AgentMode>('expert');
  const [modeOpen, setModeOpen] = useState(false);
  const modeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMode(readAskAgentMode());
  }, []);

  useEffect(() => {
    if (!modeOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!modeRef.current?.contains(event.target as Node)) setModeOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setModeOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [modeOpen]);

  function chooseMode(next: AgentMode) {
    setMode(next);
    storeAskAgentMode(next);
    setModeOpen(false);
  }

  function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    storeAskAgentMode(mode);
    router.push(`/app/ask?q=${encodeURIComponent(trimmed)}`);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    ask(query);
  }

  return (
    <section className="mx-auto w-full max-w-4xl px-1 py-4 text-center" aria-label="Ask Specko">
      <h2 className="font-display text-4xl tracking-tight text-sic-foreground sm:text-5xl">Ask Specko</h2>
      <p className="mt-3 text-base text-sic-muted sm:text-lg">Stop searching. Ask what the market is doing.</p>

      <form onSubmit={onSubmit} className="mt-7">
        <label className="sr-only" htmlFor="dashboard-ask">
          Ask Specko
        </label>
        <div
          className={cn(
            'flex items-center gap-3 rounded-3xl border border-sic-border bg-sic-surface/80 px-3 py-3 shadow-[0_18px_48px_rgba(11,15,14,0.32)] sm:px-4 sm:py-3.5',
            'focus-within:border-sic-primary/45',
          )}
        >
          <div ref={modeRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={modeOpen}
              aria-label="Answer depth"
              title={mode === 'expert' ? 'Expert — deeper multi-step analysis' : 'Fast — quicker lookups'}
              onClick={() => setModeOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-full border border-sic-border bg-sic-background/70 px-3 py-2 text-sm text-sic-foreground transition-colors hover:border-sic-primary/40"
            >
              <Sparkles className="h-3.5 w-3.5 text-sic-primary" strokeWidth={1.8} />
              {mode === 'expert' ? 'Expert' : 'Fast'}
              <ChevronDown className={cn('h-3.5 w-3.5 text-sic-muted transition-transform', modeOpen && 'rotate-180')} />
            </button>
            {modeOpen ? (
              <ul
                role="listbox"
                aria-label="Answer depth"
                className="absolute top-[calc(100%+8px)] left-0 z-30 min-w-[9.5rem] overflow-hidden rounded-xl border border-sic-border bg-sic-surface-elevated py-1 text-left shadow-lg"
              >
                {(
                  [
                    ['expert', 'Expert', 'Deeper multi-step analysis'],
                    ['fast', 'Fast', 'Quicker lookups'],
                  ] as const
                ).map(([value, label, hint]) => (
                  <li key={value} role="option" aria-selected={mode === value}>
                    <button
                      type="button"
                      onClick={() => chooseMode(value)}
                      className={cn(
                        'flex w-full flex-col px-3 py-2 text-left transition-colors hover:bg-sic-primary/10',
                        mode === value ? 'text-sic-primary' : 'text-sic-foreground',
                      )}
                    >
                      <span className="text-sm">{label}</span>
                      <span className="text-[11px] text-sic-muted">{hint}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <input
            id="dashboard-ask"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ask about a pool, wallet, or what moved today"
            className="min-w-0 flex-1 bg-transparent py-2 text-left text-base text-sic-foreground outline-none placeholder:text-sic-muted/70 sm:text-lg"
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="submit"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sic-primary text-[#0b0f0e] transition-colors hover:bg-sic-primary/90 disabled:opacity-40"
            aria-label="Ask Specko"
            disabled={!query.trim()}
          >
            <ArrowRight className="h-5 w-5" strokeWidth={2.2} />
          </button>
        </div>
      </form>

      <div
        className="sic-marquee group relative mt-5 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]"
        aria-label="Suggested questions"
      >
        <div
          className="sic-marquee-track sic-marquee-left flex w-max gap-3 py-1"
          style={{ ['--marquee-duration' as string]: '36s' }}
        >
          {[...PROMPTS, ...PROMPTS].map((prompt, index) => {
            const duplicate = index >= PROMPTS.length;
            return (
              <button
                key={`${prompt}-${index}`}
                type="button"
                onClick={() => ask(prompt)}
                tabIndex={duplicate ? -1 : 0}
                aria-hidden={duplicate || undefined}
                className="shrink-0 rounded-full border border-sic-border/80 bg-sic-surface/50 px-4 py-2 text-left text-sm text-sic-muted transition-colors hover:border-sic-primary/40 hover:text-sic-foreground"
              >
                {prompt}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
