import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AlertSource, type AlertRule, type Prisma } from '@prisma/client';

import { EmailService } from '../email/email.service';
import { GraphService } from '../graph/graph.service';
import { PrismaService } from '../prisma/prisma.service';
import { SmartMoneyDeskService } from '../smart-money/smart-money.service';
import { CreateAlertRuleDto, UpdateAlertRuleDto } from './dto/alert.dto';

export type AlertRuleConfig = {
  chains?: string[];
  minChange24hPct?: number;
  minValueUsd?: number;
  minHolders?: number;
  address?: string;
  chain?: string;
  addresses?: string[];
  minRisk?: 'medium' | 'high';
  pathFrom?: string;
  pathTo?: string;
  minConfidence?: 'HIGH' | 'MEDIUM';
};

function asConfig(value: unknown): AlertRuleConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as AlertRuleConfig;
}

function hourBucket(d = new Date()) {
  return `${d.toISOString().slice(0, 13)}`; // YYYY-MM-DDTHH
}

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly smartMoney: SmartMoneyDeskService,
    private readonly graph: GraphService,
  ) {}

  listRules(userId: string) {
    return this.prisma.alertRule.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRule(userId: string, dto: CreateAlertRuleDto) {
    return this.prisma.alertRule.create({
      data: {
        userId,
        name: dto.name.trim(),
        source: dto.source,
        config: (dto.config ?? {}) as Prisma.InputJsonValue,
        enabled: dto.enabled ?? true,
        notifyInApp: dto.notifyInApp ?? true,
        notifyEmail: dto.notifyEmail ?? false,
        webhookUrl: dto.webhookUrl?.trim() || null,
      },
    });
  }

  async updateRule(userId: string, id: string, dto: UpdateAlertRuleDto) {
    await this.requireRule(userId, id);
    return this.prisma.alertRule.update({
      where: { id },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.config != null ? { config: dto.config as Prisma.InputJsonValue } : {}),
        ...(dto.enabled != null ? { enabled: dto.enabled } : {}),
        ...(dto.notifyInApp != null ? { notifyInApp: dto.notifyInApp } : {}),
        ...(dto.notifyEmail != null ? { notifyEmail: dto.notifyEmail } : {}),
        ...(dto.webhookUrl !== undefined
          ? { webhookUrl: dto.webhookUrl?.trim() || null }
          : {}),
      },
    });
  }

  async deleteRule(userId: string, id: string) {
    await this.requireRule(userId, id);
    await this.prisma.alertRule.delete({ where: { id } });
    return { ok: true };
  }

  async listEvents(userId: string, opts?: { unreadOnly?: boolean; limit?: number }) {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    return this.prisma.alertEvent.findMany({
      where: {
        userId,
        ...(opts?.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { rule: { select: { id: true, name: true, source: true } } },
    });
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.alertEvent.count({
      where: { userId, readAt: null },
    });
    return { count };
  }

  async markRead(userId: string, id: string) {
    const event = await this.prisma.alertEvent.findFirst({ where: { id, userId } });
    if (!event) throw new NotFoundException('Alert not found');
    if (event.readAt) return event;
    return this.prisma.alertEvent.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.alertEvent.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /** Evaluate one user's enabled rules (also used by poller + manual refresh). */
  async evaluateUser(userId: string) {
    const rules = await this.prisma.alertRule.findMany({
      where: { userId, enabled: true },
    });
    let fired = 0;
    for (const rule of rules) {
      try {
        fired += await this.evaluateRule(rule);
      } catch (error) {
        this.logger.warn(
          `Rule ${rule.id} failed: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
      await this.prisma.alertRule.update({
        where: { id: rule.id },
        data: { lastCheckedAt: new Date() },
      });
    }
    return { rules: rules.length, fired };
  }

  async evaluateAllUsers() {
    const userIds = await this.prisma.alertRule.findMany({
      where: { enabled: true },
      distinct: ['userId'],
      select: { userId: true },
    });
    let fired = 0;
    for (const row of userIds) {
      const result = await this.evaluateUser(row.userId);
      fired += result.fired;
    }
    return { users: userIds.length, fired };
  }

  private async evaluateRule(rule: AlertRule): Promise<number> {
    const config = asConfig(rule.config);
    switch (rule.source) {
      case AlertSource.SMART_MONEY:
        return this.evalSmartMoney(rule, config);
      case AlertSource.WATCHLIST:
        return this.evalWatchlist(rule, config);
      case AlertSource.INVESTIGATION:
        return this.evalInvestigation(rule, config);
      case AlertSource.RISK:
        return this.evalRisk(rule, config);
      case AlertSource.GRAPH_PATH:
        return this.evalGraphPath(rule, config);
      default:
        return 0;
    }
  }

  private async evalSmartMoney(rule: AlertRule, config: AlertRuleConfig) {
    const board = await this.smartMoney.getBoard({
      chains: config.chains,
      minChange24hPct: config.minChange24hPct,
      minValueUsd: config.minValueUsd,
      minHolders: config.minHolders ?? 1,
      limit: 25,
    });
    let fired = 0;
    for (const item of board.items.slice(0, 8)) {
      const change = item.change24hPct ?? 0;
      if (config.minChange24hPct != null && change < config.minChange24hPct) continue;
      if (config.minValueUsd != null && (item.valueUsd ?? 0) < config.minValueUsd) continue;
      const ok = await this.fire({
        rule,
        title: `Smart Money · ${item.symbol}`,
        body: `${item.side} ${change.toFixed(1)}% · $${Math.round(item.valueUsd ?? 0).toLocaleString()} on ${item.chainId}`,
        href: `/app/smart-money`,
        entityKind: 'token',
        entityAddress: item.address,
        entityChain: item.chainId,
        fingerprint: `sm:${rule.id}:${item.chainId}:${item.address}:${hourBucket()}`,
        payload: item as unknown as Prisma.InputJsonValue,
      });
      if (ok) fired += 1;
    }
    return fired;
  }

  private async evalWatchlist(rule: AlertRule, config: AlertRuleConfig) {
    const items = await this.prisma.watchlistItem.findMany({
      where: { watchlist: { userId: rule.userId }, address: { not: null } },
      take: 40,
    });
    if (!items.length) return 0;

    const chains = [
      ...new Set(
        items
          .map((i) => i.chainId?.toLowerCase())
          .filter((c): c is string => Boolean(c)),
      ),
    ];
    const board = await this.smartMoney.getBoard({
      chains: chains.length ? chains : ['ethereum', 'solana', 'base'],
      limit: 50,
      minHolders: 1,
    });
    const byAddr = new Map(
      board.items.map((row) => [`${row.chainId}:${row.address.toLowerCase()}`, row]),
    );

    let fired = 0;
    const minChange = config.minChange24hPct ?? 10;
    for (const item of items) {
      if (!item.address || !item.chainId) continue;
      const hit = byAddr.get(`${item.chainId.toLowerCase()}:${item.address.toLowerCase()}`);
      if (!hit || hit.change24hPct == null) continue;
      if (Math.abs(hit.change24hPct) < minChange) continue;
      const ok = await this.fire({
        rule,
        title: `Watchlist · ${item.title}`,
        body: `SM balance Δ ${hit.change24hPct >= 0 ? '+' : ''}${hit.change24hPct.toFixed(1)}% on ${item.chainId}`,
        href: `/app/tokens/${encodeURIComponent(item.chainId)}/${encodeURIComponent(item.address)}`,
        entityKind: item.kind,
        entityAddress: item.address,
        entityChain: item.chainId,
        fingerprint: `wl:${rule.id}:${item.chainId}:${item.address}:${hourBucket()}`,
        payload: { watchlistItemId: item.id, change24hPct: hit.change24hPct },
      });
      if (ok) fired += 1;
    }
    return fired;
  }

  private async evalInvestigation(rule: AlertRule, config: AlertRuleConfig) {
    const since = rule.lastCheckedAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
    const minConf = config.minConfidence ?? 'HIGH';
    const findings = await this.prisma.finding.findMany({
      where: {
        createdAt: { gt: since },
        confidence: minConf === 'MEDIUM' ? { in: ['MEDIUM', 'HIGH'] } : 'HIGH',
        investigation: { userId: rule.userId },
      },
      include: {
        investigation: { select: { id: true, title: true, target: true } },
      },
      take: 20,
      orderBy: { createdAt: 'desc' },
    });

    let fired = 0;
    for (const finding of findings) {
      const ok = await this.fire({
        rule,
        title: `Finding · ${finding.title}`,
        body: `${finding.confidence} on “${finding.investigation.title}” — ${finding.description.slice(0, 160)}`,
        href: `/app/investigations?id=${encodeURIComponent(finding.investigationId)}`,
        entityKind: 'investigation',
        entityAddress: finding.investigation.target ?? undefined,
        fingerprint: `inv:${rule.id}:${finding.id}`,
        payload: {
          findingId: finding.id,
          severity: finding.severity,
          confidence: finding.confidence,
        },
      });
      if (ok) fired += 1;
    }
    return fired;
  }

  private async evalRisk(rule: AlertRule, config: AlertRuleConfig) {
    const chain = (config.chain || 'ethereum').toLowerCase();
    const addresses = [
      ...new Set(
        (config.addresses?.length
          ? config.addresses
          : config.address
            ? [config.address]
            : []
        )
          .map((a) => a.trim())
          .filter(Boolean),
      ),
    ].slice(0, 20);
    if (!addresses.length) return 0;

    const scored = await this.graph.scoreRisk({ chain, addresses });
    const min = config.minRisk ?? 'medium';
    let fired = 0;
    for (const item of scored.items) {
      const level = item.riskLevel;
      const hits =
        min === 'high'
          ? level === 'high'
          : level === 'high' || level === 'medium';
      if (!hits) continue;
      const ok = await this.fire({
        rule,
        title: `Risk · ${item.address.slice(0, 6)}…${item.address.slice(-4)}`,
        body: `${level.toUpperCase()}${item.riskFlags.length ? ` · ${item.riskFlags.slice(0, 4).join(', ')}` : ''} on ${chain}`,
        href: `/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(item.address)}`,
        entityKind: 'wallet',
        entityAddress: item.address,
        entityChain: chain,
        fingerprint: `risk:${rule.id}:${chain}:${item.address}:${level}:${hourBucket()}`,
        payload: item as unknown as Prisma.InputJsonValue,
      });
      if (ok) fired += 1;
    }
    return fired;
  }

  private async evalGraphPath(rule: AlertRule, config: AlertRuleConfig) {
    const chain = (config.chain || 'ethereum').toLowerCase();
    const from = config.pathFrom?.trim();
    const to = config.pathTo?.trim();
    if (!from || !to) return 0;

    const path = await this.graph.findPath({ chain, from, to });
    if (!path.ok && !path.edges.length) return 0;

    const ok = await this.fire({
      rule,
      title: `Path · ${from.slice(0, 6)}… → ${to.slice(0, 6)}…`,
      body: path.ok
        ? `Relationship path found (${path.edges.length} edge${path.edges.length === 1 ? '' : 's'}) on ${chain}`
        : path.warnings[0] || 'Path signal',
      href: `/app/graph?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(from)}&kind=wallet`,
      entityKind: 'wallet',
      entityAddress: from,
      entityChain: chain,
      fingerprint: `path:${rule.id}:${chain}:${from.toLowerCase()}:${to.toLowerCase()}:${hourBucket()}`,
      payload: { edges: path.edges.length, warnings: path.warnings },
    });
    return ok ? 1 : 0;
  }

  private async fire(input: {
    rule: AlertRule;
    title: string;
    body: string;
    href?: string;
    entityKind?: string;
    entityAddress?: string;
    entityChain?: string;
    fingerprint: string;
    payload?: Prisma.InputJsonValue;
  }): Promise<boolean> {
    if (!input.rule.notifyInApp && !input.rule.notifyEmail && !input.rule.webhookUrl) {
      return false;
    }

    try {
      const event = await this.prisma.alertEvent.create({
        data: {
          userId: input.rule.userId,
          ruleId: input.rule.id,
          source: input.rule.source,
          title: input.title,
          body: input.body,
          href: input.href,
          entityKind: input.entityKind,
          entityAddress: input.entityAddress,
          entityChain: input.entityChain,
          fingerprint: input.fingerprint,
          payload: input.payload,
          // If in-app disabled, mark read immediately so badge stays clean
          readAt: input.rule.notifyInApp ? null : new Date(),
        },
      });

      await this.prisma.alertRule.update({
        where: { id: input.rule.id },
        data: { lastFiredAt: new Date() },
      });

      if (input.rule.notifyEmail) {
        await this.deliverEmail(input.rule.userId, event.id, input.title, input.body, input.href);
      }
      if (input.rule.webhookUrl) {
        await this.deliverWebhook(input.rule.webhookUrl, event.id, {
          id: event.id,
          source: input.rule.source,
          title: input.title,
          body: input.body,
          href: input.href,
          entityKind: input.entityKind,
          entityAddress: input.entityAddress,
          entityChain: input.entityChain,
          createdAt: event.createdAt.toISOString(),
        });
      }
      return true;
    } catch (error) {
      // Unique fingerprint = already alerted this bucket
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }

  private async deliverEmail(
    userId: string,
    eventId: string,
    title: string,
    body: string,
    href?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user?.email) return;
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const link = href ? `${appUrl}${href.startsWith('/') ? href : `/${href}`}` : `${appUrl}/app/alerts`;
    const sent = await this.email.send({
      to: user.email,
      subject: `[SIC Alerts] ${title}`,
      text: `${body}\n\nOpen: ${link}`,
      html: `<p>${body}</p><p><a href="${link}">Open in SIC</a></p>`,
    });
    if (sent) {
      await this.prisma.alertEvent.update({
        where: { id: eventId },
        data: { emailedAt: new Date() },
      });
    }
  }

  private async deliverWebhook(
    url: string,
    eventId: string,
    payload: Record<string, unknown>,
  ) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'SIC-AI-Alerts/1.0',
        },
        body: JSON.stringify({ type: 'sic.alert', data: payload }),
        signal: AbortSignal.timeout(12_000),
      });
      if (response.ok) {
        await this.prisma.alertEvent.update({
          where: { id: eventId },
          data: { webhookAt: new Date() },
        });
      } else {
        this.logger.warn(`Webhook ${url} → ${response.status}`);
      }
    } catch (error) {
      this.logger.warn(
        `Webhook failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  private async requireRule(userId: string, id: string) {
    const rule = await this.prisma.alertRule.findFirst({ where: { id, userId } });
    if (!rule) throw new NotFoundException('Alert rule not found');
    return rule;
  }
}
