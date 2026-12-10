import { HttpException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { TelegramDestinationKind } from '@prisma/client';

import { domainEvents, type ExecutionFilledEvent } from '../events/domain-events';
import { ConvictionsService } from '../convictions/convictions.service';
import { publicAppOrigin } from '../convictions/conviction-public';
import { isCashMint } from '../trade/trade-fill-meta';
import { inQuietHours, mintKey } from './telegram-caption';
import { secretsEqual, telegramWebhookSecret } from './telegram-crypto';
import { TelegramService } from './telegram.service';
import type {
  InlineKeyboard,
  TelegramCallbackQuery,
  TelegramChatMemberUpdated,
  TelegramMessage,
  TelegramUpdate,
} from './telegram.types';

@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private polling = false;
  private offset = 0;
  private onFillHandler = (order: ExecutionFilledEvent) => {
    void this.onFill(order);
  };

  constructor(
    private readonly telegram: TelegramService,
    private readonly convictions: ConvictionsService,
  ) {}

  async onModuleInit() {
    domainEvents.onFilled(this.onFillHandler);
    if (!this.telegram.isConfigured()) {
      this.logger.log('TELEGRAM_BOT_TOKEN unset — Specko Telegram bot idle.');
      return;
    }
    const me = await this.telegram.api.getMe();
    await this.telegram.cacheBotUsername(me?.username ?? null);
    await this.telegram.api.setMyCommands();
    const webApp = `${publicAppOrigin()}/telegram/conviction`;
    await this.telegram.api.setChatMenuButton(webApp);

    const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL?.trim();
    if (webhookUrl) {
      const ok = await this.telegram.api.setWebhook(webhookUrl, telegramWebhookSecret());
      this.logger.log(`Telegram webhook ${ok ? 'set' : 'failed'}: ${webhookUrl}`);
      return;
    }
    await this.telegram.api.deleteWebhook();
    this.polling = true;
    this.logger.log('Telegram long-polling started (set TELEGRAM_WEBHOOK_URL in prod).');
    void this.pollLoop();
  }

  onModuleDestroy() {
    this.polling = false;
    domainEvents.offFilled(this.onFillHandler);
  }

  assertWebhookSecret(header: string | undefined): boolean {
    const expected = telegramWebhookSecret();
    if (!expected) return true;
    if (!header) return false;
    return secretsEqual(header, expected);
  }

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    try {
      if (update.callback_query) {
        await this.onCallback(update.callback_query);
        return;
      }
      if (update.my_chat_member) {
        await this.onMembership(update.my_chat_member);
        return;
      }
      if (update.message) {
        await this.onMessage(update.message);
      }
    } catch (err) {
      this.logger.warn(`Update ${update.update_id} failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  private async pollLoop() {
    while (this.polling) {
      try {
        const updates = await this.telegram.api.getUpdates(this.offset, 25);
        for (const update of updates) {
          this.offset = update.update_id + 1;
          await this.handleUpdate(update);
        }
      } catch (err) {
        this.logger.warn(`Poll error: ${err instanceof Error ? err.message : err}`);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  private async onMessage(message: TelegramMessage) {
    if (message.chat.type !== 'private') return;
    const from = message.from;
    if (!from) return;
    const chatId = String(message.chat.id);
    const telegramUserId = String(from.id);
    const text = message.text?.trim() ?? '';
    const forwarded = Boolean(
      message.forward_from_chat || message.forward_origin?.chat || message.forward_origin?.sender_chat,
    );

    if (forwarded) {
      const link = await this.telegram.findLinkByTelegramUserId(telegramUserId);
      if (!link) {
        await this.telegram.api.sendMessage(
          chatId,
          'This Telegram is not linked to Specko. Open Settings → Specko Telegram Bot on specko.ai and tap Connect.',
        );
        return;
      }
      await this.joinFromForward(link.userId, chatId, message);
      return;
    }

    if (!text) return;

    if (text.startsWith('/start')) {
      const payload = text.split(/\s+/)[1] ?? '';
      if (payload.startsWith('link_')) {
        const result = await this.telegram.consumeLinkToken({
          token: payload.slice(5),
          telegramUserId,
          telegramUsername: from.username ?? null,
          telegramFirstName: from.first_name ?? null,
          dmChatId: chatId,
        });
        if ('error' in result) {
          await this.telegram.api.sendMessage(chatId, result.error);
          return;
        }
        await this.telegram.api.sendMessage(
          chatId,
          `Linked to @${result.handle}. Use /call to post a verified buy, or open the composer.`,
          { reply_markup: this.telegram.composerKeyboard() },
        );
        return;
      }
      await this.sendHelp(chatId, telegramUserId);
      return;
    }

    if (text.startsWith('/help')) {
      await this.sendHelp(chatId, telegramUserId);
      return;
    }

    const link = await this.telegram.findLinkByTelegramUserId(telegramUserId);
    if (!link) {
      await this.telegram.api.sendMessage(
        chatId,
        'This Telegram is not linked to Specko. Open Settings → Specko Telegram Bot on specko.ai and tap Connect.',
      );
      return;
    }

    if (text.startsWith('/join')) {
      const query = text.replace(/^\/join(@\w+)?/i, '').trim();
      if (!query) {
        await this.telegram.api.sendMessage(
          chatId,
          'Send /join @channel or forward a post from the channel to this chat. Each linked Specko user can attach the same channel; the card shows their @handle.',
        );
        return;
      }
      try {
        const dest = await this.telegram.claimDestination(link.userId, query);
        await this.telegram.api.sendMessage(
          chatId,
          `Attached “${dest.title || dest.chatId}”. Your call-outs will post there as the bot, attributed to your Specko @handle.`,
        );
      } catch (err) {
        await this.telegram.api.sendMessage(chatId, publicTelegramError(err));
      }
      return;
    }

    if (text.startsWith('/status')) {
      await this.sendStatus(link.userId, chatId);
      return;
    }
    if (text.startsWith('/settings')) {
      await this.telegram.api.sendMessage(chatId, 'Open the Mini App to edit disclosure, destinations, and auto-post.', {
        reply_markup: this.telegram.composerKeyboard(),
      });
      return;
    }
    if (text.startsWith('/revoke')) {
      await this.revokeLatest(link.userId, chatId);
      return;
    }
    if (text.startsWith('/call')) {
      const query = text.replace(/^\/call(@\w+)?/i, '').trim();
      await this.offerCall(link.userId, chatId, query);
      return;
    }

    if (text.startsWith('/')) return;
    await this.offerCall(link.userId, chatId, text);
  }

  private async sendHelp(chatId: string, telegramUserId: string) {
    const link = await this.telegram.findLinkByTelegramUserId(telegramUserId);
    const bot = this.telegram.getBotUsername();
    const lines = [
      'Conviction Call-out bot',
      '',
      'Call out a Specko Trade buy inside Telegram. Specko attests the fill. Wallet and tx stay private.',
      '',
      link
        ? 'You are linked. Commands:'
        : 'Not linked yet. Generate a connect link in Specko Settings, then tap it.',
      '/call — recent fills, confirm, post the card photo',
      '/status — auto-post, filters, destinations',
      '/settings — Mini App composer',
      '/join @channel — attach a channel or group (or forward a post here)',
      '/revoke — take down the latest public card',
      '',
      'Add this bot as admin once. Any linked Specko user who is in that chat can /join so their calls post there under their @handle.',
    ];
    if (bot) lines.push('', `Bot: @${bot}`);
    await this.telegram.api.sendMessage(chatId, lines.join('\n'), {
      reply_markup: this.telegram.composerKeyboard(),
    });
  }

  private async joinFromForward(userId: string, chatId: string, message: TelegramMessage) {
    try {
      const dest = await this.telegram.claimForwardedChat(userId, message);
      await this.telegram.api.sendMessage(
        chatId,
        `Attached “${dest.title || dest.chatId}”. Your call-outs will post there as the bot, attributed to your Specko @handle.`,
      );
    } catch (err) {
      await this.telegram.api.sendMessage(chatId, publicTelegramError(err));
    }
  }

  private async sendStatus(userId: string, chatId: string) {
    const me = await this.telegram.getMe(userId);
    const s = me.settings;
    if (!s) {
      await this.telegram.api.sendMessage(chatId, 'No settings yet. Use /start after linking.');
      return;
    }
    const dests = me.destinations.length
      ? me.destinations
          .map((d) => `${d.enabled ? 'on' : 'off'} · ${d.kind.toLowerCase()} · ${d.title || d.chatId}`)
          .join('\n')
      : 'DM only (enable groups/channels in Settings after adding the bot).';
    const lines = [
      `Auto-post: ${s.autoPost ? 'on' : 'off'}`,
      `Notify on fill: ${s.notifyOnFill ? 'on' : 'off'}`,
      `Post to DM: ${s.postToDm ? 'on' : 'off'}`,
      `Size: ${s.sizeMode} · live ${s.liveStatus ? 'on' : 'off'} · PnL ${s.showPnl ? 'on' : 'off'}`,
      `Skip stables: ${s.skipStables ? 'yes' : 'no'} · min USD ${s.minUsd || 0}`,
      s.quietHoursStart && s.quietHoursEnd
        ? `Quiet hours UTC ${s.quietHoursStart}–${s.quietHoursEnd}`
        : 'Quiet hours: off',
      '',
      'Destinations:',
      dests,
    ];
    await this.telegram.api.sendMessage(chatId, lines.join('\n'), {
      reply_markup: this.telegram.composerKeyboard(),
    });
  }

  private async offerCall(userId: string, chatId: string, query: string) {
    const fills = await this.convictions.listCallableFills(userId, 20);
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? fills.filter(
          (f) =>
            f.tokenSymbol.toLowerCase() === needle.replace(/^\$/, '') ||
            mintKey(f.tokenMint) === mintKey(query) ||
            f.tokenMint.toLowerCase().includes(needle),
        )
      : fills.filter((f) => !f.alreadyCalled);
    const list = (matched.length ? matched : fills).slice(0, 5);
    if (list.length === 0) {
      await this.telegram.api.sendMessage(
        chatId,
        'No Specko Trade buys to call out. Fill a buy in Specko Trade first.',
      );
      return;
    }
    if (list.length === 1 && !list[0]!.alreadyCalled) {
      const fill = list[0]!;
      await this.telegram.api.sendMessage(
        chatId,
        `Call out $${fill.tokenSymbol}? Wallet stays private.`,
        { reply_markup: this.telegram.confirmKeyboard(fill.id) },
      );
      return;
    }
    const keyboard: InlineKeyboard = {
      inline_keyboard: list.map((fill) => [
        {
          text: fill.alreadyCalled
            ? `$${fill.tokenSymbol} · already called`
            : `$${fill.tokenSymbol} · ${fill.chain}`,
          callback_data: fill.alreadyCalled ? `open:${fill.id}` : `call:${fill.id}`,
        },
      ]),
    };
    keyboard.inline_keyboard.push([
      { text: 'Open composer', web_app: { url: `${publicAppOrigin()}/telegram/conviction` } },
    ]);
    await this.telegram.api.sendMessage(chatId, 'Pick a fill to call out.', { reply_markup: keyboard });
  }

  private async onCallback(query: TelegramCallbackQuery) {
    await this.telegram.api.answerCallbackQuery(query.id);
    const data = query.data ?? '';
    const fromId = String(query.from.id);
    const chatId = query.message ? String(query.message.chat.id) : fromId;
    const link = await this.telegram.findLinkByTelegramUserId(fromId);
    if (!link) {
      await this.telegram.api.sendMessage(chatId, 'Link this Telegram in Specko Settings first.');
      return;
    }
    const [action, id] = data.split(':');
    if (!action || !id) return;

    if (query.message) {
      await this.telegram.api.editMessageReplyMarkup(chatId, query.message.message_id);
    }

    if (action === 'skip') {
      await this.telegram.api.sendMessage(chatId, 'Skipped.');
      return;
    }
    if (action === 'en' || action === 'ds') {
      try {
        await this.telegram.setDestinationEnabled(link.userId, id, action === 'en');
        await this.telegram.api.sendMessage(
          chatId,
          action === 'en' ? 'Destination enabled. New calls will post there.' : 'Destination disabled.',
        );
      } catch (err) {
        await this.telegram.api.sendMessage(
          chatId,
          err instanceof Error ? err.message : 'Could not update destination.',
        );
      }
      return;
    }
    if (action === 'call' || action === 'open') {
      await this.callFill(link.userId, chatId, id);
    }
  }

  private async callFill(userId: string, chatId: string, orderId: string) {
    const fills = await this.convictions.listCallableFills(userId, 40);
    const fill = fills.find((f) => f.id === orderId);
    if (!fill) {
      await this.telegram.api.sendMessage(chatId, 'That fill is gone or is not a Specko buy.');
      return;
    }
    if (fill.alreadyCalled && fill.convictionSlug) {
      const card = await this.convictions.getPublicBySlug(fill.convictionSlug).catch(() => null);
      if (card) {
        await this.telegram.api.sendMessage(chatId, `Already called $${card.token.symbol}: ${publicAppOrigin()}/c/${card.slug}`);
      } else {
        await this.telegram.api.sendMessage(chatId, 'Already called. Open Conviction Call-out to share it.');
      }
      return;
    }
    try {
      const userRole = await this.telegram.userRole(userId);
      const card = await this.telegram.publishFromFill(userId, userRole, fill);
      const { posted } = await this.telegram.broadcastCard(userId, card);
      if (posted === 0) {
        await this.telegram.api.sendMessage(
          chatId,
          `Published $${card.token.symbol}. ${card.publicUrl}\nCould not attach the card image — open the link.`,
        );
      }
    } catch (err) {
      await this.telegram.api.sendMessage(
        chatId,
        err instanceof Error ? err.message : 'Could not publish that call-out.',
      );
    }
  }

  private async revokeLatest(userId: string, chatId: string) {
    const rows = await this.convictions.listMine(userId);
    const live = rows.find((r) => !r.revoked);
    if (!live) {
      await this.telegram.api.sendMessage(chatId, 'No active call-out to revoke.');
      return;
    }
    await this.convictions.patch(userId, live.id, { status: 'REVOKED' });
    await this.telegram.api.sendMessage(
      chatId,
      `Revoked $${live.token.symbol}. The public link now 404s. Telegram photos already sent stay in the chat.`,
    );
  }

  private async onMembership(update: TelegramChatMemberUpdated) {
    const botId = (await this.telegram.api.getMe())?.id;
    if (botId && update.new_chat_member.user.id !== botId) return;
    const status = update.new_chat_member.status;
    const chat = update.chat;
    const chatId = String(chat.id);
    const adderId = String(update.from.id);
    const kind: TelegramDestinationKind =
      chat.type === 'channel' ? 'CHANNEL' : chat.type === 'private' ? 'DM' : 'GROUP';
    if (status === 'left' || status === 'kicked') {
      await this.telegram.removeDestinationByChat(chatId);
      return;
    }
    const isAdmin = status === 'administrator' || status === 'creator' || status === 'member';
    if (!isAdmin) return;
    if (kind === 'DM') return;
    const link = await this.telegram.findLinkByTelegramUserId(adderId);
    if (!link) {
      await this.telegram.api.sendMessage(
        adderId,
        `Added to ${chat.title || chat.username || 'a chat'}, but this Telegram is not linked to Specko. Connect in Settings, then add the bot again.`,
      );
      return;
    }
    const dest = await this.telegram.upsertDestination({
      userId: link.userId,
      chatId,
      kind,
      title: chat.title || chat.username || null,
    });
    await this.telegram.api.sendMessage(
      link.dmChatId,
      `Found ${kind === 'CHANNEL' ? 'channel' : 'group'} “${dest.title || dest.chatId}”. Enable it so call-outs post there.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Enable', callback_data: `en:${dest.id}` },
              { text: 'Not now', callback_data: `ds:${dest.id}` },
            ],
          ],
        },
      },
    );
  }

  private async onFill(order: ExecutionFilledEvent) {
    if (!this.telegram.isConfigured()) return;
    const link = await this.telegram.findLinkByUserId(order.userId);
    if (!link) return;
    await this.handleFillForUser(link.userId, link.dmChatId, order);
  }

  private async handleFillForUser(userId: string, dmChatId: string, order: ExecutionFilledEvent) {
    const fills = await this.convictions.listCallableFills(userId, 20);
    const fill = fills.find((f) => f.id === order.id);
    if (!fill || fill.alreadyCalled) return;
    if (isCashMint(fill.tokenMint)) return;
    const settings = await this.telegram.getOrCreateSettings(userId);
    if (!this.telegram.passesFilters(settings, fill)) return;
    if (inQuietHours(settings.quietHoursStart, settings.quietHoursEnd)) {
      if (settings.notifyOnFill) {
        await this.telegram.api.sendMessage(
          dmChatId,
          `Quiet hours — skipped auto-post for $${fill.tokenSymbol}. /call when you want it out.`,
        );
      }
      return;
    }
    if (settings.autoPost) {
      try {
        const userRole = await this.telegram.userRole(userId);
        const card = await this.telegram.publishFromFill(userId, userRole, fill);
        await this.telegram.broadcastCard(userId, card);
      } catch (err) {
        this.logger.warn(`Auto-post failed: ${err instanceof Error ? err.message : err}`);
      }
      return;
    }
    if (settings.notifyOnFill) {
      await this.telegram.api.sendMessage(
        dmChatId,
        `Filled $${fill.tokenSymbol}. Call it out? Wallet stays private.`,
        { reply_markup: this.telegram.confirmKeyboard(fill.id) },
      );
    }
  }
}

function publicTelegramError(err: unknown): string {
  if (err instanceof HttpException) {
    const res = err.getResponse();
    if (typeof res === 'string' && res.trim()) return res;
    if (res && typeof res === 'object' && 'message' in res) {
      const message = (res as { message: string | string[] }).message;
      if (typeof message === 'string' && message.trim()) return message;
      if (Array.isArray(message) && message.length) return message.map(String).join(' ');
    }
    if (err.message.trim()) return err.message;
  }
  return err instanceof Error && err.message.trim() ? err.message : 'Could not attach that chat.';
}
