'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { Button, cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { useToast } from '@/components/ui/toast';
import { updateUsername } from '@/lib/auth';

const TAG_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{2,31}$/;

export function ConvictionUsernameGate() {
  const { user, loading, refreshUser } = useAuth();
  const { push } = useToast();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsTag = !loading && Boolean(user) && !user?.username?.trim();

  useEffect(() => {
    if (!needsTag) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [needsTag]);

  if (!needsTag) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = username.trim();
    if (!TAG_PATTERN.test(next)) {
      setError('3–32 characters, start with a letter, letters / numbers / _ only.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await updateUsername(next);
      push({
        tone: 'success',
        eyebrow: 'Profile',
        title: 'Tag set',
        description: result.message || `Conviction callouts will show @${result.username}.`,
      });
      await refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save tag');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conviction-username-title"
    >
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="w-full max-w-md border border-sic-border bg-sic-background p-5 shadow-2xl"
      >
        <p className="font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">
          Required
        </p>
        <h2
          id="conviction-username-title"
          className="mt-2 font-display text-xl tracking-wide text-sic-foreground"
        >
          Set your Specko tag
        </h2>
        <p className="mt-2 text-sm text-sic-muted">
          Conviction callouts are signed to your public tag (@handle), not your email or wallet.
          Choose one before you continue.
        </p>

        <label className="mt-5 block">
          <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
            Public tag
          </span>
          <div className="mt-1.5 flex items-center border border-sic-border bg-sic-surface focus-within:border-sic-primary/50">
            <span className="pl-3 font-mono text-sm text-sic-muted">@</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoFocus
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z][A-Za-z0-9_]{2,31}"
              placeholder="your_tag"
              className="h-11 w-full bg-transparent px-2 text-sm text-sic-foreground outline-none"
            />
          </div>
        </label>

        {error ? (
          <p className="mt-3 border border-sic-danger/40 bg-sic-danger/10 px-2 py-1.5 text-sm text-sic-danger">
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={busy || !username.trim()}
          className={cn('mt-5 w-full', busy && 'opacity-70')}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue to Conviction Call-out'}
        </Button>
      </form>
    </div>
  );
}
