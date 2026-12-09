import { Injectable, NotFoundException } from '@nestjs/common';
import { FeedbackKind, FeedbackStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import type { AdminFeedbackQueryDto, CreateFeedbackDto, PatchFeedbackDto } from './dto/feedback.dto';

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateFeedbackDto) {
    const row = await this.prisma.userFeedback.create({
      data: {
        userId,
        kind: dto.kind as FeedbackKind,
        message: dto.message.trim(),
        rating: dto.rating ?? null,
        context: (dto.context ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    return { success: true, data: row };
  }

  async listMine(userId: string) {
    const items = await this.prisma.userFeedback.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { success: true, data: items };
  }

  async adminList(query: AdminFeedbackQueryDto) {
    const take = Math.min(Math.max(query.take ?? 50, 1), 200);
    const skip = Math.max(query.skip ?? 0, 0);
    const where: Prisma.UserFeedbackWhereInput = {};

    if (query.status && Object.values(FeedbackStatus).includes(query.status as FeedbackStatus)) {
      where.status = query.status as FeedbackStatus;
    }
    if (query.kind && Object.values(FeedbackKind).includes(query.kind as FeedbackKind)) {
      where.kind = query.kind as FeedbackKind;
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { message: { contains: q, mode: 'insensitive' } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
        { user: { username: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.userFeedback.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        include: {
          user: { select: { id: true, email: true, username: true } },
        },
      }),
      this.prisma.userFeedback.count({ where }),
    ]);

    return { success: true, data: { items, total, take, skip } };
  }

  async adminPatch(id: string, dto: PatchFeedbackDto) {
    const existing = await this.prisma.userFeedback.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Feedback not found');
    const row = await this.prisma.userFeedback.update({
      where: { id },
      data: { status: dto.status as FeedbackStatus },
      include: { user: { select: { id: true, email: true, username: true } } },
    });
    return { success: true, data: row };
  }
}
