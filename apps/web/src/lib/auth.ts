function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return 'http://localhost:4000';
  return raw.replace(/\/$/, '');
}

function apiHeaders(extra?: HeadersInit): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': '1',
    ...extra,
  };
}

const ACCESS_KEY = 'sic_access_token';
const REFRESH_KEY = 'sic_refresh_token';
const INVITE_KEY = 'sic_invite';

export type AuthSessionUser = {
  id: string;
  email: string;
  username?: string | null;
  avatar?: string | null;
  role: string;
  hasPassword?: boolean;
  hasGoogle?: boolean;
  totpEnabled?: boolean;
  productTourCompletedAt?: string | null;
  /** Per-page tour completions: page id → ISO timestamp */
  productTourPages?: Record<string, string> | null;
  /** ISO timestamp while burst cooldown is active */
  cooldownUntil?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; email: string; role: string };
};

function readStorage(key: string) {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

export function getAccessToken() {
  return readStorage(ACCESS_KEY);
}

export function getRefreshToken() {
  return readStorage(REFRESH_KEY);
}

export function getInviteCode() {
  return readStorage(INVITE_KEY);
}

export function setInviteCode(code: string | null) {
  writeStorage(INVITE_KEY, code);
}

export async function fetchAccessStatus(code?: string | null): Promise<{
  inviteRequired: boolean;
  inviteValid: boolean;
}> {
  const qs = code?.trim() ? `?code=${encodeURIComponent(code.trim())}` : '';
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/access${qs}`, {
    headers: { 'ngrok-skip-browser-warning': '1' },
  });
  if (!response.ok) {
    return { inviteRequired: true, inviteValid: false };
  }
  const json = (await response.json()) as {
    success?: boolean;
    data?: { inviteRequired?: boolean; inviteValid?: boolean };
  };
  return {
    inviteRequired: Boolean(json.data?.inviteRequired),
    inviteValid: json.data?.inviteValid !== false,
  };
}

export async function joinWaitlist(email: string, source = 'landing'): Promise<string> {
  const response = await fetch(`${apiBaseUrl()}/api/v1/waitlist`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ email: email.trim(), source }),
  });
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { message?: string }; message?: string | string[] }
    | null;
  if (!response.ok || !json?.success) {
    const raw = json?.message;
    const message = Array.isArray(raw) ? raw.join(' ') : raw || 'Could not join the waitlist.';
    throw new Error(message);
  }
  return json.data?.message || "You're on the list.";
}

export const SESSION_EXPIRED_EVENT = 'sic:session-expired';

let sessionExpiredNotified = false;

export class SessionExpiredError extends Error {
  constructor() {
    super('Session expired');
    this.name = 'SessionExpiredError';
  }
}

export function setTokens(accessToken: string, refreshToken: string) {
  sessionExpiredNotified = false;
  writeStorage(ACCESS_KEY, accessToken);
  writeStorage(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  writeStorage(ACCESS_KEY, null);
  writeStorage(REFRESH_KEY, null);
}

/** Dead JWT session: drop tokens and tell AuthProvider to sign the user out. */
export function expireSession() {
  clearTokens();
  if (typeof window === 'undefined' || sessionExpiredNotified) return;
  sessionExpiredNotified = true;
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

function isSessionIdlePayload(payload: unknown) {
  if (!payload || typeof payload !== 'object') return false;
  const obj = payload as Record<string, unknown>;
  if (obj.code === 'SESSION_IDLE') return true;
  const message = obj.message;
  if (message && typeof message === 'object' && (message as { code?: string }).code === 'SESSION_IDLE') {
    return true;
  }
  return false;
}

async function parseError(response: Response) {
  try {
    const json = (await response.json()) as {
      message?: string | string[] | { message?: string; code?: string };
      code?: string;
      error?: { message?: string };
    };
    if (isSessionIdlePayload(json)) {
      return 'SESSION_IDLE';
    }
    if (Array.isArray(json.message)) return json.message.join(', ');
    if (typeof json.message === 'string') return json.message;
    if (json.message && typeof json.message === 'object' && typeof json.message.message === 'string') {
      return json.message.message;
    }
    if (json.error?.message) return json.error.message;
  } catch {
    /* ignore */
  }
  return `Request failed (${response.status})`;
}

async function postAuthRaw(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/${path}`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json() as Promise<{ success: boolean; data: unknown }>;
}

async function postAuth(path: string, body: Record<string, unknown>) {
  const json = await postAuthRaw(path, body);
  return json.data as AuthTokens;
}

export type RegisterPending = {
  needsVerification: true;
  email: string;
  message: string;
};

export async function registerWithEmail(input: {
  email: string;
  password: string;
  username?: string;
}): Promise<RegisterPending> {
  const json = await postAuthRaw('register', {
    ...input,
    inviteCode: getInviteCode() || undefined,
  });
  return json.data as RegisterPending;
}

export async function verifyEmailOtp(input: { email: string; code: string }) {
  const json = await postAuthRaw('verify-email', input);
  return json.data as { verified: boolean; email: string; message: string };
}

export async function resendEmailOtp(email: string) {
  const json = await postAuthRaw('resend-otp', { email });
  return json.data as { sent: boolean; message: string };
}

export async function loginWithEmail(input: { email: string; password: string }) {
  const data = await postAuth('login', input);
  setTokens(data.accessToken, data.refreshToken);
  return data;
}

export async function loginWithGoogle(idToken: string) {
  const data = await postAuth('google', {
    idToken,
    inviteCode: getInviteCode() || undefined,
  });
  setTokens(data.accessToken, data.refreshToken);
  return data;
}

export async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  try {
    const data = await postAuth('refresh', { refreshToken });
    setTokens(data.accessToken, data.refreshToken);
    return data;
  } catch (error) {
    clearTokens();
    if (error instanceof Error && error.message === 'SESSION_IDLE') {
      expireSession();
      if (typeof window !== 'undefined') {
        const next = window.location.pathname.startsWith('/app')
          ? window.location.pathname
          : '/app';
        window.location.assign(`/login?reason=idle&next=${encodeURIComponent(next)}`);
      }
    }
    return null;
  }
}

