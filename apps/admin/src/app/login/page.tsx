'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';

export default function AdminLoginPage() {
  const { requestOtp, verifyOtp, user, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => {
      setResendIn((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendIn]);

  if (!loading && user) {
    router.replace('/');
  }

  async function onRequest(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await requestOtp(email.trim().toLowerCase());
      setStep('code');
      setResendIn(5);
      setInfo(
        process.env.NODE_ENV === 'development'
          ? 'Code sent (or logged in the API terminal as [DEV AUTH] OTP).'
          : 'If that admin account exists, a 6-digit code was emailed.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send code');
    } finally {
      setBusy(false);
    }
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyOtp(email.trim().toLowerCase(), code.trim());
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-16">
      <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
        Operations
      </p>
      <h1 className="mt-2 font-display text-3xl tracking-wide">Admin sign-in</h1>
      <p className="mt-2 text-sm text-sic-muted">
        Passwordless OTP for allowlisted operators. Codes expire in 15 minutes.
      </p>

      {step === 'email' ? (
        <form onSubmit={onRequest} className="mt-8 space-y-4">
          <label className="block">
            <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
              Admin email
            </span>
            <input
              type="email"
              name="admin-email"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@…"
              className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface px-3 text-sm outline-none focus:border-sic-primary/50"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="sic-btn-noise inline-flex h-11 w-full items-center justify-center bg-sic-primary text-sm font-medium text-sic-background disabled:opacity-50"
          >
            <span className="relative z-[1]">{busy ? 'Sending…' : 'Send OTP'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={onVerify} className="mt-8 space-y-4">
          <p className="text-sm text-sic-muted">
            Enter the 6-digit code from your email.
          </p>
          <label className="block">
            <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
              6-digit code
            </span>
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface px-3 font-mono text-lg tracking-[0.35em] outline-none focus:border-sic-primary/50"
            />
          </label>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="sic-btn-noise inline-flex h-11 w-full items-center justify-center bg-sic-primary text-sm font-medium text-sic-background disabled:opacity-50"
          >
            <span className="relative z-[1]">{busy ? 'Verifying…' : 'Enter console'}</span>
          </button>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              disabled={busy || resendIn > 0}
              className="text-xs text-sic-muted hover:text-sic-foreground disabled:opacity-50"
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await requestOtp(email.trim().toLowerCase());
                  setResendIn(5);
                  setInfo(
                    process.env.NODE_ENV === 'development'
                      ? 'New code sent (check API terminal for [DEV AUTH] OTP).'
                      : 'A new code was sent.',
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not resend code');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
            </button>
            <button
              type="button"
              className="text-xs text-sic-muted hover:text-sic-foreground"
              onClick={() => {
                setStep('email');
                setCode('');
                setError(null);
                setResendIn(0);
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}

      {info ? <p className="mt-4 text-sm text-sic-primary">{info}</p> : null}
      {error ? <p className="mt-4 text-sm text-sic-danger">{error}</p> : null}
    </main>
  );
}
