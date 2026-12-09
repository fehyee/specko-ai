import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function telegramBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
}

export function telegramBotConfigured(): boolean {
  return telegramBotToken().length > 20;
}

export function telegramWebhookSecret(): string {
  const dedicated = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (dedicated) return dedicated;
  const token = telegramBotToken();
  if (!token) return '';
  return createHash('sha256').update(`sic-tg-webhook:${token}`).digest('hex').slice(0, 32);
}

export function secretsEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function newLinkToken(): string {
  return randomBytes(16).toString('hex');
}

export function hashLinkToken(token: string): string {
  return createHash('sha256').update(`sic-tg-link:${token}`).digest('hex');
}

export type TelegramInitUser = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
};

export function verifyTelegramInitData(initData: string, botToken: string): {
  user: TelegramInitUser;
  startParam: string | null;
} | null {
  const raw = initData.trim();
  if (!raw || !botToken) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hmac = createHmac('sha256', secret).update(dataCheckString).digest('hex');
  try {
    if (!secretsEqual(hmac, hash)) return null;
  } catch {
    return null;
  }
  const authDate = Number(params.get('auth_date') || 0);
  if (!Number.isFinite(authDate) || Date.now() / 1000 - authDate > 86_400) return null;
  let user: TelegramInitUser | null = null;
  try {
    user = JSON.parse(params.get('user') || 'null') as TelegramInitUser | null;
  } catch {
    user = null;
  }
  if (!user || !Number.isFinite(user.id)) return null;
  return {
    user,
    startParam: params.get('start_param') || params.get('startapp') || null,
  };
}
