import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  AddWatchlistItemDto,
  CreateWatchlistDto,
  ToggleWatchlistItemDto,
} from './dto/watchlist.dto';

const DEFAULT_LIST_NAME = 'Default';

export function watchlistUniqueKey(kind: string, address?: string, title?: string) {
  const seed = (address || title || 'item').trim().toLowerCase();
  return `${kind.trim().toLowerCase()}:${seed}`;
}

@Injectable()
export class WatchlistsService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureDefaultList(userId: string) {
    const existing = await this.prisma.watchlist.findUnique({
      where: { userId_name: { userId, name: DEFAULT_LIST_NAME } },
    });
    if (existing) return existing;

    return this.prisma.watchlist.create({
      data: { userId, name: DEFAULT_LIST_NAME },
    });
  }

  async list(userId: string) {
    await this.ensureDefaultList(userId);
    return this.prisma.watchlist.findMany({
      where: { userId },
      orderBy: [{ name: 'asc' }],
      include: {
        _count: { select: { items: true } },
        items: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async listAllItems(userId: string) {
    await this.ensureDefaultList(userId);
    return this.prisma.watchlistItem.findMany({
      where: { watchlist: { userId } },
      orderBy: { createdAt: 'desc' },
      include: {
        watchlist: { select: { id: true, name: true } },
      },
    });
  }

  async getById(userId: string, id: string) {
    const watchlist = await this.prisma.watchlist.findFirst({
      where: { id, userId },
      include: {
        items: { orderBy: { createdAt: 'desc' } },
        _count: { select: { items: true } },
      },
    });
    if (!watchlist) throw new NotFoundException('Watchlist not found');
    return watchlist;
  }

  async create(userId: string, dto: CreateWatchlistDto) {
    const name = dto.name.trim();
    try {
      return await this.prisma.watchlist.create({
        data: { userId, name },
        include: { _count: { select: { items: true } }, items: true },
      });
    } catch {
      throw new ConflictException('A watchlist with that name already exists');
    }
  }

  async remove(userId: string, id: string) {
    const watchlist = await this.getById(userId, id);
    if (watchlist.name === DEFAULT_LIST_NAME) {
      throw new ConflictException('Cannot delete the default watchlist');
    }
    await this.prisma.watchlist.delete({ where: { id: watchlist.id } });
    return { deleted: true };
  }

  async addItem(userId: string, watchlistId: string, dto: AddWatchlistItemDto) {
    await this.getById(userId, watchlistId);
    const uniqueKey = watchlistUniqueKey(dto.kind, dto.address, dto.title);

    try {
      return await this.prisma.watchlistItem.create({
        data: {
          watchlistId,
          uniqueKey,
          kind: dto.kind.trim().toLowerCase(),
          title: dto.title.trim(),
          subtitle: dto.subtitle?.trim() || null,
          address: dto.address?.trim() || null,
          chainId: dto.chainId?.trim() || null,
        },
      });
    } catch {
      throw new ConflictException('Item already on this watchlist');
    }
  }

  async removeItem(userId: string, watchlistId: string, itemId: string) {
    await this.getById(userId, watchlistId);
    const item = await this.prisma.watchlistItem.findFirst({
      where: { id: itemId, watchlistId },
    });
    if (!item) throw new NotFoundException('Watchlist item not found');
    await this.prisma.watchlistItem.delete({ where: { id: item.id } });
    return { deleted: true };
  }

  async toggle(userId: string, dto: ToggleWatchlistItemDto) {
    const list = dto.watchlistId
      ? await this.getById(userId, dto.watchlistId)
      : await this.ensureDefaultList(userId);

    const uniqueKey = watchlistUniqueKey(dto.kind, dto.address, dto.title);
    const existing = await this.prisma.watchlistItem.findUnique({
      where: {
        watchlistId_uniqueKey: { watchlistId: list.id, uniqueKey },
      },
    });

    if (existing) {
      await this.prisma.watchlistItem.delete({ where: { id: existing.id } });
      return { watchlisted: false as const, watchlistId: list.id, item: null };
    }

    const item = await this.prisma.watchlistItem.create({
      data: {
        watchlistId: list.id,
        uniqueKey,
        kind: dto.kind.trim().toLowerCase(),
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        address: dto.address?.trim() || null,
        chainId: dto.chainId?.trim() || null,
      },
    });

    return { watchlisted: true as const, watchlistId: list.id, item };
  }

  async isWatchlisted(
    userId: string,
    kind: string,
    address?: string,
    title?: string,
    watchlistId?: string,
  ) {
    const uniqueKey = watchlistUniqueKey(kind, address, title);
    const item = await this.prisma.watchlistItem.findFirst({
      where: {
        uniqueKey,
        watchlist: {
          userId,
          ...(watchlistId ? { id: watchlistId } : {}),
        },
      },
      select: { id: true, watchlistId: true },
    });
    return { watchlisted: Boolean(item), itemId: item?.id ?? null, watchlistId: item?.watchlistId ?? null };
  }

  async countItems(userId: string) {
    await this.ensureDefaultList(userId);
    return this.prisma.watchlistItem.count({
      where: { watchlist: { userId } },
    });
  }
}
