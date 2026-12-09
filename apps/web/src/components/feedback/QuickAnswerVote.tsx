'use client';

import { useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { submitFeedback } from '@/lib/feedback';

type Vote = 'up' | 'down';

type Props = {
  context?: Record<string, unknown>;
  className?: string;
  onError?: (message: string) => void;
};

export function QuickAnswerVote({ context, className, onError }: Props) {
  const [picked, setPicked] = useState<Vote | null>(null);
  const [busy, setBusy] = useState(false);

  async function vote(next: Vote) {
    if (busy || picked) return;
    setBusy(true);
    try {
      await submitFeedback({
        kind: 'ANSWER_REPORT',
        message: next === 'up' ? 'Quick upvote — helpful answer' : 'Quick downvote — not helpful',
        rating: next === 'up' ? 5 : 1,
        context: {
          ...context,
          vote: next,
          quick: true,
          href: typeof window !== 'undefined' ? window.location.href : undefined,
        },
      });
      setPicked(next);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not send feedback');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('inline-flex items-center gap-0.5', className)}>
      <button
        type="button"
        disabled={busy || picked != null}
        title="Helpful"
        aria-label="Thumbs up — helpful"
        aria-pressed={picked === 'up'}
        onClick={() => void vote('up')}
        className={cn(
          'inline-flex h-6 w-6 items-center justify-center transition-colors disabled:opacity-50',
          picked === 'up'
            ? 'text-sic-primary'
            : 'text-sic-muted hover:text-sic-primary disabled:hover:text-sic-muted',
        )}
      >
        <ThumbsUp
          className="h-3.5 w-3.5"
          strokeWidth={1.8}
          fill={picked === 'up' ? 'currentColor' : 'none'}
        />
      </button>
      <button
        type="button"
        disabled={busy || picked != null}
        title="Not helpful"
        aria-label="Thumbs down — not helpful"
        aria-pressed={picked === 'down'}
        onClick={() => void vote('down')}
        className={cn(
          'inline-flex h-6 w-6 items-center justify-center transition-colors disabled:opacity-50',
          picked === 'down'
            ? 'text-sic-danger'
            : 'text-sic-muted hover:text-sic-danger disabled:hover:text-sic-muted',
        )}
      >
        <ThumbsDown
          className="h-3.5 w-3.5"
          strokeWidth={1.8}
          fill={picked === 'down' ? 'currentColor' : 'none'}
        />
      </button>
    </div>
  );
}
