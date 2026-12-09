import { apiFetch } from '@/lib/api';

export type SharedReplyView = {
  id: string;
  content: string;
  locked: boolean;
};

type ShareSource = 'ask' | 'investigate';

function apiOrigin() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  return (configured || 'http://localhost:4000').replace(/\/$/, '');
}

export function sharedReplyPath(id: string) {
  return `/s/${id}`;
}

export async function createSharedReply(messageId: string, source: ShareSource): Promise<{ id: string }> {
  const response = await apiFetch('/shares', {
    method: 'POST',
    body: JSON.stringify({ messageId, source }),
  });
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { id: string }; message?: string }
    | null;
  if (!response.ok || !json?.data?.id) {
    throw new Error(json?.message || 'Could not share this reply.');
  }
  return json.data;
}

/** Anonymous preview. Logged-in reads go through apiFetch so the bearer token is attached. */
export async function fetchSharedReply(id: string, opts?: { auth?: boolean }): Promise<SharedReplyView> {
  const response = opts?.auth
    ? await apiFetch(`/shares/${id}`)
    : await fetch(`${apiOrigin()}/api/v1/shares/${id}`, {
        headers: { 'ngrok-skip-browser-warning': '1' },
        cache: 'no-store',
      });
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: SharedReplyView; message?: string }
    | null;
  if (!response.ok || !json?.data) {
    throw new Error(json?.message || 'Shared reply not found');
  }
  return json.data;
}
