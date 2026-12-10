import { Logger } from '@nestjs/common';

import { telegramBotToken } from './telegram-crypto';
import type {
  InlineKeyboard,
  TelegramChat,
  TelegramChatMember,
  TelegramUpdate,
} from './telegram.types';

export type TelegramCallResult<T> = { result: T | null; error: string | null };

const API = 'https://api.telegram.org';

type ApiResult<T> = { ok: true; result: T } | { ok: false; description?: string; error_code?: number };

export class TelegramApi {
  private readonly logger = new Logger(TelegramApi.name);

  token(): string {
    return telegramBotToken();
  }

  async getMe(): Promise<{ id: number; username?: string; first_name?: string } | null> {
    return this.call('getMe');
  }

  async setWebhook(url: string, secretToken: string): Promise<boolean> {
    const result = await this.call<boolean>('setWebhook', {
      url,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query', 'my_chat_member'],
      drop_pending_updates: false,
    });
    return result === true;
  }

  async deleteWebhook(): Promise<void> {
    await this.call('deleteWebhook', { drop_pending_updates: false });
  }

  async getUpdates(offset: number, timeout = 25): Promise<TelegramUpdate[]> {
    const result = await this.call<TelegramUpdate[]>('getUpdates', {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query', 'my_chat_member'],
    });
    return Array.isArray(result) ? result : [];
  }

  async setMyCommands(): Promise<void> {
    await this.call('setMyCommands', {
      commands: [
        { command: 'start', description: 'Link Specko or show help' },
        { command: 'call', description: 'Call out a recent Specko buy' },
        { command: 'status', description: 'Bot settings and destinations' },
        { command: 'settings', description: 'Open the Mini App composer' },
        { command: 'revoke', description: 'Revoke the latest call-out' },
        { command: 'join', description: 'Attach a channel or group (@username)' },
        { command: 'help', description: 'How the Specko bot works' },
      ],
    });
  }

  async setChatMenuButton(webAppUrl: string): Promise<void> {
    await this.call('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: 'Call out',
        web_app: { url: webAppUrl },
      },
    });
  }

  async sendMessage(
    chatId: string | number,
    text: string,
    extra?: { reply_markup?: InlineKeyboard; disable_web_page_preview?: boolean },
  ): Promise<{ message_id: number } | null> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text: text.slice(0, 4096),
      reply_markup: extra?.reply_markup,
      disable_web_page_preview: extra?.disable_web_page_preview ?? false,
    });
  }

  async sendPhoto(
    chatId: string | number,
    png: Buffer,
    caption: string,
    extra?: { reply_markup?: InlineKeyboard },
  ): Promise<boolean> {
    const token = this.token();
    if (!token) return false;
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption.slice(0, 1024));
    form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'sic-conviction.png');
    if (extra?.reply_markup) {
      form.append('reply_markup', JSON.stringify(extra.reply_markup));
    }
    try {
      const res = await fetch(`${API}/bot${token}/sendPhoto`, { method: 'POST', body: form });
      const json = (await res.json()) as ApiResult<unknown>;
      if (!json.ok) {
        this.logger.warn(`sendPhoto failed: ${json.description ?? res.status}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn(`sendPhoto error: ${err instanceof Error ? err.message : 'unknown'}`);
      return false;
    }
  }

  async answerCallbackQuery(id: string, text?: string): Promise<void> {
    await this.call('answerCallbackQuery', { callback_query_id: id, text: text?.slice(0, 200) });
  }

  async editMessageReplyMarkup(
    chatId: string | number,
    messageId: number,
    replyMarkup?: InlineKeyboard,
  ): Promise<void> {
    await this.call('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }

  async getChat(chatId: string | number): Promise<TelegramCallResult<TelegramChat>> {
    return this.callRaw('getChat', { chat_id: chatId });
  }

  async getChatMember(
    chatId: string | number,
    userId: number,
  ): Promise<TelegramCallResult<TelegramChatMember>> {
    return this.callRaw('getChatMember', { chat_id: chatId, user_id: userId });
  }

  private async call<T>(method: string, body?: Record<string, unknown>): Promise<T | null> {
    const { result } = await this.callRaw<T>(method, body);
    return result;
  }

  private async callRaw<T>(
    method: string,
    body?: Record<string, unknown>,
  ): Promise<TelegramCallResult<T>> {
    const token = this.token();
    if (!token) return { result: null, error: 'Telegram bot is not configured.' };
    try {
      const res = await fetch(`${API}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as ApiResult<T>;
      if (!json.ok) {
        this.logger.warn(`${method} failed: ${json.description ?? res.status}`);
        return { result: null, error: json.description ?? `${method} failed` };
      }
      return { result: json.result, error: null };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'unknown';
      this.logger.warn(`${method} error: ${error}`);
      return { result: null, error };
    }
  }
}
