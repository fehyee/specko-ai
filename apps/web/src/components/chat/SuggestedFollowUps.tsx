'use client';

import { ArrowUpRight } from 'lucide-react';

import type { SuggestedFollowUp } from '@/lib/suggested-followups';

type SuggestedFollowUpsProps = {
  questions: SuggestedFollowUp[];
  disabled?: boolean;
  onPick: (question: string) => void;
};

export function SuggestedFollowUps({
  questions,
  disabled,
  onPick,
}: SuggestedFollowUpsProps) {
  if (!questions.length) return null;

  return (
    <div className="mr-auto min-w-0 max-w-[92%]">
      <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Ask next</p>
      <ul className="mt-2 grid w-full min-w-0 max-w-full auto-cols-[minmax(11rem,16rem)] grid-flow-col grid-rows-2 gap-1.5 overflow-x-auto pb-1 md:flex md:flex-col md:overflow-visible">
        {questions.map((question) => (
          <li key={question.send} className="min-w-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(question.send)}
              className="flex h-full w-full min-w-0 items-center justify-between gap-3 border border-sic-border bg-sic-surface/50 px-3 py-2 text-left text-sm text-sic-foreground transition-colors hover:border-sic-primary/45 hover:bg-sic-primary-muted/25 disabled:opacity-50"
            >
              <span className="line-clamp-2 min-w-0 md:line-clamp-none md:break-words md:[overflow-wrap:anywhere]">
                {question.label}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-sic-primary" strokeWidth={1.8} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
