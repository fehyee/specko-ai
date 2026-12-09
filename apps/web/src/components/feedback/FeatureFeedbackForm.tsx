'use client';

import { FormEvent, useState } from 'react';

import { cn } from '@sic-ai/ui';

import { SicSelect } from '@/components/ui/SicSelect';
import { submitFeedback, type FeedbackKind } from '@/lib/feedback';

type Props = {
  defaultKind?: FeedbackKind;
  className?: string;
  onSubmitted?: () => void;
};

export function FeatureFeedbackForm({ defaultKind = 'FEATURE', className, onSubmitted }: Props) {
  const [kind, setKind] = useState<FeedbackKind>(defaultKind);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3 || busy) return;
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      await submitFeedback({
        kind,
        message: trimmed,
        context: {
          source: 'settings',
          href: typeof window !== 'undefined' ? window.location.href : undefined,
        },
      });
      setMessage('');
      setOk(true);
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send feedback');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={cn('space-y-3', className)}>
      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Type</span>
        <SicSelect
          value={kind}
          onChange={(v) => setKind(v as FeedbackKind)}
          className="mt-1.5 block w-full"
          buttonClassName="h-10 px-3"
          aria-label="Type"
          options={[
            { value: 'FEATURE', label: 'Feature feedback' },
            { value: 'ESCALATION', label: 'Escalate an issue' },
            { value: 'ANSWER_REPORT', label: 'Report an AI answer' },
          ]}
        />
      </label>
      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Message
        </span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          required
          minLength={3}
          placeholder="What should we know?"
          className="mt-1.5 w-full resize-y border border-sic-border bg-sic-background px-3 py-2 text-sm text-sic-foreground placeholder:text-sic-muted outline-none focus:border-sic-primary/50"
        />
      </label>
      {error ? <p className="text-sm text-sic-danger">{error}</p> : null}
      {ok ? <p className="text-sm text-sic-primary">Thanks — feedback sent to the team.</p> : null}
      <button
        type="submit"
        disabled={busy || message.trim().length < 3}
        className="sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background disabled:opacity-50"
      >
        <span className="relative z-[1]">{busy ? 'Sending…' : 'Send feedback'}</span>
      </button>
    </form>
  );
}