export async function logoutSession() {
  const refreshToken = getRefreshToken();
  clearTokens();
  if (!refreshToken) return;
  try {
    await fetch(`${apiBaseUrl()}/api/v1/auth/logout`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    /* best effort */
  }
}

export async function fetchCurrentUser(): Promise<AuthSessionUser | null> {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) return null;

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/me`, {
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
  });

  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (!refreshed) {
      expireSession();
      return null;
    }
    const retry = await fetch(`${apiBaseUrl()}/api/v1/auth/me`, {
      headers: apiHeaders({ Authorization: `Bearer ${refreshed.accessToken}` }),
    });
    if (!retry.ok) {
      expireSession();
      return null;
    }
    const retryJson = (await retry.json()) as { data: AuthSessionUser };
    if (retryJson.data?.cooldownUntil) {
      const { notifySessionCooldown } = await import('@/lib/session-cooldown');
      notifySessionCooldown(retryJson.data.cooldownUntil);
    }
    return retryJson.data;
  }

  if (!response.ok) {
    return null;
  }

  const json = (await response.json()) as { data: AuthSessionUser };
  if (json.data?.cooldownUntil) {
    const { notifySessionCooldown } = await import('@/lib/session-cooldown');
    notifySessionCooldown(json.data.cooldownUntil);
  }
  return json.data;
}

export async function requestPasswordReset(email: string) {
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/forgot-password`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ email }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: { sent: boolean; message: string };
  };
  return json.data;
}

export async function resetPasswordWithToken(token: string, password: string) {
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/reset-password`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ token, password }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: { reset: boolean; message: string };
  };
  return json.data;
}

export async function setAccountPassword(password: string) {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) throw new Error('Not signed in');

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/set-password`, {
    method: 'POST',
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: JSON.stringify({ password }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: { set: boolean; message: string };
  };
  return json.data;
}

export async function changeAccountPassword(currentPassword: string, newPassword: string) {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) throw new Error('Not signed in');

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/change-password`, {
    method: 'POST',
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: { changed: boolean; message: string };
  };
  return json.data;
}

export async function updateUsername(username: string) {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) throw new Error('Not signed in');

  const response = await fetch(`${apiBaseUrl()}/api/v1/users/me/username`, {
    method: 'PATCH',
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: JSON.stringify({ username }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: AuthSessionUser & { message?: string };
  };
  return json.data;
}

async function authPost<T>(path: string, body?: unknown): Promise<T> {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) throw new Error('Not signed in');

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/${path}`, {
    method: 'POST',
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: body == null ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as { data: T };
  return json.data;
}

export function setupTotp() {
  return authPost<{ otpauthUrl: string; secret: string; qrDataUrl: string }>('2fa/setup');
}

export function enableTotp(code: string) {
  return authPost<{ totpEnabled: boolean; message: string }>('2fa/enable', { code });
}

export function disableTotp(code: string) {
  return authPost<{ totpEnabled: boolean; message: string }>('2fa/disable', { code });
}

export async function setProductTourCompleted(completed: boolean, page = 'home') {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }
  if (!accessToken) throw new Error('Not signed in');

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/me/tour`, {
    method: 'PATCH',
    headers: apiHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: JSON.stringify({ completed, page }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const json = (await response.json()) as {
    success: boolean;
    data: {
      productTourCompletedAt: string | null;
      productTourPages?: Record<string, string>;
    };
  };
  return json.data;
}

export function googleClientId() {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';
}
