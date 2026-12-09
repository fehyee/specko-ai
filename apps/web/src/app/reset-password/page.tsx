'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import { Button } from '@sic-ai/ui';

import { BrandMark } from '@/components/brand/Logo';
import { PageWatermark } from '@/components/brand/PageWatermark';
import { PageLoader } from '@/components/ui/PageLoader';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { useToast } from '@/components/ui/toast';
import { resetPasswordWithToken } from '@/lib/auth';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const { push: toast } = useToast();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) {
      toast({
        tone: 'danger',
        eyebrow: 'Reset',
        title: 'Missing reset token',
        description: 'Open the link from your email again.',
      });
      return;
    }
    if (password !== confirm) {
      toast({
        tone: 'warning',
        eyebrow: 'Reset',
        title: 'Passwords do not match',
        description: 'Confirm the new password exactly.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await resetPasswordWithToken(token, password);
      toast({
        tone: 'success',
        eyebrow: 'Reset',
        title: 'Password updated',
        description: 'Sign in with your new password.',
      });
      router.replace('/login?reset=1');
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Reset',
        title: 'Could not reset password',
        description: err instanceof Error ? err.message : 'Request a new reset link.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-3">
      {!token ? (
        <p className="border border-sic-danger/30 bg-sic-danger/10 px-3 py-2 text-sm text-sic-danger">
          This reset link is missing a token. Request a new one from the forgot-password page.
        </p>
      ) : null}

      <PasswordInput
        label="New password"
        required
        minLength={8}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
      />

      <PasswordInput
        label="Confirm password"
        required
        minLength={8}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="new-password"
      />

      <Button
        type="submit"
        disabled={submitting || !token}
        className="mt-2 h-11 w-full rounded-md tracking-wide"
      >
        {submitting ? 'Updating…' : 'Update password'}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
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
            Reset password
          </h1>
          <p className="mt-2 max-w-sm text-sm text-sic-muted">Choose a new password for your account.</p>
        </div>

        <Suspense fallback={<div className="mt-10"><PageLoader fullScreen={false} label="Loading reset" size={28} /></div>}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
