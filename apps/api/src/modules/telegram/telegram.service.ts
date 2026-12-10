import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  TelegramBotSettings,
  TelegramDestination,
  TelegramDestinationKind,
  TelegramLink,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ConvictionsService } from '../convictions/convictions.service';
import { publicAppOrigin } from '../convictions/conviction-public';
import { SIZE_MODES, type OwnerConvictionDto } from '../convictions/conviction.types';
import { isCashMint } from '../trade/trade-fill-meta';
import {
  formatUsd,
  inQuietHours,
  mintKey,
  parseMintList,
  renderTemplate,
  sizeCaption,
  DEFAULT_CAPTION,
} from './telegram-caption';
import {
  hashLinkToken,
  newLinkToken,
  telegramBotConfigured,
  telegramBotToken,
  verifyTelegramInitData,
} from './telegram-crypto';
import { TelegramApi } from './telegram-api';
import type { PatchTelegramSettingsDto } from './dto/telegram.dto';
import type {
  InlineKeyboard,
  TelegramChat,
  TelegramChatMember,
  TelegramMessage,
} from './telegram.types';

export type TelegramSettingsDto = {
  autoPost: boolean;
  notifyOnFill: boolean;
  postToDm: boolean;
  skipStables: boolean;
  minUsd: number;
  mintAllowlist: string[];
  mintBlocklist: string[];
  sizeMode: (typeof SIZE_MODES)[number];
  liveStatus: boolean;
  showPnl: boolean;
  noteTemplate: string | null;
  captionTemplate: string;
  includePrice: boolean;
  includeMcap: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
};

export type TelegramDestinationDto = {
  id: string;
  chatId: string;
  kind: TelegramDestinationKind;
  title: string | null;
  enabled: boolean;
};

export type TelegramMeDto = {
  configured: boolean;
  botUsername: string | null;
  botLink: string | null;
  miniAppUrl: string | null;
  linked: boolean;
  telegramUsername: string | null;
  settings: TelegramSettingsDto | null;
  destinations: TelegramDestinationDto[];
};

function miniAppUrl(): string {
  return `${publicAppOrigin()}/telegram/conviction`;
}

function toSettingsDto(row: TelegramBotSettings): TelegramSettingsDto {
  const sizeMode = SIZE_MODES.includes(row.sizeMode as (typeof SIZE_MODES)[number])
    ? (row.sizeMode as (typeof SIZE_MODES)[number])
    : 'bucket';
  return {
    autoPost: row.autoPost,
    notifyOnFill: row.notifyOnFill,
    postToDm: row.postToDm,
    skipStables: row.skipStables,
    minUsd: row.minUsd,
    mintAllowlist: row.mintAllowlist,
    mintBlocklist: row.mintBlocklist,
    sizeMode,
    liveStatus: row.liveStatus,
    showPnl: row.showPnl,
    noteTemplate: row.noteTemplate,
    captionTemplate: row.captionTemplate || DEFAULT_CAPTION,
    includePrice: row.includePrice,
    includeMcap: row.includeMcap,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
  };
}

