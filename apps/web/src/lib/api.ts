import {
  getAccessToken,
  refreshSession,
  expireSession,
  SessionExpiredError,
} from '@/lib/auth';
import { extractCooldownFromPayload, notifySessionCooldown } from '@/lib/session-cooldown';

function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  // unset → direct Nest; explicit "" → same-origin Next rewrite (/api/v1/*)
  if (raw === undefined) return 'http://localhost:4000';
  return raw.trim().replace(/\/$/, '');
}

function apiHeaders(extra?: HeadersInit, opts?: { json?: boolean }): HeadersInit {
  const headers: Record<string, string> = {
    'ngrok-skip-browser-warning': '1',
  };
  if (opts?.json !== false) {
    headers['Content-Type'] = 'application/json';
  }
  return {
    ...headers,
    ...extra,
  };
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isTransientNetworkError(err: unknown) {
  if (!(err instanceof Error)) return false;
  const message = err.message.toLowerCase();
  return (
    message.includes('socket hang up') ||
    message.includes('econnreset') ||
    message.includes('fetch failed') ||
    message.includes('networkerror') ||
    message.includes('failed to fetch')
  );
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (err) {
      if (attempt >= retries || !isTransientNetworkError(err)) {
        throw err;
      }
      await sleep(200 * (attempt + 1));
    }
  }
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = `${apiBaseUrl()}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }

  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const headers = apiHeaders(
    {
      ...(init?.headers ?? {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    { json: !isFormData },
  );

  let response = await fetchWithRetry(url, { ...init, headers });

  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (!refreshed) {
      expireSession();
      throw new SessionExpiredError();
    }
    response = await fetchWithRetry(url, {
      ...init,
      headers: apiHeaders(
        {
          ...(init?.headers ?? {}),
          Authorization: `Bearer ${refreshed.accessToken}`,
        },
        { json: !isFormData },
      ),
    });
    if (response.status === 401) {
      expireSession();
      throw new SessionExpiredError();
    }
  }

  if (response.status === 429) {
    try {
      const clone = response.clone();
      const payload = await clone.json();
      const until = extractCooldownFromPayload(payload);
      if (until) notifySessionCooldown(until);
    } catch {
      /* ignore non-JSON */
    }
  }

  return response;
}
