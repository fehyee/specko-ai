import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobRunStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';

import { PrismaService } from '../prisma/prisma.service';

export const ADMIN_QUEUES = [
  'investigation',
  'ai',
  'reports',
  'providers',
  'notifications',
] as const;

export type AdminQueueName = (typeof ADMIN_QUEUES)[number];

@Injectable()
export class AdminOpsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminOpsService.name);
  private queues = new Map<string, Queue>();
  private bullEnabled = false;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) {
      this.logger.log('Admin queues: JobRun fallback (no REDIS_URL)');
      return;
    }
    try {
      for (const name of ADMIN_QUEUES) {
        this.queues.set(
          name,
          new Queue(name, {
            connection: { url },
          }),
        );
      }
      // Smoke-check the first queue connection
      await this.queues.get(ADMIN_QUEUES[0])!.getJobCounts('waiting');
      this.bullEnabled = true;
      this.logger.log('Admin queues: BullMQ connected');
    } catch (error) {
      this.logger.warn(
        `Admin queues: BullMQ unavailable (${error instanceof Error ? error.message : 'unknown'})`,
      );
      this.bullEnabled = false;
      for (const q of this.queues.values()) {
        await q.close().catch(() => undefined);
      }
      this.queues.clear();
    }
  }

  async onModuleDestroy() {
    for (const q of this.queues.values()) {
      await q.close().catch(() => undefined);
    }
  }

  isBullEnabled() {
    return this.bullEnabled;
  }

  async enqueue(
    queue: AdminQueueName,
    jobName: string,
    payload: Record<string, unknown> = {},
  ) {
    const run = await this.prisma.jobRun.create({
      data: {
        queue,
        jobName,
        status: JobRunStatus.WAITING,
        payload: payload as Prisma.InputJsonValue,
        attempts: 0,
      },
    });

    if (this.bullEnabled) {
      const q = this.queues.get(queue);
      if (q) {
        const job = await q.add(jobName, { ...payload, jobRunId: run.id });
        await this.prisma.jobRun.update({
          where: { id: run.id },
          data: { externalId: String(job.id), status: JobRunStatus.ACTIVE },
        });
      }
    }

    return run;
  }

  async queueStats() {
    if (this.bullEnabled) {
      const items = [];
      for (const name of ADMIN_QUEUES) {
        const q = this.queues.get(name)!;
        const counts = await q.getJobCounts(
          'active',
          'waiting',
          'delayed',
          'failed',
          'completed',
        );
        items.push({
          name,
          backend: 'bullmq' as const,
          active: counts.active ?? 0,
          waiting: counts.waiting ?? 0,
          delayed: counts.delayed ?? 0,
          failed: counts.failed ?? 0,
          completed: counts.completed ?? 0,
        });
      }
      return items;
    }

    const items = [];
    for (const name of ADMIN_QUEUES) {
      const groups = await this.prisma.jobRun.groupBy({
        by: ['status'],
        where: { queue: name },
        _count: true,
      });
      const map = Object.fromEntries(groups.map((g) => [g.status, g._count]));
      items.push({
        name,
        backend: 'job_run' as const,
        active: map.ACTIVE ?? 0,
        waiting: map.WAITING ?? 0,
        delayed: map.DELAYED ?? 0,
        failed: map.FAILED ?? 0,
        completed: map.COMPLETED ?? 0,
      });
    }
    return items;
  }

  async listJobs(input: { queue?: string; take?: number; skip?: number }) {
    const take = Math.min(Math.max(input.take ?? 50, 1), 200);
    const skip = Math.max(input.skip ?? 0, 0);
    const where = input.queue ? { queue: input.queue } : {};
    const [items, total] = await Promise.all([
      this.prisma.jobRun.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        take,
        skip,
      }),
      this.prisma.jobRun.count({ where }),
    ]);
    return { items, total, take, skip };
  }

  async retryJob(id: string) {
    const job = await this.prisma.jobRun.findUniqueOrThrow({ where: { id } });
    return this.enqueue(job.queue as AdminQueueName, job.jobName, {
      ...(typeof job.payload === 'object' && job.payload ? (job.payload as object) : {}),
      retryOf: job.id,
    });
  }

  async cancelJob(id: string) {
    const job = await this.prisma.jobRun.update({
      where: { id },
      data: { status: JobRunStatus.CANCELLED, finishedAt: new Date() },
    });
    if (this.bullEnabled && job.externalId) {
      const q = this.queues.get(job.queue);
      if (q) {
        const bullJob = await q.getJob(job.externalId);
        await bullJob?.remove().catch(() => undefined);
      }
    }
    return job;
  }

  async writeAppLog(input: {
    level?: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
    category: string;
    message: string;
    meta?: Record<string, unknown>;
    userId?: string;
    investigationId?: string;
    provider?: string;
  }) {
    return this.prisma.appLog.create({
      data: {
        level: input.level ?? 'INFO',
        category: input.category,
        message: input.message,
        meta: (input.meta as Prisma.InputJsonValue | undefined) ?? undefined,
        userId: input.userId,
        investigationId: input.investigationId,
        provider: input.provider,
      },
    });
  }

  async notify(input: {
    kind: string;
    title: string;
    body: string;
    severity?: string;
  }) {
    return this.prisma.systemNotification.create({
      data: {
        kind: input.kind,
        title: input.title,
        body: input.body,
        severity: input.severity ?? 'info',
      },
    });
  }

  async audit(input: {
    actorUserId?: string;
    action: string;
    targetType: string;
    targetId?: string;
    meta?: Record<string, unknown>;
  }) {
    return this.prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        meta: (input.meta as Prisma.InputJsonValue | undefined) ?? undefined,
      },
    });
  }
}
