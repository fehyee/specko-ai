const STORAGE_KEY = 'sic_cooldown_until';

export const SESSION_COOLDOWN_EVENT = 'sic:session-cooldown';

export type SessionCooldownDetail = {
  cooldownUntil: string;
};

export function readCooldownUntil(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)?.trim();
    if (!raw) return null;
    const ts = Date.parse(raw);
    if (!Number.isFinite(ts) || ts <= Date.now()) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return new Date(ts).toISOString();
  } catch {
    return null;
  }
}

export function clearCooldownUntil() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* private mode */
  }
}

/** Persist and broadcast a server-enforced cooldown. */
export function notifySessionCooldown(cooldownUntil: string) {
  const ts = Date.parse(cooldownUntil);
  if (!Number.isFinite(ts) || ts <= Date.now()) {
    clearCooldownUntil();
    return;
  }
  const iso = new Date(ts).toISOString();
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(STORAGE_KEY, iso);
    } catch {
      /* private mode */
    }
    window.dispatchEvent(
      new CustomEvent<SessionCooldownDetail>(SESSION_COOLDOWN_EVENT, {
        detail: { cooldownUntil: iso },
      }),
    );
  }
}

/** Parse Nest 429 SESSION_COOLDOWN bodies (message may be object or string). */
export function extractCooldownFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const message = obj.message;
  const nested =
    message && typeof message === 'object' ? (message as Record<string, unknown>) : null;

  const code = (nested?.code ?? obj.code) as string | undefined;
  if (code !== 'SESSION_COOLDOWN') return null;

  const until = (nested?.cooldownUntil ?? obj.cooldownUntil) as string | undefined;
  if (typeof until === 'string' && until.trim()) return until.trim();
  return null;
}

export function formatCountdown(msRemaining: number) {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
