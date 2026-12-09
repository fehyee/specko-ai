import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvestigationStatus, Prisma } from '@prisma/client';

import { AuthService } from '../auth/auth.service';
import { OpenAiService } from '../ai/openai.service';
import { OrchestratorService } from '../orchestrator/orchestrator.service';
import { BitqueryService } from '../providers/bitquery/bitquery.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { HeliusService } from '../providers/helius/helius.service';
import { LunarCrushService } from '../providers/lunarcrush/lunarcrush.service';
import { NansenService } from '../providers/nansen/nansen.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminOpsService } from './admin-ops.service';
import type {
  AdminCreateFeatureFlagDto,
  AdminFeatureFlagDto,
  AdminPatchUserDto,
  AdminRangeDto,
} from './dto/admin.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ops: AdminOpsService,
    private readonly orchestrator: OrchestratorService,
    private readonly auth: AuthService,
    private readonly openAi: OpenAiService,
    private readonly nansen: NansenService,
    private readonly helius: HeliusService,
    private readonly goplus: GoPlusService,
    private readonly bitquery: BitqueryService,
    private readonly lunarcrush: LunarCrushService,
  ) {}

  private dayStart(daysAgo: number) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return d;
  }

  async overview() {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const since7d = this.dayStart(6);

    const [
      usersTotal,
      usersActive24h,
      investigationsToday,
      investigationsTotal,
      aiToday,
      aiCost,
      failedInvestigations,
      errorLogs,
      queueStats,
      providerMatrix,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({
        where: { lastActiveAt: { gte: since24h } },
      }),
      this.prisma.investigation.count({
        where: { createdAt: { gte: this.dayStart(0) } },
      }),
      this.prisma.investigation.count(),
      this.prisma.aiUsageEvent.count({
        where: { createdAt: { gte: this.dayStart(0) } },
      }),
      this.prisma.aiUsageEvent.aggregate({
        where: { createdAt: { gte: this.dayStart(0) } },
        _sum: { costUsd: true },
      }),
      this.prisma.investigation.count({
        where: { status: InvestigationStatus.FAILED, createdAt: { gte: since24h } },
      }),
      this.prisma.appLog.count({
        where: { level: { in: ['ERROR', 'CRITICAL'] }, createdAt: { gte: since24h } },
      }),
      this.ops.queueStats(),
      this.providersStatus(false),
    ]);

    const invSeries = await this.seriesCount('investigations', since7d);
    const aiSeries = await this.seriesAi(since7d);

    const completed = await this.prisma.investigation.findMany({
      where: { status: InvestigationStatus.COMPLETED, updatedAt: { gte: since7d } },
      select: { createdAt: true, updatedAt: true },
      take: 500,
    });
    const avgMs =
      completed.length === 0
        ? null
        : completed.reduce((sum, row) => sum + (row.updatedAt.getTime() - row.createdAt.getTime()), 0) /
          completed.length;

    return {
      success: true as const,
      data: {
        widgets: {
          usersTotal,
          usersActive24h,
          investigationsToday,
          investigationsTotal,
          aiRequestsToday: aiToday,
          aiCostTodayUsd: aiCost._sum.costUsd ?? 0,
          failedInvestigations24h: failedInvestigations,
          systemErrors24h: errorLogs,
          avgInvestigationMs: avgMs,
          providerHealthy: providerMatrix.filter((p) => p.configured && p.ok).length,
          providerTotal: providerMatrix.length,
        },
        queues: queueStats,
        series: {
          investigations: invSeries,
          aiCost: aiSeries,
        },
        providers: providerMatrix,
      },
    };
  }

  private async seriesCount(table: 'investigations' | 'users', since: Date) {
    if (table === 'investigations') {
      const rows = await this.prisma.investigation.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      });
      return this.bucketByDay(rows.map((r) => r.createdAt), since);
    }
    const rows = await this.prisma.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
    });
    return this.bucketByDay(rows.map((r) => r.createdAt), since);
  }

  private async seriesAi(since: Date) {
    const rows = await this.prisma.aiUsageEvent.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true, costUsd: true, totalTokens: true },
    });
    const map = new Map<string, { cost: number; tokens: number; count: number }>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      map.set(d.toISOString().slice(0, 10), { cost: 0, tokens: 0, count: 0 });
    }
    for (const row of rows) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = map.get(key) ?? { cost: 0, tokens: 0, count: 0 };
      bucket.cost += row.costUsd ?? 0;
      bucket.tokens += row.totalTokens;
      bucket.count += 1;
      map.set(key, bucket);
    }
    return [...map.entries()].map(([date, v]) => ({ date, ...v }));
  }

  private bucketByDay(dates: Date[], since: Date) {
    const map = new Map<string, number>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      map.set(d.toISOString().slice(0, 10), 0);
    }
    for (const date of dates) {
      const key = date.toISOString().slice(0, 10);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].map(([date, count]) => ({ date, count }));
  }

  async listUsers(input: { q?: string; take?: number; skip?: number }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const q = input.q?.trim();
    const where: Prisma.UserWhereInput = q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { username: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        select: {
          id: true,
          email: true,
          username: true,
          role: true,
          adminTier: true,
          status: true,
          emailVerified: true,
          lastActiveAt: true,
          createdAt: true,
          _count: { select: { investigations: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      success: true as const,
      data: {
        items: items.map((u) => ({
          ...u,
          investigationCount: u._count.investigations,
          _count: undefined,
        })),
        total,
        take,
        skip,
      },
    };
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        username: true,
        avatar: true,
        role: true,
        adminTier: true,
        status: true,
        emailVerified: true,
        lastActiveAt: true,
        createdAt: true,
        updatedAt: true,
        investigations: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            createdAt: true,
          },
        },
        watchlists: {
          include: { _count: { select: { items: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const ai = await this.prisma.aiUsageEvent.aggregate({
      where: { userId: id },
      _count: true,
      _sum: { costUsd: true, totalTokens: true },
    });

    return {
      success: true as const,
      data: {
        ...user,
        aiUsage: {
          requests: ai._count,
          costUsd: ai._sum.costUsd ?? 0,
          tokens: ai._sum.totalTokens ?? 0,
        },
      },
    };
  }

  async patchUser(actorId: string, id: string, dto: AdminPatchUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');

    if (dto.role === 'USER' && existing.role === 'ADMIN' && existing.id === actorId) {
      throw new BadRequestException('Cannot demote your own admin account');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        role: dto.role,
        adminTier:
          dto.role === 'USER'
            ? null
            : dto.adminTier === undefined
              ? undefined
              : dto.adminTier,
        status: dto.status,
      },
    });

    await this.ops.audit({
      actorUserId: actorId,
      action: 'user.patch',
      targetType: 'user',
      targetId: id,
      meta: dto as Record<string, unknown>,
    });

    return { success: true as const, data: updated };
  }

  async deleteUser(actorId: string, id: string) {
    if (actorId === id) {
      throw new BadRequestException('Cannot delete your own account');
    }
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');
    await this.prisma.user.delete({ where: { id } });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'user.delete',
      targetType: 'user',
      targetId: id,
      meta: { email: existing.email },
    });
    return { success: true as const, data: { deleted: true } };
  }

  async resetUserPassword(actorId: string, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    await this.auth.forgotPassword({ email: user.email });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'user.reset_password',
      targetType: 'user',
      targetId: id,
    });
    return {
      success: true as const,
      data: { sent: true, message: 'Password reset email queued if account exists.' },
    };
  }

  async listInvestigations(input: {
    q?: string;
    status?: string;
    type?: string;
    userId?: string;
    take?: number;
    skip?: number;
  }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const where: Prisma.InvestigationWhereInput = {};
    if (input.status) where.status = input.status as InvestigationStatus;
    if (input.type) where.type = input.type as never;
    if (input.userId) where.userId = input.userId;
    if (input.q?.trim()) {
      where.OR = [
        { title: { contains: input.q.trim(), mode: 'insensitive' } },
        { query: { contains: input.q.trim(), mode: 'insensitive' } },
        { target: { contains: input.q.trim(), mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.investigation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        include: {
          user: { select: { id: true, email: true, username: true } },
          _count: { select: { evidence: true, findings: true, reports: true } },
        },
      }),
      this.prisma.investigation.count({ where }),
    ]);

    return { success: true as const, data: { items, total, take, skip } };
  }

  async inspectInvestigation(id: string) {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, username: true } },
        messages: { orderBy: { createdAt: 'asc' } },
        evidence: { orderBy: { createdAt: 'asc' } },
        findings: { orderBy: { createdAt: 'asc' } },
        reports: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!investigation) throw new NotFoundException('Investigation not found');

    const aiUsage = await this.prisma.aiUsageEvent.findMany({
      where: { investigationId: id },
      orderBy: { createdAt: 'asc' },
    });

    return {
      success: true as const,
      data: {
        investigation,
        aiUsage,
        timeline: [
          ...investigation.messages.map((m) => ({
            at: m.createdAt,
            kind: 'message' as const,
            label: m.role,
            id: m.id,
          })),
          ...investigation.evidence.map((e) => ({
            at: e.createdAt,
            kind: 'evidence' as const,
            label: `${e.provider}:${e.type}`,
            id: e.id,
          })),
          ...aiUsage.map((a) => ({
            at: a.createdAt,
            kind: 'ai' as const,
            label: `${a.job}/${a.model}`,
            id: a.id,
          })),
        ].sort((a, b) => a.at.getTime() - b.at.getTime()),
      },
    };
  }

  async retryInvestigation(actorId: string, id: string) {
    const inv = await this.prisma.investigation.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Investigation not found');

    await this.ops.enqueue('investigation', 'retry', { investigationId: id });
    // Fire-and-forget orchestrator re-run
    void this.orchestrator.runInvestigation(id).catch(async (error) => {
      await this.ops.writeAppLog({
        level: 'ERROR',
        category: 'investigation',
        message: `Retry failed: ${error instanceof Error ? error.message : 'unknown'}`,
        investigationId: id,
      });
    });

    await this.ops.audit({
      actorUserId: actorId,
      action: 'investigation.retry',
      targetType: 'investigation',
      targetId: id,
    });

    return { success: true as const, data: { queued: true } };
  }

  async deleteInvestigation(actorId: string, id: string) {
    const inv = await this.prisma.investigation.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Investigation not found');
    await this.prisma.investigation.delete({ where: { id } });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'investigation.delete',
      targetType: 'investigation',
      targetId: id,
    });
    return { success: true as const, data: { deleted: true } };
  }

  async aiUsage(input: { take?: number; skip?: number; days?: number }) {
    const days = input.days ?? 30;
    const since = this.dayStart(days - 1);
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);

    const [agg, byModel, items, total] = await Promise.all([
      this.prisma.aiUsageEvent.aggregate({
        where: { createdAt: { gte: since } },
        _count: true,
        _sum: { costUsd: true, totalTokens: true, promptTokens: true, completionTokens: true },
        _avg: { latencyMs: true },
      }),
      this.prisma.aiUsageEvent.groupBy({
        by: ['model', 'tier'],
        where: { createdAt: { gte: since } },
        _count: true,
        _sum: { costUsd: true, totalTokens: true },
      }),
      this.prisma.aiUsageEvent.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      this.prisma.aiUsageEvent.count({ where: { createdAt: { gte: since } } }),
    ]);

    return {
      success: true as const,
      data: {
        metrics: {
          requests: agg._count,
          costUsd: agg._sum.costUsd ?? 0,
          tokens: agg._sum.totalTokens ?? 0,
          promptTokens: agg._sum.promptTokens ?? 0,
          completionTokens: agg._sum.completionTokens ?? 0,
          avgLatencyMs: agg._avg.latencyMs ?? null,
        },
        byModel,
        items,
        total,
        take,
        skip,
      },
    };
  }

  async providersStatus(probe = true) {
    const defs = [
      {
        id: 'openai',
        name: 'OpenAI',
        configured: this.openAi.isConfigured(),
        env: 'OPENAI_API_KEY',
      },
      {
        id: 'nansen',
        name: 'Nansen',
        configured: this.nansen.isConfigured?.() ?? Boolean(process.env.NANSEN_API_KEY?.trim()),
        env: 'NANSEN_API_KEY',
      },
      {
        id: 'helius',
        name: 'Helius',
        configured: Boolean(process.env.HELIUS_API_KEY?.trim()),
        env: 'HELIUS_API_KEY',
      },
      {
        id: 'goplus',
        name: 'GoPlus',
        configured: this.goplus.isConfigured?.() ?? Boolean(process.env.GOPLUS_API_KEY?.trim()),
        env: 'GOPLUS_API_KEY',
      },
      {
        id: 'bitquery',
        name: 'Bitquery',
        configured:
          this.bitquery.isConfigured?.() ?? Boolean(process.env.BITQUERY_API_KEY?.trim()),
        env: 'BITQUERY_API_KEY',
      },
      {
        id: 'lunarcrush',
        name: 'LunarCrush',
        configured:
          this.lunarcrush.isConfigured?.() ?? Boolean(process.env.LUNARCRUSH_API_KEY?.trim()),
        env: 'LUNARCRUSH_API_KEY / LUNARCRUSH_API_KEYS',
      },
      {
        id: 'bubblemaps',
        name: 'Bubblemaps',
        configured: Boolean(process.env.NEXT_PUBLIC_BUBBLEMAPS_PARTNER_ID?.trim() || process.env.BUBBLEMAPS_PARTNER_ID?.trim()),
        env: 'BUBBLEMAPS_PARTNER_ID',
      },
      {
        id: 'alchemy',
        name: 'Alchemy',
        configured: Boolean(process.env.ALCHEMY_API_KEY?.trim()),
        env: 'ALCHEMY_API_KEY',
      },
    ];

    const results = [];
    for (const def of defs) {
      let ok = def.configured;
      let latencyMs: number | null = null;
      let error: string | null = null;
      if (probe && def.configured && def.id === 'openai') {
        const started = Date.now();
        try {
          ok = this.openAi.isConfigured();
          latencyMs = Date.now() - started;
        } catch (e) {
          ok = false;
          error = e instanceof Error ? e.message : 'probe failed';
          latencyMs = Date.now() - started;
        }
      }
      results.push({
        ...def,
        ok,
        latencyMs,
        error,
        keyConfigured: def.configured,
      });
    }
    return results;
  }

  async listProviders() {
    const providers = await this.providersStatus(true);
    const recentErrors = await this.prisma.appLog.findMany({
      where: { category: 'provider', level: { in: ['ERROR', 'CRITICAL'] } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return { success: true as const, data: { providers, recentErrors } };
  }

  async testProvider(actorId: string, id: string) {
    const started = Date.now();
    let ok = false;
    let detail = '';
    try {
      switch (id) {
        case 'openai':
          ok = this.openAi.isConfigured();
          detail = ok ? 'API key present' : 'OPENAI_API_KEY missing';
          break;
        case 'nansen':
          ok = this.nansen.isConfigured?.() ?? Boolean(process.env.NANSEN_API_KEY?.trim());
          detail = ok ? 'API key present' : 'NANSEN_API_KEY missing';
          break;
        case 'helius':
          ok = Boolean(process.env.HELIUS_API_KEY?.trim());
          detail = ok ? 'API key present' : 'HELIUS_API_KEY missing';
          break;
        default:
          ok = Boolean(
            process.env[`${id.toUpperCase()}_API_KEY`]?.trim() ||
              process.env[`${id.toUpperCase()}_PARTNER_ID`]?.trim(),
          );
          detail = ok ? 'Env configured' : 'Env missing';
      }
    } catch (e) {
      ok = false;
      detail = e instanceof Error ? e.message : 'failed';
    }

    const latencyMs = Date.now() - started;
    await this.ops.writeAppLog({
      level: ok ? 'INFO' : 'ERROR',
      category: 'provider',
      message: `Probe ${id}: ${detail}`,
      provider: id,
      meta: { latencyMs, ok },
    });
    if (!ok) {
      await this.ops.notify({
        kind: 'provider_offline',
        title: `${id} probe failed`,
        body: detail,
        severity: 'warning',
      });
    }
    await this.ops.audit({
      actorUserId: actorId,
      action: 'provider.test',
      targetType: 'provider',
      targetId: id,
      meta: { ok, detail, latencyMs },
    });

    return { success: true as const, data: { id, ok, detail, latencyMs } };
  }

  async analytics(dto: AdminRangeDto) {
    const days = dto.days ?? 30;
    const since = this.dayStart(days - 1);
    const [users, investigations, ai] = await Promise.all([
      this.prisma.user.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      this.prisma.investigation.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, status: true },
      }),
      this.prisma.aiUsageEvent.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, costUsd: true, totalTokens: true },
      }),
    ]);

    const dayKeys: string[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      dayKeys.push(d.toISOString().slice(0, 10));
    }

    const userGrowth = dayKeys.map((date) => ({
      date,
      count: users.filter((u) => u.createdAt.toISOString().slice(0, 10) === date).length,
    }));
    const invVolume = dayKeys.map((date) => ({
      date,
      count: investigations.filter((u) => u.createdAt.toISOString().slice(0, 10) === date).length,
    }));
    const aiVolume = dayKeys.map((date) => {
      const rows = ai.filter((u) => u.createdAt.toISOString().slice(0, 10) === date);
      return {
        date,
        count: rows.length,
        costUsd: rows.reduce((s, r) => s + (r.costUsd ?? 0), 0),
        tokens: rows.reduce((s, r) => s + r.totalTokens, 0),
      };
    });

    return {
      success: true as const,
      data: {
        days,
        userGrowth,
        investigationVolume: invVolume,
        aiUsage: aiVolume,
        totals: {
          users: users.length,
          investigations: investigations.length,
          aiRequests: ai.length,
          aiCostUsd: ai.reduce((s, r) => s + (r.costUsd ?? 0), 0),
        },
      },
    };
  }

  async listLogs(input: {
    level?: string;
    category?: string;
    provider?: string;
    q?: string;
    take?: number;
    skip?: number;
  }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const where: Prisma.AppLogWhereInput = {};
    if (input.level) where.level = input.level as never;
    if (input.category) where.category = input.category;
    if (input.provider) where.provider = input.provider;
    if (input.q?.trim()) {
      where.message = { contains: input.q.trim(), mode: 'insensitive' };
    }
    const [items, total] = await Promise.all([
      this.prisma.appLog.findMany({ where, orderBy: { createdAt: 'desc' }, take, skip }),
      this.prisma.appLog.count({ where }),
    ]);
    return { success: true as const, data: { items, total, take, skip } };
  }

  async listFlags() {
    const items = await this.prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
    return { success: true as const, data: { items } };
  }

  async createFlag(actorId: string, dto: AdminCreateFeatureFlagDto) {
    const item = await this.prisma.featureFlag.create({
      data: {
        key: dto.key.trim(),
        description: dto.description,
        enabled: dto.enabled ?? false,
        rolloutPercent: dto.rolloutPercent ?? 100,
        internalOnly: dto.internalOnly ?? false,
      },
    });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'feature_flag.create',
      targetType: 'feature_flag',
      targetId: item.id,
      meta: { key: item.key },
    });
    return { success: true as const, data: item };
  }

  async patchFlag(actorId: string, id: string, dto: AdminFeatureFlagDto) {
    const item = await this.prisma.featureFlag.update({
      where: { id },
      data: {
        description: dto.description,
        enabled: dto.enabled,
        rolloutPercent: dto.rolloutPercent,
        internalOnly: dto.internalOnly,
      },
    });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'feature_flag.patch',
      targetType: 'feature_flag',
      targetId: id,
      meta: dto as Record<string, unknown>,
    });
    return { success: true as const, data: item };
  }

  async listSettings() {
    const items = await this.prisma.platformSetting.findMany({ orderBy: { key: 'asc' } });
    return { success: true as const, data: { items } };
  }

  async patchSetting(actorId: string, key: string, value: Record<string, unknown>) {
    if (!key.trim()) throw new BadRequestException('key required');
    // Never accept raw API keys through settings
    const blocked = ['apiKey', 'api_key', 'secret', 'password', 'token'];
    const flat = JSON.stringify(value).toLowerCase();
    if (blocked.some((b) => flat.includes(`"${b}"`))) {
      throw new ForbiddenException('Secrets must not be stored in platform settings');
    }
    const item = await this.prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue },
      update: { value: value as Prisma.InputJsonValue },
    });
    await this.ops.audit({
      actorUserId: actorId,
      action: 'settings.patch',
      targetType: 'platform_setting',
      targetId: key,
    });
    return { success: true as const, data: item };
  }

  async listNotifications(input: { take?: number; skip?: number }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const [items, total] = await Promise.all([
      this.prisma.systemNotification.findMany({
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      this.prisma.systemNotification.count(),
    ]);
    return { success: true as const, data: { items, total, take, skip } };
  }

  async markNotificationRead(id: string) {
    const item = await this.prisma.systemNotification.update({
      where: { id },
      data: { readAt: new Date() },
    });
    return { success: true as const, data: item };
  }

  async listAudit(input: { take?: number; skip?: number }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        include: { actor: { select: { id: true, email: true } } },
      }),
      this.prisma.auditLog.count(),
    ]);
    return { success: true as const, data: { items, total, take, skip } };
  }

  async queues() {
    const stats = await this.ops.queueStats();
    return {
      success: true as const,
      data: { stats, bullEnabled: this.ops.isBullEnabled() },
    };
  }

  async listJobs(input: { queue?: string; take?: number; skip?: number }) {
    const data = await this.ops.listJobs(input);
    return { success: true as const, data };
  }

  async retryJob(actorId: string, id: string) {
    const job = await this.ops.retryJob(id);
    await this.ops.audit({
      actorUserId: actorId,
      action: 'job.retry',
      targetType: 'job_run',
      targetId: id,
    });
    return { success: true as const, data: job };
  }

  async cancelJob(actorId: string, id: string) {
    const job = await this.ops.cancelJob(id);
    await this.ops.audit({
      actorUserId: actorId,
      action: 'job.cancel',
      targetType: 'job_run',
      targetId: id,
    });
    return { success: true as const, data: job };
  }

  async touchActive(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { lastActiveAt: true },
    });
    if (!user) return;
    if (user.lastActiveAt && Date.now() - user.lastActiveAt.getTime() < 60_000) return;
    await this.prisma.user.update({
      where: { id: userId },
      data: { lastActiveAt: new Date() },
    });
  }
}
