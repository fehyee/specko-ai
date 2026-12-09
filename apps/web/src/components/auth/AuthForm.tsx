'use client';

import { GoogleLogin } from '@react-oauth/google';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';

import { Button, cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { BrandMark } from '@/components/brand/Logo';
import { PageWatermark } from '@/components/brand/PageWatermark';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { useToast } from '@/components/ui/toast';
import { googleClientId, resendEmailOtp, verifyEmailOtp, fetchAccessStatus, getInviteCode } from '@/lib/auth';
import { LEARN_ORIGIN } from '@/lib/learn';
import { WaitlistForm } from '@/components/marketing/WaitlistForm';
import { PageLoader } from '@/components/ui/PageLoader';

type Mode = 'login' | 'signup';
type SignupStep = 'form' | 'otp';
type TermsDecision = 'accepted' | 'rejected' | null;

type Props = {
  mode: Mode;
};

export function AuthForm({ mode }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/app';
  const resetOk = searchParams.get('reset') === '1';
  const verifiedOk = searchParams.get('verified') === '1';
  const idleTimeout = searchParams.get('reason') === 'idle';
  const { login, register, loginGoogle } = useAuth();
  const { push: toast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [otp, setOtp] = useState('');
  const [signupStep, setSignupStep] = useState<SignupStep>('form');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const googleEnabled = Boolean(googleClientId());
  const [inviteLoaded, setInviteLoaded] = useState(false);
  const [inviteRequired, setInviteRequired] = useState(false);
  const [inviteOk, setInviteOk] = useState(true);
  const [termsDecision, setTermsDecision] = useState<TermsDecision>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAccessStatus(getInviteCode()).then((status) => {
      if (cancelled) return;
      setInviteRequired(status.inviteRequired);
      setInviteOk(status.inviteValid);
      setInviteLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        toast({
          tone: 'success',
          eyebrow: 'Session',
          title: 'Signed in',
          description: 'Welcome back to the investigation console.',
        });
        router.replace(nextPath);
        return;
      }

      if (signupStep === 'form') {
        if (termsDecision !== 'accepted') {
          setError(
            termsDecision === 'rejected'
              ? 'You need to accept the Terms of Service and Privacy Policy to create an account.'
              : 'Accept the Terms of Service and Privacy Policy to create an account.',
          );
          return;
        }
        const result = await register(email.trim(), password, username.trim() || undefined);
        setSignupStep('otp');
        toast({
          tone: 'info',
          eyebrow: 'Verify',
          title: 'Check your email',
          description: result.message,
        });
        return;
      }

      const result = await verifyEmailOtp({ email: email.trim(), code: otp.trim() });
      toast({
        tone: 'success',
        eyebrow: 'Verified',
        title: 'Email confirmed',
        description: result.message,
      });
      router.replace(`/login?verified=1${nextPath !== '/app' ? `&next=${encodeURIComponent(nextPath)}` : ''}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      setError(message);
      toast({ tone: 'danger', eyebrow: 'Auth', title: 'Request failed', description: message });
    } finally {
      setSubmitting(false);
    }
  }

  async function onResendOtp() {
    setError(null);
    setSubmitting(true);
    try {
      const result = await resendEmailOtp(email.trim());
      toast({
        tone: 'info',
        eyebrow: 'Verify',
        title: 'Code sent',
        description: result.message,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not resend code';
      setError(message);
      toast({ tone: 'danger', eyebrow: 'Verify', title: 'Resend failed', description: message });
    } finally {
      setSubmitting(false);
    }
  }

  const showOtp = mode === 'signup' && signupStep === 'otp';

  if (mode === 'signup' && !inviteLoaded) {
    return <PageLoader label="Checking invite" />;
  }

  if (mode === 'signup' && inviteRequired && !inviteOk) {
    return (
      <main className="sic-atmosphere relative flex min-h-dvh flex-col items-center justify-center bg-sic-background px-6 py-12 pt-[max(3rem,calc(env(safe-area-inset-top)+2.5rem))] pb-[max(3rem,calc(env(safe-area-inset-bottom)+2.5rem))]">
        <PageWatermark />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_45%_at_50%_-5%,rgba(189,255,0,0.12),transparent_55%)]" />
          <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:48px_48px]" />
        </div>

        <Link
          href="/"
          className="absolute top-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] left-4 z-20 inline-flex items-center gap-2 border border-sic-border bg-sic-surface/80 px-3 py-2 text-sm text-sic-muted backdrop-blur-sm transition-colors hover:border-sic-primary/40 hover:text-sic-foreground sm:left-6"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.75} />
          Back to home
        </Link>

        <div className="relative z-10 w-full max-w-md">
          <div className="flex flex-col items-center text-center">
            <Link href="/" className="inline-flex">
              <BrandMark size={30} />
            </Link>
            <h1 className="mt-10 font-display text-3xl tracking-wide text-sic-foreground">
              Specko waitlist
            </h1>
            <p className="mt-2 max-w-sm text-sm text-sic-muted">
              Sign-up is invite-only. Join the waitlist and we&apos;ll email you when Specko opens.
            </p>
          </div>
          <div className="mt-8">
            <WaitlistForm source="signup" />
          </div>
          <p className="mt-8 text-center text-sm text-sic-muted">
            Already have an account?{' '}
            <Link
              href={`/login${nextPath !== '/app' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
              className="text-sic-primary hover:underline"
            >
              Log in
            </Link>
          </p>
          <AuthLegalLinks />
        </div>
      </main>
    );
  }

  return (
    <main className="sic-atmosphere relative flex min-h-dvh flex-col items-center justify-center bg-sic-background px-6 py-12 pt-[max(3rem,calc(env(safe-area-inset-top)+2.5rem))] pb-[max(3rem,calc(env(safe-area-inset-bottom)+2.5rem))]">
      <PageWatermark />
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_45%_at_50%_-5%,rgba(189,255,0,0.12),transparent_55%)]" />
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:48px_48px]" />
      </div>

      <Link
        href="/"
        className="absolute top-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] left-4 z-20 inline-flex items-center gap-2 border border-sic-border bg-sic-surface/80 px-3 py-2 text-sm text-sic-muted backdrop-blur-sm transition-colors hover:border-sic-primary/40 hover:text-sic-foreground sm:left-6"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.75} />
        Back to home
      </Link>

      <div className="relative z-10 w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="inline-flex">
            <BrandMark size={30} />
          </Link>

          <h1 className="mt-10 font-display text-3xl tracking-wide text-sic-foreground">
            {mode === 'login' ? 'Log in' : showOtp ? 'Verify email' : 'Create account'}
          </h1>
          <p className="mt-2 max-w-sm text-sm text-sic-muted">
            {mode === 'login'
              ? 'Continue investigating with your SIC account.'
              : showOtp
                ? `Enter the 6-digit code sent to ${email}.`
                : 'Start free — evidence first, explanations after.'}
          </p>
        </div>

        <form onSubmit={onSubmit} className="mt-8 space-y-3">
          {mode === 'login' && resetOk ? (
            <p className="border border-sic-success/30 bg-sic-success/10 px-3 py-2 text-sm text-sic-success">
              Password updated. Log in with your new password.
            </p>
          ) : null}
          {mode === 'login' && verifiedOk ? (
            <p className="border border-sic-success/30 bg-sic-success/10 px-3 py-2 text-sm text-sic-success">
              Email verified. Log in to open the console.
            </p>
          ) : null}
          {mode === 'login' && idleTimeout ? (
            <p className="border border-sic-warning/35 bg-sic-warning/10 px-3 py-2 text-sm text-sic-warning">
              You were signed out after 30 minutes of inactivity. Log in to continue.
            </p>
          ) : null}

          {!showOtp ? (
            <>
              {mode === 'signup' ? (
                <label className="block">
                  <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                    Public tag
                  </span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    placeholder="optional @handle for callouts"
                    className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface/70 px-3 text-sm text-sic-foreground outline-none placeholder:text-sic-muted/60 focus:border-sic-primary/50"
                  />
                </label>
              ) : null}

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
                  className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface/70 px-3 text-sm text-sic-foreground outline-none placeholder:text-sic-muted/60 focus:border-sic-primary/50"
                />
              </label>

              <PasswordInput
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />

              {mode === 'login' ? (
                <div className="flex justify-end">
                  <Link
                    href="/forgot-password"
                    className="font-mono text-[11px] text-sic-muted hover:text-sic-primary"
                  >
                    Forgot password?
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <label className="block">
              <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                Verification code
              </span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                required
                minLength={6}
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="one-time-code"
                placeholder="••••••"
                className="mt-1.5 h-11 w-full border border-sic-border bg-sic-surface/70 px-3 text-center font-mono text-lg tracking-[0.35em] text-sic-foreground outline-none placeholder:text-sic-muted/60 focus:border-sic-primary/50"
              />
            </label>
          )}

          {mode === 'signup' && !showOtp ? (
            <SignupTermsConsent decision={termsDecision} onChange={setTermsDecision} />
          ) : null}

          {error ? (
            <p className="font-mono text-[11px] text-sic-danger" role="alert">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            disabled={submitting || (mode === 'signup' && !showOtp && termsDecision !== 'accepted')}
            className="mt-2 h-11 w-full rounded-md tracking-wide"
          >
            {submitting
              ? showOtp
                ? 'Verifying…'
                : mode === 'login'
                  ? 'Signing in…'
                  : 'Creating…'
              : showOtp
                ? 'Verify & continue'
                : mode === 'login'
                  ? 'Log in'
                  : 'Create account'}
          </Button>

          {showOtp ? (
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setSignupStep('form');
                  setOtp('');
                  setError(null);
                }}
                className="font-mono text-[11px] text-sic-muted hover:text-sic-primary"
              >
                Edit details
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void onResendOtp()}
                className="font-mono text-[11px] text-sic-muted hover:text-sic-primary"
              >
                Resend code
              </button>
            </div>
          ) : null}
        </form>

        {!showOtp ? (
          <>
            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-sic-border" />
              <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">or</span>
              <div className="h-px flex-1 bg-sic-border" />
            </div>

            {googleEnabled ? (
              <div className="relative flex justify-center [&_iframe]:!w-full">
                <div
                  className={cn(
                    'flex w-full justify-center',
                    mode === 'signup' && termsDecision !== 'accepted' && 'pointer-events-none opacity-40',
                  )}
                >
                <GoogleLogin
                  onSuccess={async (response) => {
                    if (mode === 'signup' && termsDecision !== 'accepted') {
                      setError(
                        termsDecision === 'rejected'
                          ? 'You need to accept the Terms of Service and Privacy Policy to create an account.'
                          : 'Accept the Terms of Service and Privacy Policy to create an account.',
                      );
                      return;
                    }
                    if (!response.credential) {
                      setError('Google did not return a credential');
                      return;
                    }
                    setError(null);
                    setSubmitting(true);
                    try {
                      await loginGoogle(response.credential);
                      toast({
                        tone: 'success',
                        eyebrow: 'Session',
                        title: 'Signed in with Google',
                        description: 'Welcome back to the investigation console.',
                      });
                      router.replace(nextPath);
                    } catch (err) {
                      const message = err instanceof Error ? err.message : 'Google sign-in failed';
                      setError(message);
                      toast({
                        tone: 'danger',
                        eyebrow: 'Auth',
                        title: 'Google sign-in failed',
                        description: message,
                      });
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  onError={() => setError('Google sign-in failed')}
                  theme="filled_black"
                  size="large"
                  width="360"
                  text={mode === 'login' ? 'signin_with' : 'signup_with'}
                  shape="rectangular"
                />
                </div>
                {mode === 'signup' && termsDecision !== 'accepted' ? (
                  <button
                    type="button"
                    className="absolute inset-0 cursor-not-allowed"
                    aria-label="Accept the Terms of Service and Privacy Policy to continue with Google"
                    onClick={() =>
                      setError(
                        termsDecision === 'rejected'
                          ? 'You need to accept the Terms of Service and Privacy Policy to create an account.'
                          : 'Accept the Terms of Service and Privacy Policy to create an account.',
                      )
                    }
                  />
                ) : null}
              </div>
            ) : (
              <p className="border border-dashed border-sic-border px-3 py-3 text-center font-mono text-[11px] text-sic-muted">
                Google sign-in needs NEXT_PUBLIC_GOOGLE_CLIENT_ID (and GOOGLE_CLIENT_ID on the API).
              </p>
            )}
          </>
        ) : null}

        <p className="mt-8 text-center text-sm text-sic-muted">
          {mode === 'login' ? (
            !inviteLoaded || (inviteRequired && !inviteOk) ? (
              <>
                Specko waitlist.{' '}
                <Link href="/#waitlist" className="text-sic-primary hover:underline">
                  Join the waitlist
                </Link>
              </>
            ) : (
              <>
                No account?{' '}
                <Link
                  href={`/signup${nextPath !== '/app' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                  className="text-sic-primary hover:underline"
                >
                  Sign up
                </Link>
              </>
            )
          ) : (
            <>
              Already have an account?{' '}
              <Link
                href={`/login${nextPath !== '/app' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                className="text-sic-primary hover:underline"
              >
                Log in
              </Link>
            </>
          )}
        </p>
        <AuthLegalLinks />
      </div>
    </main>
  );
}

function SignupTermsConsent({
  decision,
  onChange,
}: {
  decision: TermsDecision;
  onChange: (next: TermsDecision) => void;
}) {
  return (
    <div className="border border-sic-border bg-sic-surface/50 px-3 py-3">
      <p className="text-xs leading-relaxed text-sic-muted">
        By clicking <span className="font-medium text-sic-foreground">Accept</span>, you agree that
        you have read our{' '}
        <a
          href={`${LEARN_ORIGIN}/terms`}
          target="_blank"
          rel="noreferrer"
          className="text-sic-foreground underline decoration-sic-border underline-offset-4 hover:text-sic-primary"
        >
          Terms of Service
        </a>{' '}
        and{' '}
        <a
          href={`${LEARN_ORIGIN}/privacy`}
          target="_blank"
          rel="noreferrer"
          className="text-sic-foreground underline decoration-sic-border underline-offset-4 hover:text-sic-primary"
        >
          Privacy Policy
        </a>
        .
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          type="button"
          size="sm"
          variant={decision === 'accepted' ? 'primary' : 'secondary'}
          aria-pressed={decision === 'accepted'}
          onClick={() => onChange('accepted')}
          className="h-9 w-full rounded-md font-mono text-[11px] tracking-[0.16em] uppercase"
        >
          Accept
        </Button>
        <Button
          type="button"
          size="sm"
          variant={decision === 'rejected' ? 'danger' : 'secondary'}
          aria-pressed={decision === 'rejected'}
          onClick={() => onChange('rejected')}
          className="h-9 w-full rounded-md font-mono text-[11px] tracking-[0.16em] uppercase"
        >
          Reject
        </Button>
      </div>
      {decision === 'rejected' ? (
        <p className="mt-2 font-mono text-[11px] text-sic-danger" role="status">
          An account can&apos;t be created unless you accept.
        </p>
      ) : null}
    </div>
  );
}

function AuthLegalLinks() {
  return (
    <p className="mt-4 text-center text-xs text-sic-muted">
      <a
        href={`${LEARN_ORIGIN}/terms`}
        className="underline-offset-4 hover:text-sic-primary hover:underline"
      >
        Terms of Service
      </a>
      <span className="mx-2 text-sic-border" aria-hidden>
        ·
      </span>
      <a
        href={`${LEARN_ORIGIN}/privacy`}
        className="underline-offset-4 hover:text-sic-primary hover:underline"
      >
        Privacy Policy
      </a>
    </p>
  );
}
