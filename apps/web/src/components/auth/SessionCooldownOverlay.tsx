'use client';

import { useCallback, useEffect, useState } from 'react';

import { useUpgradePro } from '@/components/billing/LaunchProModal';
import { useAuth } from '@/components/auth/AuthProvider';
import {
  SESSION_COOLDOWN_EVENT,
  clearCooldownUntil,
  formatCountdown,
  readCooldownUntil,
  type SessionCooldownDetail,
} from '@/lib/session-cooldown';

export function SessionCooldownOverlay() {
  const { user, logout } = useAuth();
  const { openUpgrade } = useUpgradePro();
  const [until, setUntil] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const applyUntil = useCallback((iso: string | null | undefined) => {
    if (!iso) {
      setUntil(null);
      return;
    }
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts) || ts <= Date.now()) {
      clearCooldownUntil();
      setUntil(null);
      return;
    }
    setUntil(new Date(ts).toISOString());
  }, []);

  useEffect(() => {
    applyUntil(readCooldownUntil() ?? user?.cooldownUntil ?? null);
  }, [user?.cooldownUntil, applyUntil]);

  useEffect(() => {
    const onCooldown = (event: Event) => {
      const detail = (event as CustomEvent<SessionCooldownDetail>).detail;
      applyUntil(detail?.cooldownUntil);
    };
    window.addEventListener(SESSION_COOLDOWN_EVENT, onCooldown);
    return () => window.removeEventListener(SESSION_COOLDOWN_EVENT, onCooldown);
  }, [applyUntil]);

  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);

  useEffect(() => {
    if (!until) return;
    const ts = Date.parse(until);
    if (!Number.isFinite(ts) || ts <= now) {
      clearCooldownUntil();
      setUntil(null);
    }
  }, [until, now]);

  if (!until) return null;

  const remaining = Math.max(0, Date.parse(until) - now);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-sic-background/75 px-4 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sic-cooldown-title"
      aria-describedby="sic-cooldown-desc"
    >
      <div className="w-full max-w-md border border-sic-border bg-sic-surface/95 p-6 shadow-[0_0_48px_rgba(0,0,0,0.45)]">
        <p
          id="sic-cooldown-title"
          className="font-display text-lg tracking-wide text-sic-foreground"
        >
          Cooling down
        </p>
        <p id="sic-cooldown-desc" className="mt-2 text-sm leading-relaxed text-sic-muted">
          Too much activity in a short window. Specko will unlock automatically — a subscription grants
          priority access.
        </p>
        <p className="mt-5 font-mono text-3xl tracking-wider text-sic-primary tabular-nums">
          {formatCountdown(remaining)}
        </p>
        <p className="mt-1 font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Time remaining
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={openUpgrade}
            className="inline-flex h-10 flex-1 items-center justify-center bg-sic-primary text-sm font-medium text-sic-background hover:bg-sic-primary/90"
          >
            Upgrade
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex h-10 flex-1 items-center justify-center border border-sic-border text-sm text-sic-muted hover:border-sic-primary/40 hover:text-sic-foreground"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}
