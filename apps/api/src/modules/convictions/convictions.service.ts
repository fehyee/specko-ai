import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConvictionStatus, ExecutionOrder, ExecutionOrderKind, ExecutionOrderStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { TradeService } from '../trade/trade.service';
import { isCashMint, rawAmountToUi } from '../trade/trade-fill-meta';
import { resolveTokenMeta } from '../trade/token-amount';
import { newConvictionSlug, signConviction } from './conviction-crypto';
import {
  normalizeDisclosure,
  publicAppOrigin,
  toPublicDto,
} from './conviction-public';
import type {
  CallableFillDto,
  ConvictionDisclosure,
  ConvictionHoldingView,
  ConvictionLeaderboardDto,
  OwnerConvictionDto,
  PublicConvictionDto,
} from './conviction.types';
import type { CreateConvictionDto, PatchConvictionDto } from './dto/conviction.dto';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PUBLIC_RATE_LIMIT = 60;
const PUBLIC_RATE_WINDOW_MS = 60_000;

type LivePositionRow = {
  mint: string;
  qty: number;
  costUsd: number | null;
  unrealizedPct: number | null;
};

type LivePositionsSnapshot = {
  positions: LivePositionRow[];
};

type FillMeta = {
  inputMint?: string;
  outputMint?: string;
  costUsd?: number | null;
  side?: string;
};

function mintKey(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  return raw.startsWith('0x') ? raw.toLowerCase() : raw;
}

function chainAliases(chain: string): string[] {
  const c = chain.toLowerCase();
  if (c === 'sol' || c === 'solana') return ['sol', 'solana'];
  return [c];
}

function canonicalChain(chain: string): string {
  const c = chain.toLowerCase();
  return c === 'solana' ? 'sol' : c;
}

function fillMeta(order: Pick<ExecutionOrder, 'feeBreakdown'>): FillMeta {
  return (order.feeBreakdown ?? {}) as FillMeta;
}

function boughtMint(order: ExecutionOrder): string {
  const meta = fillMeta(order);
  const output = String(meta.outputMint ?? order.quoteToken ?? '').trim();
  const input = String(meta.inputMint ?? order.baseToken ?? '').trim();
  if (output && !isCashMint(output)) return output;
  if (input && !isCashMint(input) && (meta.side === 'buy' || order.side === 'buy')) return input;
  return output || input;
}

function isSicBuyOfToken(order: ExecutionOrder, tokenMint: string): boolean {
  const target = mintKey(tokenMint);
  if (!target) return false;
  const meta = fillMeta(order);
  const input = String(meta.inputMint ?? order.baseToken ?? '');
  const output = String(meta.outputMint ?? order.quoteToken ?? '');
  const side =
    meta.side ||
    order.side ||
    (isCashMint(input) && !isCashMint(output)
      ? 'buy'
      : !isCashMint(input) && isCashMint(output)
        ? 'sell'
        : 'swap');
  if (side === 'sell') return false;
  return mintKey(output) === target;
}

function costFromFill(order: ExecutionOrder): number | null {
  const usd = fillMeta(order).costUsd;
  if (usd == null || !Number.isFinite(Number(usd))) return null;
  return Number(usd);
}

