import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

/** Rough USD / 1M tokens — approximate for ops dashboards. */
const COST_PER_MILLION: Record<string, { in: number; out: number }> = {
  default: { in: 0.15, out: 0.6 },
  mini: { in: 0.15, out: 0.6 },
  nano: { in: 0.05, out: 0.2 },
  full: { in: 1.25, out: 10 },
};

@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(private readonly prisma: PrismaService) {}

  estimateCostUsd(tier: string, promptTokens: number, completionTokens: number) {
    const rates = COST_PER_MILLION[tier] ?? COST_PER_MILLION.default!;
    return (promptTokens * rates.in + completionTokens * rates.out) / 1_000_000;
  }

  async record(input: {
    userId?: string | null;
    investigationId?: string | null;
    job: string;
    model: string;
    tier: string;
    promptTokens?: number;
    completionTokens?: number;
    latencyMs?: number;
    status?: string;
    meta?: Record<string, unknown>;
  }) {
    const promptTokens = input.promptTokens ?? 0;
    const completionTokens = input.completionTokens ?? 0;
    const totalTokens = promptTokens + completionTokens;
    const costUsd = this.estimateCostUsd(input.tier, promptTokens, completionTokens);

    try {
      await this.prisma.aiUsageEvent.create({
        data: {
          userId: input.userId ?? null,
          investigationId: input.investigationId ?? null,
          job: input.job,
          model: input.model,
          tier: input.tier,
          promptTokens,
          completionTokens,
          totalTokens,
          costUsd,
          latencyMs: input.latencyMs ?? null,
          status: input.status ?? 'ok',
          meta: (input.meta as Prisma.InputJsonValue | undefined) ?? undefined,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to record AI usage: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
