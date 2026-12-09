'use client';

import { FormEvent, useState } from 'react';

import { cn } from '@sic-ai/ui';

import { useToast } from '@/components/ui/toast';
import { disableTotp, enableTotp, setupTotp } from '@/lib/auth';

export function TwoFactorSettings({
  enabled,
  onChanged,
}: {
  enabled: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const { push: toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [turningOff, setTurningOff] = useState(false);

  function onCodeChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, 6));
  }

  async function onStart() {
    setBusy(true);
    try {
      const result = await setupTotp();
      setSetup({ secret: result.secret, qrDataUrl: result.qrDataUrl });
      setCode('');
      setTurningOff(false);
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Security',
        title: 'Could not start authenticator setup',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function onEnable(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return;
    setBusy(true);
    try {
      const result = await enableTotp(code);
      setSetup(null);
      setCode('');
      toast({
        tone: 'success',
        eyebrow: 'Security',
        title: 'Authenticator on',
        description: result.message,
      });
      await onChanged();
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Security',
        title: 'Code did not match',
        description: err instanceof Error ? err.message : 'Try the code again.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function onDisable(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return;
    setBusy(true);
    try {
      const result = await disableTotp(code);
      setTurningOff(false);
      setCode('');
      toast({
        tone: 'success',
        eyebrow: 'Security',
        title: 'Authenticator off',
        description: result.message,
      });
      await onChanged();
    } catch (err) {
      toast({
        tone: 'danger',
        eyebrow: 'Security',
        title: 'Could not turn authenticator off',
        description: err instanceof Error ? err.message : 'Try the code again.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-tour="settings-2fa" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
      <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Security</p>
      <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Authenticator</h2>
      <p className="mt-2 text-sm text-sic-muted">
        Off by default. When it is on, a withdrawal asks for the 6-digit code from your authenticator
        app before funds leave the trading wallet.
      </p>
      <p className="mt-3 font-mono text-[12px] text-sic-muted">
        Status · <span className="text-sic-foreground">{enabled ? 'On' : 'Off'}</span>
      </p>

      {enabled ? (
        turningOff ? (
          <form onSubmit={onDisable} className="mt-5 space-y-3">
            <CodeField value={code} onChange={onCodeChange} />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className={cn(
                  'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
                  'disabled:opacity-50',
                )}
              >
                <span className="relative z-[1]">{busy ? 'Turning off…' : 'Turn off'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTurningOff(false);
                  setCode('');
                }}
                className="inline-flex h-10 items-center border border-sic-border px-4 text-sm text-sic-muted"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setTurningOff(true)}
            className="mt-5 inline-flex h-10 items-center border border-sic-border px-4 text-sm text-sic-foreground"
          >
            Turn off
          </button>
        )
      ) : setup ? (
        <form onSubmit={onEnable} className="mt-5 space-y-4">
          <img
            src={setup.qrDataUrl}
            alt="Authenticator setup code"
            width={180}
            height={180}
            className="border border-sic-border bg-white p-2"
          />
          <p className="text-sm text-sic-muted">
            Scan the code in an authenticator app, or enter this key manually.
          </p>
          <p className="break-all font-mono text-xs text-sic-foreground">{setup.secret}</p>
          <CodeField value={code} onChange={onCodeChange} />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className={cn(
                'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
                'disabled:opacity-50',
              )}
            >
              <span className="relative z-[1]">{busy ? 'Checking…' : 'Turn on'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSetup(null);
                setCode('');
              }}
              className="inline-flex h-10 items-center border border-sic-border px-4 text-sm text-sic-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onStart()}
          className={cn(
            'sic-btn-noise mt-5 inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
            'disabled:opacity-50',
          )}
        >
          <span className="relative z-[1]">{busy ? 'Preparing…' : 'Set up authenticator'}</span>
        </button>
      )}
    </section>
  );
}

function CodeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
        Authenticator code
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        placeholder="6-digit code"
        className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 font-mono text-sm tracking-[0.2em] text-sic-foreground outline-none focus:border-sic-primary/50"
      />
    </label>
  );
}