@Injectable()
export class ConvictionsService {
  private readonly logger = new Logger(ConvictionsService.name);
  private readonly publicHits = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly trade: TradeService,
    private readonly dextools: DexToolsService,
  ) {}

  assertPublicRateLimit(ip: string) {
    const now = Date.now();
    const key = ip || 'unknown';
    const recent = (this.publicHits.get(key) ?? []).filter((t) => now - t < PUBLIC_RATE_WINDOW_MS);
    if (recent.length >= PUBLIC_RATE_LIMIT) {
      throw new HttpException(
        'Too many conviction lookups. Try again in a minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.publicHits.set(key, recent);
  }

  async findActiveByOrder(userId: string, executionOrderId: string) {
    return this.prisma.conviction.findFirst({
      where: {
        userId,
        executionOrderId,
        status: { not: ConvictionStatus.REVOKED },
      },
    });
  }

  async listCallableFills(userId: string, take = 15): Promise<CallableFillDto[]> {
    const fills = await this.prisma.executionOrder.findMany({
      where: {
        userId,
        status: ExecutionOrderStatus.FILLED,
        kind: {
          in: [
            ExecutionOrderKind.MARKET,
            ExecutionOrderKind.COPY_MIRROR,
            ExecutionOrderKind.STRATEGY,
          ],
        },
      },
      orderBy: { filledAt: 'desc' },
      take: 60,
    });
    const ids = fills.map((f) => f.id);
    const called = ids.length
      ? await this.prisma.conviction.findMany({
          where: {
            userId,
            executionOrderId: { in: ids },
            status: { not: ConvictionStatus.REVOKED },
          },
          select: { executionOrderId: true, publicSlug: true },
        })
      : [];
    const calledMap = new Map(
      called
        .filter((row) => row.executionOrderId)
        .map((row) => [row.executionOrderId as string, row.publicSlug]),
    );

    const out: CallableFillDto[] = [];
    for (const fill of fills) {
      const tokenMint = mintKey(boughtMint(fill));
      if (!tokenMint || isCashMint(tokenMint) || !isSicBuyOfToken(fill, tokenMint)) continue;
      const slug = calledMap.get(fill.id) ?? null;
      out.push({
        id: fill.id,
        chain: canonicalChain(fill.chain),
        tokenMint,
        tokenSymbol: resolveTokenMeta(tokenMint, fill.chain).symbol,
        costUsd: costFromFill(fill),
        filledAt: (fill.filledAt ?? fill.createdAt).toISOString(),
        alreadyCalled: Boolean(slug),
        convictionSlug: slug,
      });
      if (out.length >= take) break;
    }
    return out;
  }

  async listLeaderboard(): Promise<ConvictionLeaderboardDto> {
    const rows = await this.prisma.conviction.findMany({
      where: { status: { not: ConvictionStatus.REVOKED } },
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: { user: { select: { username: true, role: true } } },
    });

    const positionCache = new Map<string, Promise<LivePositionsSnapshot | null>>();
    const marketCache = new Map<string, Promise<{ priceUsd: number | null; marketCapUsd: number | null }>>();
    const cards = await mapPool(rows, 4, (row) => this.toLeaderboardCard(row, positionCache, marketCache));

    const calls = [...cards]
      .sort((a, b) => {
        if (a.pnlPct == null && b.pnlPct == null) {
          return Date.parse(b.calledAt) - Date.parse(a.calledAt);
        }
        if (a.pnlPct == null) return 1;
        if (b.pnlPct == null) return -1;
        if (b.pnlPct !== a.pnlPct) return b.pnlPct - a.pnlPct;
        return Date.parse(b.calledAt) - Date.parse(a.calledAt);
      })
      .map((card, index) => ({ ...card, rank: index + 1 }));

    const byHandle = new Map<
      string,
      { calls: number; pnls: number[]; bestPnlPct: number | null; bestSymbol: string | null }
    >();
    for (const call of calls) {
      const current = byHandle.get(call.handle) ?? {
        calls: 0,
        pnls: [],
        bestPnlPct: null,
        bestSymbol: null,
      };
      current.calls += 1;
      if (call.pnlPct != null && Number.isFinite(call.pnlPct)) {
        current.pnls.push(call.pnlPct);
        if (current.bestPnlPct == null || call.pnlPct > current.bestPnlPct) {
          current.bestPnlPct = call.pnlPct;
          current.bestSymbol = call.token.symbol;
        }
      } else if (!current.bestSymbol) {
        current.bestSymbol = call.token.symbol;
      }
      byHandle.set(call.handle, current);
    }

    const callers = [...byHandle.entries()]
      .map(([handle, stats]) => ({
        handle,
        calls: stats.calls,
        bestPnlPct: stats.bestPnlPct,
        avgPnlPct:
          stats.pnls.length > 0
            ? Number((stats.pnls.reduce((sum, value) => sum + value, 0) / stats.pnls.length).toFixed(1))
            : null,
        bestSymbol: stats.bestSymbol,
      }))
      .sort((a, b) => {
        if (a.bestPnlPct == null && b.bestPnlPct == null) return b.calls - a.calls || a.handle.localeCompare(b.handle);
        if (a.bestPnlPct == null) return 1;
        if (b.bestPnlPct == null) return -1;
        if (b.bestPnlPct !== a.bestPnlPct) return b.bestPnlPct - a.bestPnlPct;
        return b.calls - a.calls || a.handle.localeCompare(b.handle);
      })
      .map((row, index) => ({ ...row, rank: index + 1 }));

    return { callers, calls };
  }

  async listMine(userId: string): Promise<OwnerConvictionDto[]> {
    const rows = await this.prisma.conviction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const out: OwnerConvictionDto[] = [];
    for (const row of rows) {
      out.push(await this.toOwnerDto(row));
    }
    return out;
  }

  async create(userId: string, role: string, dto: CreateConvictionDto): Promise<OwnerConvictionDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    const handle = user?.username?.trim() ?? '';
    if (!handle) {
      throw new BadRequestException('Set a username in Settings before publishing a Conviction.');
    }

    const chain = canonicalChain(dto.chain);
    const source = await this.resolveBuySource(userId, {
      chain,
      tokenMint: dto.tokenMint,
      executionOrderId: dto.executionOrderId,
    });
    if (source.executionOrderId) {
      const existing = await this.findActiveByOrder(userId, source.executionOrderId);
      if (existing) {
        throw new BadRequestException(
          'This fill already has an active call-out. Revoke it first or share the existing card.',
        );
      }
    }

    const tokenMint = source.tokenMint;
    const tokenSymbol =
      dto.tokenSymbol?.trim() ||
      source.tokenSymbol ||
      resolveTokenMeta(tokenMint, chain).symbol;
    const tokenName = dto.tokenName?.trim() || source.tokenName || null;
    const disclosure = normalizeDisclosure(dto.disclosure);
    const slug = newConvictionSlug();
    const boughtAt = source.boughtAt;
    const { payloadHash, signature } = signConviction({
      slug,
      handle,
      chain,
      tokenMint,
      tokenSymbol,
      boughtAt: boughtAt.toISOString(),
      costUsd: source.costUsd,
      disclosure,
    });

    const row = await this.prisma.conviction.create({
      data: {
        publicSlug: slug,
        userId,
        executionOrderId: source.executionOrderId,
        chain,
        tokenMint,
        tokenSymbol,
        tokenName,
        boughtAt,
        costUsd: source.costUsd,
        disclosure: disclosure as unknown as Prisma.InputJsonValue,
        status: ConvictionStatus.ACTIVE,
        payloadHash,
        signature,
      },
    });

    // Live overlay may immediately mark EXITED if they already sold.
    return this.toOwnerDto(row, role);
  }

  async patch(userId: string, id: string, dto: PatchConvictionDto): Promise<OwnerConvictionDto> {
    const existing = await this.prisma.conviction.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Conviction not found.');

    if (existing.status === ConvictionStatus.REVOKED && dto.status !== 'REVOKED') {
      throw new ForbiddenException('Revoked convictions cannot be restored.');
    }

    const currentDisclosure = normalizeDisclosure(existing.disclosure as ConvictionDisclosure);
    const nextDisclosure = dto.disclosure
      ? normalizeDisclosure({ ...currentDisclosure, ...dto.disclosure })
      : currentDisclosure;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    const handle = user?.username?.trim() || 'sic-trader';
    const { payloadHash, signature } = signConviction({
      slug: existing.publicSlug,
      handle,
      chain: existing.chain,
      tokenMint: existing.tokenMint,
      tokenSymbol: existing.tokenSymbol,
      boughtAt: existing.boughtAt.toISOString(),
      costUsd: existing.costUsd,
      disclosure: nextDisclosure,
    });

    const row = await this.prisma.conviction.update({
      where: { id: existing.id },
      data: {
        disclosure: nextDisclosure as unknown as Prisma.InputJsonValue,
        payloadHash,
        signature,
        ...(dto.status === 'REVOKED' ? { status: ConvictionStatus.REVOKED } : {}),
      },
    });
    return this.toOwnerDto(row);
  }

  async getPublicBySlug(slug: string): Promise<PublicConvictionDto> {
    const row = await this.prisma.conviction.findUnique({
      where: { publicSlug: slug },
    });
    if (!row || row.status === ConvictionStatus.REVOKED) {
      throw new NotFoundException('Conviction not found.');
    }
    return this.toPublic(row);
  }

  async getMineById(userId: string, id: string): Promise<OwnerConvictionDto> {
    const row = await this.prisma.conviction.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Conviction not found.');
    return this.toOwnerDto(row);
  }

  private async toOwnerDto(
    row: {
      id: string;
      publicSlug: string;
      userId: string;
      chain: string;
      tokenMint: string;
      tokenSymbol: string;
      tokenName: string | null;
      boughtAt: Date;
      createdAt: Date;
      costUsd: number | null;
      disclosure: Prisma.JsonValue;
      status: ConvictionStatus;
      payloadHash: string;
    },
    role = 'USER',
  ): Promise<OwnerConvictionDto> {
    if (row.status === ConvictionStatus.REVOKED) {
      const disclosure = normalizeDisclosure(row.disclosure as ConvictionDisclosure);
      const user = await this.prisma.user.findUnique({
        where: { id: row.userId },
        select: { username: true },
      });
      const handle = user?.username?.trim() || 'sic-trader';
      const publicCard = toPublicDto({
        slug: row.publicSlug,
        handle,
        chain: row.chain,
        tokenMint: row.tokenMint,
        tokenSymbol: row.tokenSymbol,
        tokenName: row.tokenName,
        boughtAt: row.boughtAt,
        calledAt: row.createdAt,
        costUsd: row.costUsd,
        disclosure,
        holding: null,
        pnlPct: null,
        priceUsd: null,
        marketCapUsd: null,
        payloadHash: row.payloadHash,
        status: 'EXITED',
      });
      return {
        ...publicCard,
        id: row.id,
        publicUrl: `${publicAppOrigin()}/c/${row.publicSlug}`,
        disclosure,
        revoked: true,
        status: 'EXITED',
        holding: null,
      };
    }

    const publicCard = await this.toPublic(row, role);
    return {
      ...publicCard,
      id: row.id,
      publicUrl: `${publicAppOrigin()}/c/${row.publicSlug}`,
      disclosure: normalizeDisclosure(row.disclosure as ConvictionDisclosure),
      revoked: false,
    };
  }

  private async toPublic(
    row: {
      id: string;
      publicSlug: string;
      userId: string;
      chain: string;
      tokenMint: string;
      tokenSymbol: string;
      tokenName: string | null;
      boughtAt: Date;
      createdAt: Date;
      costUsd: number | null;
      disclosure: Prisma.JsonValue;
      status: ConvictionStatus;
      payloadHash: string;
    },
    role = 'USER',
  ): Promise<PublicConvictionDto> {
    const disclosure = normalizeDisclosure(row.disclosure as ConvictionDisclosure);
    const user = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: { username: true, role: true },
    });
    const handle = user?.username?.trim() || 'sic-trader';
    let status: 'ACTIVE' | 'EXITED' = row.status === ConvictionStatus.EXITED ? 'EXITED' : 'ACTIVE';
    let holding: ConvictionHoldingView = status === 'EXITED' ? 'exited' : 'holding';
    let pnlPct: number | null = null;

    if (disclosure.liveStatus && row.status !== ConvictionStatus.REVOKED) {
      const live = await this.liveHolding(row.userId, user?.role ?? role, row.chain, row.tokenMint);
      if (live) {
        holding = live.holding ? 'holding' : 'exited';
        pnlPct = live.pnlPct;
        // Only persist EXITED when fills confirm we no longer hold — never on a
        // single empty wallet snapshot (Helius lag right after a buy).
        if (!live.holding && status === 'ACTIVE' && live.confirmed) {
          await this.prisma.conviction.update({
            where: { id: row.id },
            data: { status: ConvictionStatus.EXITED },
          });
          status = 'EXITED';
        } else if (live.holding && status === 'EXITED') {
          await this.prisma.conviction.update({
            where: { id: row.id },
            data: { status: ConvictionStatus.ACTIVE },
          });
          status = 'ACTIVE';
          holding = 'holding';
        } else if (!live.holding && !live.confirmed && status === 'ACTIVE') {
          // Ambiguous (wallet miss + still long on fills) — keep Still holding.
          holding = 'holding';
        }
      } else if (status === 'EXITED') {
        // Live check unavailable — don't keep showing Exited from a stale DB flag
        // if fill lots still say we're long.
        const lotQty = await this.netFillLotQty(row.userId, row.chain, row.tokenMint);
        if (lotQty > 1e-12) {
          await this.prisma.conviction.update({
            where: { id: row.id },
            data: { status: ConvictionStatus.ACTIVE },
          });
          status = 'ACTIVE';
          holding = 'holding';
        }
      }
    } else {
      holding = 'frozen';
    }

    const market = await this.tokenMarketQuote(row.chain, row.tokenMint);

    return toPublicDto({
      slug: row.publicSlug,
      handle,
      chain: row.chain,
      tokenMint: row.tokenMint,
      tokenSymbol: row.tokenSymbol,
      tokenName: row.tokenName,
      boughtAt: row.boughtAt,
      calledAt: row.createdAt,
      costUsd: row.costUsd,
      disclosure,
      holding,
      pnlPct,
      priceUsd: market.priceUsd,
      marketCapUsd: market.marketCapUsd,
      payloadHash: row.payloadHash,
      status,
    });
  }

  private async tokenMarketQuote(
    chain: string,
    tokenMint: string,
  ): Promise<{ priceUsd: number | null; marketCapUsd: number | null }> {
    try {
      const snap = await this.dextools.getTokenSnapshot(chain, tokenMint);
      const priceUsd =
        snap.priceUsd != null && Number.isFinite(snap.priceUsd) ? snap.priceUsd : null;
      const marketCapUsd =
        snap.marketCap != null && Number.isFinite(snap.marketCap) ? snap.marketCap : null;
      return { priceUsd, marketCapUsd };
    } catch (err) {
      this.logger.debug(
        `Market quote unavailable for ${chain}/${tokenMint.slice(0, 8)}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
      return { priceUsd: null, marketCapUsd: null };
    }
  }

  private async liveHolding(
    userId: string,
    role: string,
    chain: string,
    tokenMint: string,
    positionCache?: Map<string, Promise<LivePositionsSnapshot | null>>,
  ): Promise<{ holding: boolean; pnlPct: number | null; confirmed: boolean } | null> {
    const target = mintKey(tokenMint);
    if (!target) return null;

    // Fill lots first — works even when Trade positions / feature flags fail.
    let lotQty = 0;
    try {
      lotQty = await this.netFillLotQty(userId, chain, target);
    } catch (err) {
      this.logger.debug(
        `Fill-lot holding check failed for ${chain}/${tokenMint.slice(0, 8)}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }

    let walletQty: number | null = null;
    let pnlPct: number | null = null;
    try {
      const snapshot = positionCache
        ? await this.cachedPositions(positionCache, userId, role, chain)
        : ((await this.trade.listPositions(userId, role, chain)) as LivePositionsSnapshot);
      if (snapshot) {
        const row = snapshot.positions.find((p) => mintKey(p.mint) === target);
        walletQty = row && Number.isFinite(row.qty) ? row.qty : null;
        pnlPct =
          row?.unrealizedPct != null && Number.isFinite(row.unrealizedPct) ? row.unrealizedPct : null;
      }
    } catch (err) {
      this.logger.debug(
        `Live wallet holding unavailable for ${chain}/${tokenMint.slice(0, 8)}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }

    if (walletQty != null && walletQty > 0) {
      return { holding: true, pnlPct, confirmed: true };
    }
    if (lotQty > 1e-12) {
      // Still long on SIC fills; wallet snapshot may be lagging or Trade gated.
      return { holding: true, pnlPct, confirmed: false };
    }
    // No remaining fill lot → exited (even if wallet read failed).
    return { holding: false, pnlPct: null, confirmed: true };
  }

  private cachedPositions(
    cache: Map<string, Promise<LivePositionsSnapshot | null>>,
    userId: string,
    role: string,
    chain: string,
  ): Promise<LivePositionsSnapshot | null> {
    const key = `${userId}:${canonicalChain(chain)}`;
    const existing = cache.get(key);
    if (existing) return existing;
    const pending = this.trade
      .listPositions(userId, role, chain)
      .then((snapshot) => snapshot as LivePositionsSnapshot)
      .catch(() => null);
    cache.set(key, pending);
    return pending;
  }

  private async toLeaderboardCard(
    row: {
      id: string;
      publicSlug: string;
      userId: string;
      chain: string;
      tokenMint: string;
      tokenSymbol: string;
      tokenName: string | null;
      boughtAt: Date;
      createdAt: Date;
      costUsd: number | null;
      disclosure: Prisma.JsonValue;
      status: ConvictionStatus;
      payloadHash: string;
      user: { username: string | null; role: string };
    },
    positionCache: Map<string, Promise<LivePositionsSnapshot | null>>,
    marketCache: Map<string, Promise<{ priceUsd: number | null; marketCapUsd: number | null }>>,
  ): Promise<PublicConvictionDto> {
    const disclosure = normalizeDisclosure(row.disclosure as ConvictionDisclosure);
    const handle = row.user.username?.trim() || 'sic-trader';
    let status: 'ACTIVE' | 'EXITED' = row.status === ConvictionStatus.EXITED ? 'EXITED' : 'ACTIVE';
    let holding: ConvictionHoldingView = status === 'EXITED' ? 'exited' : 'holding';
    let pnlPct: number | null = null;

    if (disclosure.liveStatus) {
      const live = await this.liveHolding(
        row.userId,
        row.user.role,
        row.chain,
        row.tokenMint,
        positionCache,
      );
      if (live) {
        holding = live.holding ? 'holding' : 'exited';
        pnlPct = live.pnlPct;
        if (!live.holding && status === 'ACTIVE' && live.confirmed) status = 'EXITED';
        else if (live.holding) {
          status = 'ACTIVE';
          holding = 'holding';
        } else if (!live.confirmed && status === 'ACTIVE') holding = 'holding';
      }
    } else {
      holding = 'frozen';
    }

    const marketKey = `${canonicalChain(row.chain)}:${mintKey(row.tokenMint)}`;
    let marketPending = marketCache.get(marketKey);
    if (!marketPending) {
      marketPending = this.tokenMarketQuote(row.chain, row.tokenMint);
      marketCache.set(marketKey, marketPending);
    }
    const market = await marketPending;

    return toPublicDto({
      slug: row.publicSlug,
      handle,
      chain: row.chain,
      tokenMint: row.tokenMint,
      tokenSymbol: row.tokenSymbol,
      tokenName: row.tokenName,
      boughtAt: row.boughtAt,
      calledAt: row.createdAt,
      costUsd: row.costUsd,
      disclosure,
      holding,
      pnlPct,
      priceUsd: market.priceUsd,
      marketCapUsd: market.marketCapUsd,
      payloadHash: row.payloadHash,
      status,
    });
  }

  /** Net token qty from SIC fills (buys − sells). Used when wallet snapshot is empty. */
  private async netFillLotQty(userId: string, chain: string, tokenMint: string): Promise<number> {
    const target = mintKey(tokenMint);
    if (!target) return 0;
    const aliases = chainAliases(chain);
    const fills = await this.prisma.executionOrder.findMany({
      where: {
        userId,
        chain: { in: aliases },
        status: ExecutionOrderStatus.FILLED,
        kind: { in: [ExecutionOrderKind.MARKET, ExecutionOrderKind.COPY_MIRROR] },
      },
      orderBy: { filledAt: 'asc' },
      take: 500,
    });

    let qty = 0;
    for (const fill of fills) {
      const meta = fillMeta(fill) as FillMeta & {
        inputAmountRaw?: string;
        outputAmountRaw?: string;
        inputUi?: number;
        outputUi?: number;
      };
      const inputMint = String(meta.inputMint ?? fill.baseToken ?? '');
      const outputMint = String(meta.outputMint ?? fill.quoteToken ?? '');
      if (!inputMint || !outputMint) continue;

      const side =
        meta.side ||
        fill.side ||
        (isCashMint(inputMint) && !isCashMint(outputMint)
          ? 'buy'
          : !isCashMint(inputMint) && isCashMint(outputMint)
            ? 'sell'
            : 'swap');

      if (
        (side === 'buy' || (isCashMint(inputMint) && !isCashMint(outputMint))) &&
        mintKey(outputMint) === target
      ) {
        const add =
          typeof meta.outputUi === 'number'
            ? meta.outputUi
            : rawAmountToUi(
                meta.outputAmountRaw ?? fill.amountOut,
                resolveTokenMeta(outputMint, chain).decimals,
              );
        if (add > 0) qty += add;
      } else if (
        (side === 'sell' || (!isCashMint(inputMint) && isCashMint(outputMint))) &&
        mintKey(inputMint) === target
      ) {
        const sub =
          typeof meta.inputUi === 'number'
            ? meta.inputUi
            : rawAmountToUi(
                meta.inputAmountRaw ?? fill.amountIn,
                resolveTokenMeta(inputMint, chain).decimals,
              );
        if (sub > 0) qty = Math.max(0, qty - sub);
      }
    }
    return qty;
  }

  private async resolveBuySource(
    userId: string,
    input: { chain: string; tokenMint?: string; executionOrderId?: string },
  ): Promise<{
    executionOrderId: string | null;
    tokenMint: string;
    tokenSymbol: string | null;
    tokenName: string | null;
    boughtAt: Date;
    costUsd: number | null;
  }> {
    const aliases = chainAliases(input.chain);

    if (input.executionOrderId) {
      const id = input.executionOrderId.trim();
      const order = UUID_RE.test(id)
        ? await this.prisma.executionOrder.findFirst({
            where: { id, userId, status: ExecutionOrderStatus.FILLED },
          })
        : await this.prisma.executionOrder.findFirst({
            where: {
              userId,
              status: ExecutionOrderStatus.FILLED,
              providerOrderId: id,
            },
          });
      if (!order) {
        throw new NotFoundException('No filled Specko buy found for that order.');
      }
      if (!aliases.includes(order.chain.toLowerCase()) && canonicalChain(order.chain) !== input.chain) {
        throw new BadRequestException('Order chain does not match.');
      }
      const tokenMint = mintKey(input.tokenMint) || mintKey(boughtMint(order));
      if (!tokenMint || !isSicBuyOfToken(order, tokenMint)) {
        throw new BadRequestException('That fill is not a Specko buy of this token.');
      }
      return {
        executionOrderId: order.id,
        tokenMint: boughtMint(order) || tokenMint,
        tokenSymbol: resolveTokenMeta(boughtMint(order) || tokenMint, order.chain).symbol,
        tokenName: null,
        boughtAt: order.filledAt ?? order.createdAt,
        costUsd: costFromFill(order),
      };
    }

    const tokenMint = mintKey(input.tokenMint);
    if (!tokenMint) {
      throw new BadRequestException('Provide a token mint or a filled order id.');
    }

    const fills = await this.prisma.executionOrder.findMany({
      where: {
        userId,
        chain: { in: aliases },
        status: ExecutionOrderStatus.FILLED,
      },
      orderBy: { filledAt: 'asc' },
      take: 500,
    });
    const buys = fills.filter((f) => isSicBuyOfToken(f, tokenMint));
    if (buys.length === 0) {
      throw new BadRequestException('Conviction Call-out requires a buy filled through Specko Trade.');
    }

    const first = buys[0]!;
    const last = buys[buys.length - 1]!;
    const costSum = buys.reduce((sum, fill) => {
      const usd = costFromFill(fill);
      return usd != null ? sum + usd : sum;
    }, 0);

    let costUsd: number | null = costSum > 0 ? Number(costSum.toFixed(6)) : costFromFill(last);
    try {
      const live = (await this.trade.listPositions(
        userId,
        'USER',
        input.chain,
      )) as LivePositionsSnapshot;
      const pos = live.positions.find((p) => mintKey(p.mint) === tokenMint);
      if (pos?.costUsd != null && pos.costUsd > 0) costUsd = pos.costUsd;
    } catch {
      /* snapshot from fills is enough */
    }

    return {
      executionOrderId: last.id,
      tokenMint: boughtMint(last) || tokenMint,
      tokenSymbol: resolveTokenMeta(boughtMint(last) || tokenMint, input.chain).symbol,
      tokenName: null,
      boughtAt: first.filledAt ?? first.createdAt,
      costUsd,
    };
  }
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return out;
}
