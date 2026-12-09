import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SessionPolicyService {
  /** In-memory throttle for lastActiveAt writes (per user). */
  private readonly lastTouchMs = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {}

  idleMs() {
    const raw = Number(process.env.SESSION_IDLE_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : 30 * 60 * 1000;
  }

  burstWindowMs() {
    const raw = Number(process.env.SESSION_BURST_WINDOW_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60 * 1000;
  }

  burstLimit() {
    const raw = Number(process.env.SESSION_BURST_LIMIT);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 40;
  }

  cooldownMs() {
    const raw = Number(process.env.SESSION_COOLDOWN_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : 90 * 60 * 1000;
  }

  /** Throttled bump of User.lastActiveAt (~1/min per user). */
  touchActivity(userId: string) {
    const now = Date.now();
    const prev = this.lastTouchMs.get(userId) ?? 0;
    if (now - prev < 60_000) return;
    this.lastTouchMs.set(userId, now);
    void this.prisma.user
      .update({
        where: { id: userId },
        data: { lastActiveAt: new Date(now) },
      })
      .catch(() => {
        /* best effort */
      });
  }

  /**
   * On refresh: idle users lose all refresh tokens.
   * Null lastActiveAt is treated as active (first touch after deploy).
   */
  async assertRefreshNotIdle(userId: string, lastActiveAt: Date | null) {
    if (!lastActiveAt) return;
    const idleFor = Date.now() - lastActiveAt.getTime();
    if (idleFor <= this.idleMs()) return;

    await this.prisma.refreshToken.deleteMany({ where: { userId } });
    throw new UnauthorizedException({
      statusCode: 401,
      message: 'Session expired due to inactivity. Please sign in again.',
      code: 'SESSION_IDLE',
    });
  }

  async getCooldownUntil(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { cooldownUntil: true },
    });
    if (!user?.cooldownUntil) return null;
    if (user.cooldownUntil.getTime() <= Date.now()) return null;
    return user.cooldownUntil;
  }

  /** Block Ask / Investigate when the user is in a burst cooldown. */
  async assertNotInCooldown(userId: string) {
    const until = await this.getCooldownUntil(userId);
    if (!until) return;
    this.throwCooldown(until);
  }

  /**
   * If recent AI usage exceeds the burst limit, start a cooldown and throw.
   * Call after assertNotInCooldown and before/around the AI work.
   */
  async assertBurstOrStartCooldown(userId: string) {
    await this.assertNotInCooldown(userId);

    const since = new Date(Date.now() - this.burstWindowMs());
    const count = await this.prisma.aiUsageEvent.count({
      where: {
        userId,
        createdAt: { gte: since },
      },
    });

    if (count < this.burstLimit()) return;

    const cooldownUntil = new Date(Date.now() + this.cooldownMs());
    await this.prisma.user.update({
      where: { id: userId },
      data: { cooldownUntil },
    });
    this.throwCooldown(cooldownUntil);
  }

  private throwCooldown(cooldownUntil: Date): never {
    const retryAfterSec = Math.max(1, Math.ceil((cooldownUntil.getTime() - Date.now()) / 1000));
    throw new HttpException(
      {
        statusCode: 429,
        message: 'SIC is cooling down after heavy use. Priority access comes with Pro.',
        code: 'SESSION_COOLDOWN',
        cooldownUntil: cooldownUntil.toISOString(),
        retryAfterSec,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
