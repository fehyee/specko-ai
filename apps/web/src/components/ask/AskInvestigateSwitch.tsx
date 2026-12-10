'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { cn } from '@sic-ai/ui';

import { AskSicWorkspace } from '@/components/ask/AskSicWorkspace';
import { AiChatIcon, InvestigateIcon } from '@/components/icons/product-icons';
import { InvestigateWorkspace } from '@/components/investigate/InvestigateWorkspace';

type DeskMode = 'ai' | 'investigate';

function readMode(value: string | null): DeskMode {
  return value === 'investigate' ? 'investigate' : 'ai';
}

function useDesktopDesk() {
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const apply = () => setDesktop(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  return desktop;
}

export function AskInvestigateSwitch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = readMode(searchParams.get('mode'));
  const desktop = useDesktopDesk();
  const showInvestigate = mode === 'investigate' && !desktop;

  useEffect(() => {
    if (!desktop || mode !== 'investigate') return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('mode');
    const qs = params.toString();
    router.replace(qs ? `/app/investigations?${qs}` : '/app/investigations');
  }, [desktop, mode, router, searchParams]);

  function selectMode(next: DeskMode) {
    if (next === mode) return;
    const params = new URLSearchParams();
    params.set('mode', next);
    router.replace(`/app/ask?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className="grid shrink-0 grid-cols-2 divide-x divide-sic-border border-b border-sic-border bg-sic-background lg:hidden"
        role="tablist"
        aria-label="Specko desk"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'ai'}
          onClick={() => selectMode('ai')}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight md:gap-1 md:px-2 md:py-2.5 md:text-[10px] lg:text-xs',
            mode === 'ai'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted hover:text-sic-foreground',
          )}
        >
          <AiChatIcon className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" />
          Specko AI
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'investigate'}
          onClick={() => selectMode('investigate')}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight md:gap-1 md:px-2 md:py-2.5 md:text-[10px] lg:text-xs',
            mode === 'investigate'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted hover:text-sic-foreground',
          )}
        >
          <InvestigateIcon className="h-3.5 w-3.5 shrink-0 md:h-5 md:w-5" />
          Investigate
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {showInvestigate ? <InvestigateWorkspace /> : <AskSicWorkspace />}
      </div>
    </div>
  );
}