function destDto(row: TelegramDestination): TelegramDestinationDto {
  return {
    id: row.id,
    chatId: row.chatId,
    kind: row.kind,
    title: row.title,
    enabled: row.enabled,
  };
}

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);
  private botUsername: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly convictions: ConvictionsService,
    private readonly jwt: JwtService,
    readonly api: TelegramApi,
  ) {}

  isConfigured(): boolean {
    return telegramBotConfigured();
  }

  assertConfigured() {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('Specko Telegram bot is not configured on this instance.');
    }
  }

  async cacheBotUsername(username: string | null | undefined) {
    if (username) this.botUsername = username.replace(/^@/, '');
  }

  getBotUsername(): string | null {
    const env = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
    return this.botUsername || env || null;
  }

  botDeepLink(start?: string): string | null {
    const name = this.getBotUsername();
    if (!name) return null;
    if (start) return `https://t.me/${name}?start=${encodeURIComponent(start)}`;
    return `https://t.me/${name}`;
  }

  async getMe(userId: string): Promise<TelegramMeDto> {
    const configured = this.isConfigured();
    const botUsername = this.getBotUsername();
    const link = configured
      ? await this.prisma.telegramLink.findUnique({ where: { userId } })
      : null;
    const settings = link ? await this.getOrCreateSettings(userId) : null;
    const destinations = link
      ? await this.prisma.telegramDestination.findMany({
          where: { userId },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return {
      configured,
      botUsername,
      botLink: this.botDeepLink() ?? (botUsername ? `https://t.me/${botUsername}` : null),
      miniAppUrl: configured ? miniAppUrl() : null,
      linked: Boolean(link),
      telegramUsername: link?.telegramUsername ?? null,
      settings: settings ? toSettingsDto(settings) : null,
      destinations: destinations.map(destDto),
    };
  }

  async createLinkUrl(userId: string): Promise<{ url: string; expiresAt: string }> {
    this.assertConfigured();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    if (!user?.username?.trim()) {
      throw new BadRequestException('Set a public tag in Settings before linking Telegram.');
    }
    const token = newLinkToken();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.telegramLinkToken.create({
      data: { userId, tokenHash: hashLinkToken(token), expiresAt },
    });
    const url = this.botDeepLink(`link_${token}`);
    if (!url) {
      throw new ServiceUnavailableException(
        'Bot username is unknown. Set TELEGRAM_BOT_USERNAME or wait for the API to call getMe.',
      );
    }
    return { url, expiresAt: expiresAt.toISOString() };
  }

  async consumeLinkToken(input: {
    token: string;
    telegramUserId: string;
    telegramUsername?: string | null;
    telegramFirstName?: string | null;
    dmChatId: string;
  }): Promise<{ handle: string } | { error: string }> {
    const tokenHash = hashLinkToken(input.token);
    const row = await this.prisma.telegramLinkToken.findUnique({ where: { tokenHash } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      return { error: 'That link expired. Generate a new one in Specko Settings.' };
    }
    const taken = await this.prisma.telegramLink.findUnique({
      where: { telegramUserId: input.telegramUserId },
    });
    if (taken && taken.userId !== row.userId) {
      return { error: 'This Telegram account is already linked to another Specko user.' };
    }
    await this.prisma.$transaction([
      this.prisma.telegramLinkToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.telegramLink.upsert({
        where: { userId: row.userId },
        create: {
          userId: row.userId,
          telegramUserId: input.telegramUserId,
          telegramUsername: input.telegramUsername ?? null,
          telegramFirstName: input.telegramFirstName ?? null,
          dmChatId: input.dmChatId,
        },
        update: {
          telegramUserId: input.telegramUserId,
          telegramUsername: input.telegramUsername ?? null,
          telegramFirstName: input.telegramFirstName ?? null,
          dmChatId: input.dmChatId,
        },
      }),
    ]);
    await this.getOrCreateSettings(row.userId);
    const user = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: { username: true },
    });
    return { handle: user?.username?.trim() || 'sic-trader' };
  }

  async unlink(userId: string): Promise<void> {
    await this.prisma.telegramLink.deleteMany({ where: { userId } });
  }

  async findLinkByTelegramUserId(telegramUserId: string): Promise<TelegramLink | null> {
    return this.prisma.telegramLink.findUnique({ where: { telegramUserId } });
  }

  async findLinkByUserId(userId: string): Promise<TelegramLink | null> {
    return this.prisma.telegramLink.findUnique({ where: { userId } });
  }

  async userRole(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role ?? 'USER';
  }

  async getOrCreateSettings(userId: string): Promise<TelegramBotSettings> {
    const existing = await this.prisma.telegramBotSettings.findUnique({ where: { userId } });
    if (existing) return existing;
    return this.prisma.telegramBotSettings.create({ data: { userId } });
  }

  async patchSettings(userId: string, dto: PatchTelegramSettingsDto): Promise<TelegramSettingsDto> {
    await this.getOrCreateSettings(userId);
    const data: Record<string, unknown> = {};
    if (dto.autoPost != null) data.autoPost = dto.autoPost;
    if (dto.notifyOnFill != null) data.notifyOnFill = dto.notifyOnFill;
    if (dto.postToDm != null) data.postToDm = dto.postToDm;
    if (dto.skipStables != null) data.skipStables = dto.skipStables;
    if (dto.minUsd != null) data.minUsd = dto.minUsd;
    if (dto.mintAllowlist) data.mintAllowlist = parseMintList(dto.mintAllowlist);
    if (dto.mintBlocklist) data.mintBlocklist = parseMintList(dto.mintBlocklist);
    if (dto.sizeMode) data.sizeMode = dto.sizeMode;
    if (dto.liveStatus != null) {
      data.liveStatus = dto.liveStatus;
      if (!dto.liveStatus) data.showPnl = false;
    }
    if (dto.showPnl != null) data.showPnl = dto.showPnl;
    if (dto.noteTemplate !== undefined) {
      const note = dto.noteTemplate?.trim().slice(0, 280) || null;
      data.noteTemplate = note;
    }
    if (dto.captionTemplate != null) {
      data.captionTemplate = dto.captionTemplate.trim().slice(0, 1000) || DEFAULT_CAPTION;
    }
    if (dto.includePrice != null) data.includePrice = dto.includePrice;
    if (dto.includeMcap != null) data.includeMcap = dto.includeMcap;
    if (dto.quietHoursStart !== undefined) {
      data.quietHoursStart = dto.quietHoursStart?.trim() || null;
    }
    if (dto.quietHoursEnd !== undefined) {
      data.quietHoursEnd = dto.quietHoursEnd?.trim() || null;
    }
    const row = await this.prisma.telegramBotSettings.update({
      where: { userId },
      data,
    });
    return toSettingsDto(row);
  }

  async upsertDestination(input: {
    userId: string;
    chatId: string;
    kind: TelegramDestinationKind;
    title: string | null;
    enabled?: boolean;
  }): Promise<TelegramDestination> {
    return this.prisma.telegramDestination.upsert({
      where: { userId_chatId: { userId: input.userId, chatId: input.chatId } },
      create: {
        userId: input.userId,
        chatId: input.chatId,
        kind: input.kind,
        title: input.title,
        enabled: input.enabled ?? false,
      },
      update: {
        kind: input.kind,
        title: input.title ?? undefined,
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      },
    });
  }

  async claimDestination(userId: string, raw: string): Promise<TelegramDestinationDto> {
    this.assertConfigured();
    const link = await this.findLinkByUserId(userId);
    if (!link) {
      throw new BadRequestException('Connect Telegram in Settings before adding a channel.');
    }
    const chat = await this.resolveChat(parseTelegramChatRef(raw));
    return this.attachChatForUser(link, chat, true);
  }

  async claimForwardedChat(userId: string, message: TelegramMessage): Promise<TelegramDestinationDto> {
    this.assertConfigured();
    const link = await this.findLinkByUserId(userId);
    if (!link) {
      throw new BadRequestException('Connect Telegram in Settings before adding a channel.');
    }
    const chat = forwardedChat(message);
    if (!chat) {
      throw new BadRequestException('Forward a post from the channel or group to this chat.');
    }
    return this.attachChatForUser(link, chat, true);
  }

  private async attachChatForUser(
    link: TelegramLink,
    chat: TelegramChat,
    enabled: boolean,
  ): Promise<TelegramDestinationDto> {
    if (chat.type === 'private') {
      throw new BadRequestException('That is a private chat. Add a channel or group.');
    }
    const kind: TelegramDestinationKind = chat.type === 'channel' ? 'CHANNEL' : 'GROUP';
    const bot = await this.api.getMe();
    if (!bot) throw new ServiceUnavailableException('Specko Telegram bot is not configured.');
    await this.assertBotCanPost(chat, bot.id);
    await this.assertUserInChat(chat, Number(link.telegramUserId));
    const dest = await this.upsertDestination({
      userId: link.userId,
      chatId: String(chat.id),
      kind,
      title: chat.title || chat.username || null,
      enabled,
    });
    return destDto(dest);
  }

  private async resolveChat(chatId: string): Promise<TelegramChat> {
    const { result, error } = await this.api.getChat(chatId);
    if (result) return result;
    throw new BadRequestException(mapTelegramChatError(error, 'Could not find that chat.'));
  }

  private async assertBotCanPost(chat: TelegramChat, botId: number): Promise<void> {
    const { result, error } = await this.api.getChatMember(chat.id, botId);
    if (!result) {
      throw new BadRequestException(
        mapTelegramChatError(error, 'Add the Specko bot as admin to that channel or group first.'),
      );
    }
    if (!memberCanPost(result, chat.type === 'channel')) {
      throw new BadRequestException(
        chat.type === 'channel'
          ? 'Give the Specko bot permission to post messages in that channel.'
          : 'The Specko bot cannot send messages in that group.',
      );
    }
  }

  private async assertUserInChat(chat: TelegramChat, telegramUserId: number): Promise<void> {
    const { result, error } = await this.api.getChatMember(chat.id, telegramUserId);
    if (!result) {
      throw new BadRequestException(
        mapTelegramChatError(
          error,
          'Join that channel or group with the Telegram account linked to Specko, then try again.',
        ),
      );
    }
    if (result.status === 'left' || result.status === 'kicked') {
      throw new BadRequestException(
        'Join that channel or group with the Telegram account linked to Specko, then try again.',
      );
    }
  }

  async removeDestinationByChat(chatId: string, userId?: string): Promise<void> {
    await this.prisma.telegramDestination.deleteMany({
      where: { chatId, ...(userId ? { userId } : {}) },
    });
  }

  async setDestinationEnabled(userId: string, id: string, enabled: boolean) {
    const row = await this.prisma.telegramDestination.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Destination not found.');
    return destDto(
      await this.prisma.telegramDestination.update({
        where: { id: row.id },
        data: { enabled },
      }),
    );
  }

  async deleteDestination(userId: string, id: string): Promise<void> {
    await this.prisma.telegramDestination.deleteMany({ where: { id, userId } });
  }

  async listDestinations(userId: string): Promise<TelegramDestination[]> {
    return this.prisma.telegramDestination.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  passesFilters(
    settings: TelegramBotSettings,
    fill: { tokenMint: string; costUsd: number | null },
  ): boolean {
    const mint = mintKey(fill.tokenMint);
    if (!mint) return false;
    if (settings.skipStables && isCashMint(mint)) return false;
    if (settings.mintBlocklist.some((m) => mintKey(m) === mint)) return false;
    if (settings.mintAllowlist.length > 0 && !settings.mintAllowlist.some((m) => mintKey(m) === mint)) {
      return false;
    }
    if (settings.minUsd > 0 && (fill.costUsd == null || fill.costUsd < settings.minUsd)) {
      return false;
    }
    return true;
  }

  async openMiniAppSession(initData: string): Promise<{
    accessToken: string;
    expiresIn: number;
    user: { id: string; email: string; username: string | null; role: string };
    startParam: string | null;
  }> {
    this.assertConfigured();
    const verified = verifyTelegramInitData(initData, telegramBotToken());
    if (!verified) {
      throw new UnauthorizedException('Telegram Mini App session is invalid or expired.');
    }
    const link = await this.findLinkByTelegramUserId(String(verified.user.id));
    if (!link) {
      throw new UnauthorizedException('Link this Telegram account in Specko Settings first.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: link.userId },
      select: { id: true, email: true, username: true, role: true },
    });
    if (!user) throw new UnauthorizedException('Specko account not found.');
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me',
        expiresIn: '2h',
      },
    );
    return {
      accessToken,
      expiresIn: 7200,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
      },
      startParam: verified.startParam,
    };
  }

  captionFor(card: OwnerConvictionDto, settings: TelegramBotSettings | TelegramSettingsDto): string {
    const price = settings.includePrice ? formatUsd(card.priceUsd) : '';
    const mcap = settings.includeMcap ? formatUsd(card.marketCapUsd) : '';
    const size = sizeCaption(card.size);
    return renderTemplate(settings.captionTemplate, {
      symbol: card.token.symbol,
      name: card.token.name || card.token.symbol,
      handle: card.handle,
      url: card.publicUrl,
      price,
      mcap,
      size,
      note: card.note || '',
      fingerprint: card.fingerprint,
      chain: card.token.chain,
    })
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  composerKeyboard(orderId?: string): InlineKeyboard {
    const url = orderId ? `${miniAppUrl()}?order=${encodeURIComponent(orderId)}` : miniAppUrl();
    return {
      inline_keyboard: [[{ text: 'Open composer', web_app: { url } }]],
    };
  }

  confirmKeyboard(orderId: string): InlineKeyboard {
    return {
      inline_keyboard: [
        [
          { text: 'Call out', callback_data: `call:${orderId}` },
          { text: 'Skip', callback_data: `skip:${orderId}` },
        ],
        [{ text: 'Customize…', web_app: { url: `${miniAppUrl()}?order=${encodeURIComponent(orderId)}` } }],
      ],
    };
  }

  async publishFromFill(
    userId: string,
    role: string,
    fill: { id: string; chain: string; tokenMint: string; tokenSymbol?: string },
    noteOverride?: string | null,
  ): Promise<OwnerConvictionDto> {
    const settings = await this.getOrCreateSettings(userId);
    const note =
      noteOverride !== undefined
        ? noteOverride
        : settings.noteTemplate
          ? renderTemplate(settings.noteTemplate, {
              symbol: fill.tokenSymbol || '',
              handle: '',
              url: '',
              price: '',
              mcap: '',
              size: '',
              note: '',
              fingerprint: '',
              chain: fill.chain,
            }).slice(0, 280)
          : null;
    return this.convictions.create(userId, role, {
      chain: fill.chain,
      tokenMint: fill.tokenMint,
      tokenSymbol: fill.tokenSymbol,
      executionOrderId: fill.id,
      disclosure: {
        sizeMode: SIZE_MODES.includes(settings.sizeMode as (typeof SIZE_MODES)[number])
          ? (settings.sizeMode as (typeof SIZE_MODES)[number])
          : 'bucket',
        liveStatus: settings.liveStatus,
        showPnl: settings.liveStatus && settings.showPnl,
        note: note?.trim() ? note.trim() : null,
      },
    });
  }

  async fetchOgPng(slug: string): Promise<Buffer | null> {
    const url = `${publicAppOrigin()}/c/${encodeURIComponent(slug)}/opengraph-image`;
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { 'ngrok-skip-browser-warning': '1' },
      });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 200 ? buf : null;
    } catch (err) {
      this.logger.debug(`OG fetch failed: ${err instanceof Error ? err.message : 'unknown'}`);
      return null;
    }
  }

  async broadcastCard(userId: string, card: OwnerConvictionDto): Promise<{ posted: number }> {
    const link = await this.prisma.telegramLink.findUnique({ where: { userId } });
    if (!link) return { posted: 0 };
    const settings = await this.getOrCreateSettings(userId);
    const dests = await this.prisma.telegramDestination.findMany({
      where: { userId, enabled: true },
    });
    const chatIds = new Set<string>();
    if (settings.postToDm) chatIds.add(link.dmChatId);
    for (const dest of dests) chatIds.add(dest.chatId);

    const caption = this.captionFor(card, settings);
    const png = await this.fetchOgPng(card.slug);
    const markup: InlineKeyboard = {
      inline_keyboard: [[{ text: 'Open card', url: card.publicUrl }]],
    };
    let posted = 0;
    for (const chatId of chatIds) {
      let ok = false;
      if (png) {
        ok = await this.api.sendPhoto(chatId, png, caption, { reply_markup: markup });
      }
      if (!ok) {
        const sent = await this.api.sendMessage(chatId, caption, { reply_markup: markup });
        ok = Boolean(sent);
      }
      if (ok) posted += 1;
    }
    return { posted };
  }

  async broadcastMine(userId: string, convictionId: string): Promise<{ posted: number }> {
    const card = await this.convictions.getMineById(userId, convictionId);
    if (card.revoked) throw new BadRequestException('That call-out is revoked.');
    return this.broadcastCard(userId, card);
  }
}

