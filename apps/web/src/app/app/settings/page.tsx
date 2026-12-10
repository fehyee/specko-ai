'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { FeatureFeedbackForm } from '@/components/feedback/FeatureFeedbackForm';
import { AppShell } from '@/components/layout/AppShell';
import { InstallAppSettings } from '@/components/pwa/InstallAppSettings';
import { TelegramBotSettings } from '@/components/settings/TelegramBotSettings';
import { TwoFactorSettings } from '@/components/settings/TwoFactorSettings';
import { PageLoader } from '@/components/ui/PageLoader';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { useToast } from '@/components/ui/toast';
import {
  changeAccountPassword,
  setAccountPassword,
  setProductTourCompleted,
  updateUsername,
} from '@/lib/auth';
import { dispatchTourReplay } from '@/lib/product-tour';
import { useVoicePrefs } from '@/lib/voice-prefs';

export default function SettingsPage() {
  const { user, loading, refreshUser } = useAuth();
  const { push: toast } = useToast();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [busyPassword, setBusyPassword] = useState(false);
  const [busyUsername, setBusyUsername] = useState(false);
  const [busyTour, setBusyTour] = useState(false);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    setUsername(user?.username?.trim() || '');
  }, [user?.username]);

  useEffect(() => {
    function scrollToReport() {
      if (window.location.hash !== '#report-problem') return;
      document.getElementById('report-problem')?.scrollIntoView({ block: 'start' });
    }
    scrollToReport();
    window.addEventListener('hashchange', scrollToReport);
    return () => window.removeEventListener('hashchange', scrollToReport);
  }, []);

  const hasPassword = Boolean(user?.hasPassword);

  async function onUsernameSubmit(event: FormEvent) {
    event.preventDefault();
    const next = username.trim();
    if (!/^[a-zA-Z][a-zA-Z0-9_]{2,31}$/.test(next)) {
      toast({
        tone: 'warning',
        eyebrow: 'Profile',
        title: 'Invalid tag',
        description: '3–32 characters, start with a letter, letters/numbers/_ only.',
      });
      return;
    }

    setBusyUsername(true);
    try {
      const result = await updateUsername(next);
      toast({
        tone: 'success',
        eyebrow: 'Profile',
        title: user?.username ? 'Tag updated' : 'Tag set',
        description: result.message || `Callouts will show @${result.username}.`,
      });
      await refreshUser();
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Profile',
        title: 'Could not update tag',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setBusyUsername(false);
    }
  }

  async function onPasswordSubmit(event: FormEvent) {
    event.preventDefault();

    if (password.length < 8) {
      toast({
        tone: 'warning',
        eyebrow: 'Security',
        title: 'Password too short',
        description: 'Use at least 8 characters.',
      });
      return;
    }
    if (password !== confirm) {
      toast({
        tone: 'warning',
        eyebrow: 'Security',
        title: 'Passwords do not match',
        description: 'Confirm the new password exactly.',
      });
      return;
    }

    setBusyPassword(true);
    try {
      if (hasPassword) {
        const result = await changeAccountPassword(currentPassword, password);
        toast({
          tone: 'success',
          eyebrow: 'Security',
          title: 'Password updated',
          description: result.message,
        });
      } else {
        const result = await setAccountPassword(password);
        toast({
          tone: 'success',
          eyebrow: 'Security',
          title: 'Password set',
          description: result.message,
        });
      }
      setPassword('');
      setConfirm('');
      setCurrentPassword('');
      await refreshUser();
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Security',
        title: 'Could not update password',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setBusyPassword(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6">
        <section data-tour="settings-tag" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Settings</p>
          <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Account</h2>
          {loading ? (
            <div className="mt-6">
              <PageLoader fullScreen={false} label="Loading account" size={28} />
            </div>
          ) : user ? (
            <div className="mt-4 space-y-1 font-mono text-[12px] text-sic-muted">
              <p>
                Email · <span className="text-sic-foreground">{user.email}</span>
              </p>
              <p>
                Public tag ·{' '}
                <span className="text-sic-foreground">
                  {user.username?.trim() ? `@${user.username.trim()}` : 'Not set'}
                </span>
              </p>
              <p>
                Sign-in ·{' '}
                <span className="text-sic-foreground">
                  {[user.hasGoogle ? 'Google' : null, user.hasPassword ? 'Email/password' : null]
                    .filter(Boolean)
                    .join(' + ') || 'Unknown'}
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-sic-muted">Not signed in.</p>
          )}

          {user ? (
            <form onSubmit={onUsernameSubmit} className="mt-5 space-y-3 border-t border-sic-border pt-5">
              <h3 className="font-display text-base tracking-wide text-sic-foreground">
                {user.username?.trim() ? 'Update public tag' : 'Set public tag'}
              </h3>
              <p className="text-sm text-sic-muted">
                Your Specko tag (@handle) is what appears on Conviction callouts — never your full name
                or email.
              </p>
              <label className="block">
                <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                  Public tag
                </span>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={32}
                  pattern="[A-Za-z][A-Za-z0-9_]{2,31}"
                  placeholder="e.g. 0xuri"
                  className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground outline-none focus:border-sic-primary/50"
                />
              </label>
              <button
                type="submit"
                disabled={busyUsername || !user}
                className={cn(
                  'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
                  'disabled:opacity-50',
                )}
              >
                <span className="relative z-[1]">
                  {busyUsername ? 'Saving…' : user.username?.trim() ? 'Save tag' : 'Set tag'}
                </span>
              </button>
            </form>
          ) : null}
        </section>

        <section className="border border-sic-border bg-sic-surface/40 px-5 py-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Security</p>
          <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">
            {hasPassword ? 'Change password' : 'Set password'}
          </h2>
          <p className="mt-2 text-sm text-sic-muted">
            {hasPassword
              ? 'Update the password used for email sign-in.'
              : 'You signed up with Google. Set a password to also sign in with email.'}
          </p>

          <form onSubmit={onPasswordSubmit} className="mt-5 space-y-3">
            {hasPassword ? (
              <PasswordInput
                label="Current password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="h-10 bg-sic-background"
              />
            ) : null}

            <PasswordInput
              label={hasPassword ? 'New password' : 'Password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="h-10 bg-sic-background"
            />

            <PasswordInput
              label="Confirm password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              className="h-10 bg-sic-background"
            />

            <button
              type="submit"
              disabled={busyPassword || !user}
              className={cn(
                'sic-btn-noise mt-2 inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
                'disabled:opacity-50',
              )}
            >
              <span className="relative z-[1]">
                {busyPassword ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}
              </span>
            </button>
          </form>
        </section>

        <TwoFactorSettings enabled={Boolean(user?.totpEnabled)} onChanged={refreshUser} />

        <InstallAppSettings />

        <TelegramBotSettings />

        <VoiceSettingsSection />

        <section data-tour="settings-tour-replay" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Tour</p>
          <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Page tours</h2>
          <p className="mt-2 text-sm text-sic-muted">
            Each main page shows a short tour the first time you open it. Replay this Settings tour, or
            reset Home and open it again.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyTour || !user}
              onClick={async () => {
                if (!user) return;
                setBusyTour(true);
                try {
                  await setProductTourCompleted(false, 'settings');
                  await refreshUser();
                  dispatchTourReplay('settings');
                } catch (err) {
                  toast({
                    tone: 'danger',
                    eyebrow: 'Tour',
                    title: 'Could not start tour',
                    description: err instanceof Error ? err.message : 'Try again in a moment.',
                  });
                } finally {
                  setBusyTour(false);
                }
              }}
              className={cn(
                'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
                'disabled:opacity-50',
              )}
            >
              <span className="relative z-[1]">{busyTour ? 'Starting…' : 'Replay Settings tour'}</span>
            </button>
            <button
              type="button"
              disabled={busyTour || !user}
              onClick={async () => {
                if (!user) return;
                setBusyTour(true);
                try {
                  await setProductTourCompleted(false, 'home');
                  await refreshUser();
                  router.push('/app');
                  window.setTimeout(() => dispatchTourReplay('home'), 500);
                } catch (err) {
                  toast({
                    tone: 'danger',
                    eyebrow: 'Tour',
                    title: 'Could not start tour',
                    description: err instanceof Error ? err.message : 'Try again in a moment.',
                  });
                } finally {
                  setBusyTour(false);
                }
              }}
              className={cn(
                'inline-flex h-10 items-center border border-sic-border px-4 text-sm text-sic-muted hover:text-sic-foreground',
                'disabled:opacity-50',
              )}
            >
              Replay Home tour
            </button>
          </div>
        </section>

        <section id="report-problem" className="scroll-mt-6 border border-sic-border bg-sic-surface/40 px-5 py-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Feedback</p>
          <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">
            Report a problem
          </h2>
          <p className="mt-2 text-sm text-sic-muted">
            Flag a bad AI answer, request a feature, or escalate an issue. Admins see every submission.
          </p>
          <div className="mt-5">
            <FeatureFeedbackForm />
          </div>
        </section>

        <section className="border border-sic-border bg-sic-surface/40 px-5 py-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Preferences</p>
          <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Theme</h2>
          <p className="mt-2 text-sm text-sic-muted">
            Theme is locked to dark for the investigation console.
          </p>
        </section>
      </div>
    </AppShell>
  );
}

function VoiceSettingsSection() {
  const [prefs, setPrefs] = useVoicePrefs();

  return (
    <section className="border border-sic-border bg-sic-surface/40 px-5 py-6">
      <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Voice</p>
      <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Ask & Investigate</h2>
      <p className="mt-2 text-sm text-sic-muted">
        Microphone dictation and spoken replies work on desktop and mobile browsers over HTTPS.
      </p>

      <div className="mt-5 space-y-4">
        <label className="flex cursor-pointer items-start justify-between gap-4 border border-sic-border bg-sic-background/50 px-4 py-3">
          <span>
            <span className="block text-sm text-sic-foreground">Auto-send after dictation</span>
            <span className="mt-1 block text-xs text-sic-muted">
              When off, the transcript fills the composer so you can edit before sending.
            </span>
          </span>
          <input
            type="checkbox"
            checked={prefs.autoSend}
            onChange={(e) => setPrefs({ autoSend: e.target.checked })}
            className="mt-1 h-4 w-4 accent-[var(--sic-primary,#bdff00)]"
          />
        </label>

        <label className="flex cursor-pointer items-start justify-between gap-4 border border-sic-border bg-sic-background/50 px-4 py-3">
          <span>
            <span className="block text-sm text-sic-foreground">Auto-speak replies</span>
            <span className="mt-1 block text-xs text-sic-muted">
              When on, Specko reads the full reply aloud. You can still use the speaker icon per message.
            </span>
          </span>
          <input
            type="checkbox"
            checked={prefs.autoSpeak}
            onChange={(e) => setPrefs({ autoSpeak: e.target.checked })}
            className="mt-1 h-4 w-4 accent-[var(--sic-primary,#bdff00)]"
          />
        </label>
      </div>
    </section>
  );
}
