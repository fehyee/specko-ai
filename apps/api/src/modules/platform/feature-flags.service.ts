import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FeatureFlagsService {
  constructor(private readonly prisma: PrismaService) {}

  private inRollout(userId: string, key: string, percent: number): boolean {
    if (percent >= 100) return true;
    if (percent <= 0) return false;
    const hash = createHash('sha256').update(`${key}:${userId}`).digest();
    const bucket = hash.readUInt32BE(0) % 100;
    return bucket < percent;
  }

  async getEnabledKeys(userId: string, role: string): Promise<string[]> {
    const flags = await this.prisma.featureFlag.findMany({
      where: { enabled: true },
      orderBy: { key: 'asc' },
    });

    const isAdmin = role === 'ADMIN';
    return flags
      .filter((flag) => {
        if (flag.internalOnly && !isAdmin) return false;
        return this.inRollout(userId, flag.key, flag.rolloutPercent);
      })
      .map((flag) => flag.key);
  }

  async isEnabled(userId: string, role: string, key: string): Promise<boolean> {
    const keys = await this.getEnabledKeys(userId, role);
    return keys.includes(key);
  }
}
