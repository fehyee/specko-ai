import { apiFetch } from '@/lib/api';
import type { ConvictionSizeMode } from '@/lib/convictions';

export type TelegramBotSettings = {
  autoPost: boolean;
  notifyOnFill: boolean;
  postToDm: boolean;
  skipStables: boolean;
  minUsd: number;
  mintAllowlist: string[];
  mintBlocklist: string[];
  sizeMode: ConvictionSizeMode;
  liveStatus: boolean;
  showPnl: boolean;
  noteTemplate: string | null;
  captionTemplate: string;
  includePrice: boolean;
  includeMcap: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
};

export type TelegramDestination = {
  id: string;
  chatId: string;
  kind: 'DM' | 'GROUP' | 'CHANNEL';
  title: string | null;
  enabled: boolean;
};

export type TelegramMe = {
  configured: boolean;
  botUsername: string | null;
  botLink: string | null;
  miniAppUrl: string | null;
  linked: boolean;
  telegramUsername: string | null;
  settings: TelegramBotSettings | null;
  destinations: TelegramDestination[];
};

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string | string[]; error?: string }
    | null;
  if (!response.ok || !json?.success || json.data === undefined) {
    const raw = json?.message;
    const fromMessage = Array.isArray(raw)
      ? raw.map(String).filter(Boolean).join(' ')
      : typeof raw === 'string'
        ? raw
        : '';
    const message =
      fromMessage.trim() ||
      (typeof json?.error === 'string' ? json.error.trim() : '') ||
      fallback;
    throw new Error(message);
  }
  return json.data;
}

export async function fetchTelegramMe(): Promise<TelegramMe> {
  const response = await apiFetch('/telegram/me');
  return parseData<TelegramMe>(response, 'Failed to load Telegram bot');
}

export async function createTelegramLink(): Promise<{ url: string; expiresAt: string }> {
  const response = await apiFetch('/telegram/link', { method: 'POST' });
  return parseData(response, 'Could not create Telegram link');
}

export async function unlinkTelegram(): Promise<void> {
  const response = await apiFetch('/telegram/link', { method: 'DELETE' });
  await parseData(response, 'Could not disconnect Telegram');
}

export async function patchTelegramSettings(
  body: Partial<TelegramBotSettings>,
): Promise<TelegramBotSettings> {
  const response = await apiFetch('/telegram/settings', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return parseData(response, 'Could not save Telegram settings');
}

export async function claimTelegramDestination(chat: string): Promise<TelegramDestination> {
  const response = await apiFetch('/telegram/destinations', {
    method: 'POST',
    body: JSON.stringify({ chat }),
  });
  return parseData(response, 'Could not attach that channel');
}

export async function patchTelegramDestination(
  id: string,
  enabled: boolean,
): Promise<TelegramDestination> {
  const response = await apiFetch(`/telegram/destinations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
  return parseData(response, 'Could not update destination');
}

export async function deleteTelegramDestination(id: string): Promise<void> {
  const response = await apiFetch(`/telegram/destinations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseData(response, 'Could not remove destination');
}

export async function broadcastConviction(id: string): Promise<{ posted: number }> {
  const response = await apiFetch(`/telegram/broadcast/${encodeURIComponent(id)}`, {
    method: 'POST',
  });
  return parseData(response, 'Could not post to Telegram');
}

export async function telegramMiniAppSession(initData: string): Promise<{
  accessToken: string;
  expiresIn: number;
  user: { id: string; email: string; username: string | null; role: string };
  startParam: string | null;
}> {
  const response = await apiFetch('/telegram/miniapp/session', {
    method: 'POST',
    body: JSON.stringify({ initData }),
  });
  return parseData(response, 'Could not open Mini App session');
}
