const ACCESS_KEY = 'sic.admin.access';
const REFRESH_KEY = 'sic.admin.refresh';

export type AdminSessionUser = {
  id: string;
  email: string;
  role: string;
  adminTier?: string | null;
  username?: string | null;
};

function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return '';
  return raw.trim().replace(/\/$/, '');
}

export function getAccessToken() {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken: string, refreshToken: string) {
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  window.localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export async function requestAdminOtp(email: string) {
  const res = await fetch(`${apiBaseUrl()}/api/v1/auth/admin/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error?.message || 'Could not send code');
  }
  return json;
}

export async function verifyAdminOtp(email: string, code: string) {
  const res = await fetch(`${apiBaseUrl()}/api/v1/auth/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error?.message || 'Invalid code');
  }
  const data = json.data ?? json;
  setTokens(data.accessToken, data.refreshToken);
  return data as {
    accessToken: string;
    refreshToken: string;
    user: AdminSessionUser;
  };
}

export async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  const res = await fetch(`${apiBaseUrl()}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    clearTokens();
    return null;
  }
  const json = await res.json();
  const data = json.data ?? json;
  setTokens(data.accessToken, data.refreshToken);
  return data as { accessToken: string; refreshToken: string; user?: AdminSessionUser };
}

export async function fetchAdminMe(): Promise<AdminSessionUser | null> {
  let access = getAccessToken();
  if (!access) {
    const refreshed = await refreshSession();
    access = refreshed?.accessToken ?? null;
  }
  if (!access) return null;

  const res = await fetch(`${apiBaseUrl()}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (res.status === 401) {
    const refreshed = await refreshSession();
    if (!refreshed) return null;
    const retry = await fetch(`${apiBaseUrl()}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${refreshed.accessToken}` },
    });
    if (!retry.ok) return null;
    const json = await retry.json();
    const user = json.data ?? json;
    if (user.role !== 'ADMIN') {
      clearTokens();
      return null;
    }
    return user;
  }
  if (!res.ok) return null;
  const json = await res.json();
  const user = json.data ?? json;
  if (user.role !== 'ADMIN') {
    clearTokens();
    return null;
  }
  return user;
}

export async function logoutAdmin() {
  const refreshToken = getRefreshToken();
  if (refreshToken) {
    await fetch(`${apiBaseUrl()}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  clearTokens();
}
