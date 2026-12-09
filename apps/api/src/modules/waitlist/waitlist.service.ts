import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import type { JoinWaitlistDto } from './dto/waitlist.dto';

@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

  constructor(private readonly prisma: PrismaService) {}

  async join(dto: JoinWaitlistDto) {
    const email = dto.email.toLowerCase().trim();
    const source = dto.source?.trim().slice(0, 64) || 'landing';
    try {
      await this.prisma.waitlistSignup.upsert({
        where: { email },
        create: { email, source },
        update: {},
      });
    } catch (err) {
      this.logger.warn(`Waitlist upsert failed: ${err instanceof Error ? err.message : err}`);
    }
    return {
      ok: true as const,
      message: "You're on the list. We'll email you when SIC opens.",
    };
  }
}
