'use client';

import { FormEvent, useState } from 'react';
import { Flag, MessageSquareWarning, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { submitFeedback, type FeedbackKind } from '@/lib/feedback';

type Props = {
  kind?: FeedbackKind;
  context?: Record<string, unknown>;
  className?: string;
  /** Compact icon button for chat bubbles */
  compact?: boolean;
  label?: string;
  onSubmitted?: () => void;
  onError?: (message: string) => void;
};

export function FeedbackButton({
  kind = 'ANSWER_REPORT',
  context,
  className,
  compact = true,
  label,
  onSubmitted,
  onError,
}: Props) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3 || busy) return;
    setBusy(true);
    try {
      await submitFeedback({
        kind,
        message: trimmed,
        context: {
          ...context,
          href: typeof window !== 'undefined' ? window.location.href : undefined,
        },
      });
      setDone(true);
      setMessage('');
      onSubmitted?.();
      window.setTimeout(() => {
        setOpen(false);
        setDone(false);
      }, 1200);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not send feedback');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={label || (kind === 'ANSWER_REPORT' ? 'Report this answer' : 'Send feedback')}
        aria-label={label || (kind === 'ANSWER_REPORT' ? 'Report this answer' : 'Send feedback')}
        className={cn(
          compact
            ? 'inline-flex h-6 w-6 items-center justify-center text-sic-muted transition-colors hover:text-sic-primary'
            : 'inline-flex items-center gap-1.5 border border-sic-border px-2 py-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:border-sic-primary/40 hover:text-sic-primary',
        )}
      >
        {kind === 'ANSWER_REPORT' ? (
          <Flag className="h-3.5 w-3.5" strokeWidth={1.8} />
        ) : (
          <MessageSquareWarning className="h-3.5 w-3.5" strokeWidth={1.8} />
        )}
        {!compact ? <span>{label || 'Feedback'}</span> : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-30 mt-1 w-[min(20rem,calc(100vw-2rem))] border border-sic-border bg-sic-surface p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">
              {kind === 'ANSWER_REPORT' ? 'Report answer' : kind === 'ESCALATION' ? 'Escalate' : 'Feature feedback'}
            </p>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="text-sic-muted hover:text-sic-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {done ? (
            <p className="text-sm text-sic-primary">Thanks — we got it.</p>
          ) : (
            <form onSubmit={onSubmit} className="space-y-2">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                required
                minLength={3}
                placeholder={
                  kind === 'ANSWER_REPORT'
                    ? 'What was wrong or missing in this answer?'
                    : 'Tell us what to improve…'
                }
                className="w-full resize-y border border-sic-border bg-sic-background px-2 py-1.5 text-sm text-sic-foreground placeholder:text-sic-muted focus:border-sic-primary/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || message.trim().length < 3}
                className="inline-flex h-8 w-full items-center justify-center border border-sic-primary/40 bg-sic-primary-muted text-xs text-sic-primary hover:bg-sic-primary hover:text-sic-background disabled:opacity-50"
              >
                {busy ? 'Sending…' : 'Submit'}
              </button>
            </form>
          )}
        </div>
      ) : null}
    </div>
  );
}
