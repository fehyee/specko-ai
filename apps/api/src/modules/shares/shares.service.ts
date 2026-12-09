import { Injectable, NotFoundException } from '@nestjs/common';
import { SharedReplySource } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

const PREVIEW_MAX = 480;
const CONTENT_MAX = 100_000;

export type ShareSource = 'ask' | 'investigate';

export function clipSharedReply(content: string): { preview: string; locked: boolean } {
  const text = content.trim();
  if (text.length <= 220) return { preview: text, locked: false };
  const limit = Math.min(PREVIEW_MAX, Math.max(180, Math.floor(text.length * 0.35)));
  let cut = text.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  if (space > limit * 0.6) cut = cut.slice(0, space);
  return { preview: cut.trimEnd(), locked: true };
}

@Injectable()
export class SharesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, messageId: string, source: ShareSource) {
    const content = await this.ownedReply(userId, messageId, source);
    const row = await this.prisma.sharedReply.upsert({
      where: { messageId },
      create: {
        userId,
        messageId,
        source: source === 'ask' ? SharedReplySource.ASK : SharedReplySource.INVESTIGATE,
        content,
      },
      update: { content },
    });
    return { id: row.id };
  }

  async get(id: string, viewerId?: string | null) {
    const row = await this.prisma.sharedReply.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Shared reply not found');

    if (viewerId) {
      return { id: row.id, content: row.content, locked: false };
    }

    const clipped = clipSharedReply(row.content);
    return { id: row.id, content: clipped.preview, locked: clipped.locked };
  }

  private async ownedReply(userId: string, messageId: string, source: ShareSource) {
    if (source === 'ask') {
      const message = await this.prisma.chatMessage.findFirst({
        where: { id: messageId, role: 'ASSISTANT', thread: { userId } },
        select: { content: true },
      });
      return this.requireContent(message?.content);
    }

    const message = await this.prisma.message.findFirst({
      where: { id: messageId, role: 'ASSISTANT', investigation: { userId } },
      select: { content: true },
    });
    return this.requireContent(message?.content);
  }

  private requireContent(content: string | undefined) {
    const text = content?.trim() ?? '';
    if (!text) throw new NotFoundException('Reply not found');
    if (text.length > CONTENT_MAX) return text.slice(0, CONTENT_MAX);
    return text;
  }
}
