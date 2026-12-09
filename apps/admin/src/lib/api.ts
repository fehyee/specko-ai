import { clearTokens, getAccessToken, refreshSession } from '@/lib/auth';

function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return '';
  return raw.trim().replace(/\/$/, '');
}

export async function adminFetch<T = unknown>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${apiBaseUrl()}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(init?.headers ?? {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };

  let response = await fetch(url, { ...init, headers });

  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (!refreshed) {
      clearTokens();
      throw new Error('Session expired');
    }
    response = await fetch(url, {
      ...init,
      headers: {
        ...headers,
        Authorization: `Bearer ${refreshed.accessToken}`,
      },
    });
  }

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json?.message || json?.error?.message || `Request failed (${response.status})`);
  }
  return (json.data ?? json) as T;
}
