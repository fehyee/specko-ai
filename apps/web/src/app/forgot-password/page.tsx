'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

import { Button } from '@sic-ai/ui';

import { BrandMark } from '@/components/brand/Logo';
import { PageWatermark } from '@/components/brand/PageWatermark';
import { useToast } from '@/components/ui/toast';
import { requestPasswordReset } from '@/lib/auth';

function ForgotPasswordForm() {
  const { push: toast } = useToast();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const result = await requestPasswordReset(email.trim());
      toast({
        tone: 'success',
        eyebrow: 'Reset',
        title: 'Check your inbox',
        description: result.message,
      });
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Reset',
        title: 'Could not send reset email',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-3">
      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Email
        </span>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface/70 px-3 text-sm text-sic-foreground outline-none focus:border-sic-primary/50"
        />
      </label>

      <Button type="submit" disabled={submitting} className="mt-2 h-11 w-full rounded-md tracking-wide">
        {submitting ? 'Sending…' : 'Send reset link'}
      </Button>
    </form>
  );
}

export default function ForgotPasswordPage() {
  return (
    <main className="sic-atmosphere relative flex min-h-dvh flex-col items-center justify-center bg-sic-background px-6 py-12">
      <PageWatermark />
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_45%_at_50%_-5%,rgba(189,255,0,0.12),transparent_55%)]" />
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:48px_48px]" />
      </div>

      <Link
        href="/login"
        className="absolute top-5 left-4 z-20 inline-flex items-center gap-2 border border-sic-border bg-sic-surface/80 px-3 py-2 text-sm text-sic-muted backdrop-blur-sm transition-colors hover:border-sic-primary/40 hover:text-sic-foreground sm:top-6 sm:left-6"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.75} />
        Back to login
      </Link>

      <div className="relative z-10 w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="inline-flex">
            <BrandMark size={30} />
          </Link>
          <h1 className="mt-10 font-display text-3xl tracking-wide text-sic-foreground">
            Forgot password
          </h1>
          <p className="mt-2 max-w-sm text-sm text-sic-muted">
            Enter your account email and we&apos;ll send a reset link if it exists.
          </p>
        </div>

        <Suspense fallback={null}>
          <ForgotPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