function forwardedChat(message: TelegramMessage): TelegramChat | null {
  return message.forward_origin?.chat ?? message.forward_origin?.sender_chat ?? message.forward_from_chat ?? null;
}

function memberCanPost(member: TelegramChatMember, channel: boolean): boolean {
  if (member.status === 'creator') return true;
  if (member.status === 'left' || member.status === 'kicked') return false;
  if (channel) {
    return member.status === 'administrator' && member.can_post_messages !== false;
  }
  if (member.status === 'restricted') return member.can_send_messages === true;
  return member.status === 'administrator' || member.status === 'member';
}

function parseTelegramChatRef(raw: string): string {
  const s = raw.trim();
  if (!s) throw new BadRequestException('Enter a channel @username or t.me link.');
  const tme = s.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(.+)$/i);
  if (tme) {
    const path = tme[1].split('?')[0].replace(/\/+$/, '');
    const priv = path.match(/^c\/(\d+)(?:\/\d+)?$/);
    if (priv) return `-100${priv[1]}`;
    const first = path.split('/')[0]?.replace(/^@/, '') ?? '';
    if (first.startsWith('+') || first.toLowerCase() === 'joinchat' || first.toLowerCase() === 'share') {
      throw new BadRequestException(
        'Invite links cannot be used. Add the Specko bot as admin, then use @username or forward a post to the bot.',
      );
    }
    if (first) return `@${first}`;
  }
  if (/^@?[A-Za-z][A-Za-z0-9_]{3,32}$/.test(s)) {
    return s.startsWith('@') ? s : `@${s}`;
  }
  if (/^-100\d{5,}$/.test(s) || /^-\d{6,}$/.test(s)) return s;
  throw new BadRequestException(
    'Use @channelusername, a t.me link, or forward a post from the chat to the bot.',
  );
}

function mapTelegramChatError(error: string | null, fallback: string): string {
  const lower = (error ?? '').toLowerCase();
  if (lower.includes('chat not found') || lower.includes('chat_id is empty')) {
    return 'Could not find that chat. Check the @username, or add the Specko bot as admin first.';
  }
  if (lower.includes('bot is not a member') || lower.includes('not enough rights')) {
    return 'Add the Specko bot as admin to that channel or group first.';
  }
  if (lower.includes('user not found')) {
    return 'Join that channel or group with the Telegram account linked to Specko, then try again.';
  }
  return fallback;
}
