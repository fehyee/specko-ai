'use client';

import { FormEvent, useState } from 'react';

import { Button, cn } from '@sic-ai/ui';
import { Loader2 } from 'lucide-react';

import { useToast } from '@/components/ui/toast';
import { joinWaitlist } from '@/lib/auth';

export function WaitlistForm({
  source = 'landing',
  className,
  inputId,
}: {
  source?: string;
  className?: string;
  inputId?: string;
}) {
  const fieldId = inputId ?? `sic-waitlist-email-${source}`;
  const { push } = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const value = email.trim();
    if (!value) return;
    setBusy(true);
    try {
      const message = await joinWaitlist(value, source);
      setDone(true);
      push({
        tone: 'success',
        eyebrow: 'Waitlist',
        title: "You're on the list",
        description: message,
      });
    } catch (err) {
      push({
        tone: 'danger',
        eyebrow: 'Waitlist',
        title: 'Could not join',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className={cn('text-sm text-sic-foreground', className)}>
        You&apos;re on the list. We&apos;ll email you when Specko opens.
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className={cn('flex w-full flex-col gap-2 sm:flex-row sm:items-center', className)}
    >
      <label className="sr-only" htmlFor={fieldId}>
        Email
      </label>
      <input
        id={fieldId}
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@desk.com"
        className="h-10 min-w-0 flex-1 border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground placeholder:text-sic-muted"
      />
      <Button
        type="submit"
        variant="primary"
        size="md"
        disabled={busy}
        className="h-10 shrink-0 rounded-md sm:w-auto"
      >
        {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
        Join the waitlist
      </Button>
    </form>
  );
}
