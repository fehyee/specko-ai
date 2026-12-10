import { apiFetch } from '@/lib/api';
import { expireSession, getAccessToken, refreshSession, SessionExpiredError } from '@/lib/auth';
import type { ResolveCandidate } from '@/lib/search-resolve';
import { extractCooldownFromPayload, notifySessionCooldown } from '@/lib/session-cooldown';

const AI_CAPACITY_RE =
  /insufficient[_\s-]?quota|rate[_\s-]?limit|billing|credits?|units?|quota|too many requests|overloaded|capacity|429|402|503|openai/i;

export const AI_COOLDOWN_MESSAGE =
  'Specko is on a short cooldown — try again in a few seconds.';

export function isAiCooldownMessage(message: string | null | undefined): boolean {
  if (!message?.trim()) return false;
  return (
    message === AI_COOLDOWN_MESSAGE ||
    /temporarily busy|short cooldown|try again in a (moment|few seconds)/i.test(message)
  );
}

function friendlyAiError(raw: string | undefined | null) {
  if (!raw?.trim()) return AI_COOLDOWN_MESSAGE;
  if (/credit/i.test(raw)) return 'No data';
  if (AI_CAPACITY_RE.test(raw) || /^HTTP\s+\d{3}\b/i.test(raw.trim())) return AI_COOLDOWN_MESSAGE;
  return raw.trim();
}

export type AskMessage = {
  id: string;
  threadId: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  metadata: unknown;
  createdAt: string;
};

export type AskThreadListItem = {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  messages: Array<Pick<AskMessage, 'content' | 'role' | 'createdAt'>>;
  _count: { messages: number };
};

export type AskThreadDetail = {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  messages: AskMessage[];
  _count: { messages: number };
};

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null;
  if (!response.ok || !json?.success || json.data === undefined) {
    throw new Error(json?.message || fallback);
  }
  return json.data;
}

function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return 'http://localhost:4000';
  return raw.trim().replace(/\/$/, '');
}

export async function listAskThreads(): Promise<AskThreadListItem[]> {
  const response = await apiFetch('/ask/threads');
  return parseData<AskThreadListItem[]>(response, 'Failed to list chats');
}

export async function createAskThread(title?: string): Promise<AskThreadDetail> {
  const response = await apiFetch('/ask/threads', {
    method: 'POST',
    body: JSON.stringify(title ? { title } : {}),
  });
  return parseData<AskThreadDetail>(response, 'Failed to create chat');
}

export async function getAskThread(id: string): Promise<AskThreadDetail> {
  const response = await apiFetch(`/ask/threads/${encodeURIComponent(id)}`);
  return parseData<AskThreadDetail>(response, 'Failed to load chat');
}

export async function deleteAskThread(id: string): Promise<void> {
  const response = await apiFetch(`/ask/threads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseData<{ deleted: boolean }>(response, 'Failed to delete chat');
}

export type AskStreamHandlers = {
  onUserMessage?: (message: AskMessage) => void;
  onThread?: (thread: { id: string; title: string }) => void;
  onStatus?: (message: string) => void;
  onTool?: (info: { phase: 'start' | 'end'; name: string; args?: string }) => void;
  onToken?: (text: string) => void;
  onClear?: () => void;
  onClarify?: (payload: {
    query: string;
    address: string;
    requiresUserSelection: boolean;
    candidates: ResolveCandidate[];
    reasons?: string[];
  }) => void;
  onAssistantMessage?: (message: AskMessage) => void;
  onContext?: (context: {
    activeToken?: {
      address: string;
      chain: string;
      symbol?: string | null;
      name?: string | null;
    } | null;
    activeWallet?: { address: string; chain: string } | null;
    activeTx?: { hash: string; chain: string } | null;
  }) => void;
  onError?: (message: string) => void;
  onDone?: (ok: boolean) => void;
};

export async function streamAskMessage(
  threadId: string,
  content: string,
  handlers: AskStreamHandlers,
  opts?: { agentMode?: 'fast' | 'expert' },
): Promise<void> {
  let accessToken = getAccessToken();
  if (!accessToken) {
    const refreshed = await refreshSession();
    accessToken = refreshed?.accessToken ?? null;
  }

  const url = `${apiBaseUrl()}/api/v1/ask/threads/${encodeURIComponent(threadId)}/messages`;
  const body = JSON.stringify({
    content,
    ...(opts?.agentMode ? { agentMode: opts.agentMode } : {}),
  });
  let response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'ngrok-skip-browser-warning': '1',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body,
  });

  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (!refreshed) {
      expireSession();
      throw new SessionExpiredError();
    }
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': '1',
        Authorization: `Bearer ${refreshed.accessToken}`,
      },
      body,
    });
    if (response.status === 401) {
      expireSession();
      throw new SessionExpiredError();
    }
  }

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '');
    if (response.status === 429) {
      try {
        const payload = JSON.parse(text) as unknown;
        const until = extractCooldownFromPayload(payload);
        if (until) {
          notifySessionCooldown(until);
          throw new Error('Specko is cooling down after heavy use. Priority access comes with Pro.');
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('cooling down')) throw error;
      }
    }
    throw new Error(text || `Failed to send message (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let event = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      let data: unknown = null;
      try {
        data = JSON.parse(dataLines.join('\n'));
      } catch {
        continue;
      }

      switch (event) {
        case 'user_message':
          handlers.onUserMessage?.(data as AskMessage);
          break;
        case 'thread':
          handlers.onThread?.(data as { id: string; title: string });
          break;
        case 'status':
          handlers.onStatus?.((data as { message: string }).message);
          break;
        case 'tool':
          handlers.onTool?.(data as { phase: 'start' | 'end'; name: string; args?: string });
          break;
        case 'token':
          handlers.onToken?.((data as { text: string }).text);
          break;
        case 'clear':
          handlers.onClear?.();
          break;
        case 'clarify':
          handlers.onClarify?.(
            data as {
              query: string;
              address: string;
              requiresUserSelection: boolean;
              candidates: ResolveCandidate[];
              reasons?: string[];
            },
          );
          break;
        case 'assistant_message':
          handlers.onAssistantMessage?.(data as AskMessage);
          break;
        case 'context':
          handlers.onContext?.(
            data as {
              activeToken?: {
                address: string;
                chain: string;
                symbol?: string | null;
                name?: string | null;
              } | null;
              activeWallet?: { address: string; chain: string } | null;
              activeTx?: { hash: string; chain: string } | null;
            },
          );
          break;
        case 'error':
          handlers.onError?.(friendlyAiError((data as { message: string }).message));
          break;
        case 'done':
          handlers.onDone?.((data as { ok: boolean }).ok);
          break;
        default:
          break;
      }
    }
  }
}
