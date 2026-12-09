import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthUser } from './current-user.decorator';
import { ADMIN_TIERS_KEY, ROLES_KEY, type AdminTierName } from './roles.decorator';
import type { UserRole } from './types';
import { PrismaService } from '../modules/prisma/prisma.service';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user?.userId) {
      throw new UnauthorizedException('Authentication required');
    }

    if (!roles.includes(user.role as UserRole)) {
      throw new ForbiddenException('Insufficient role');
    }

    const tiers = this.reflector.getAllAndOverride<AdminTierName[]>(ADMIN_TIERS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (tiers?.length) {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { role: true, adminTier: true, status: true },
      });
      if (!dbUser || dbUser.role !== 'ADMIN') {
        throw new ForbiddenException('Admin access required');
      }
      if (dbUser.status === 'SUSPENDED') {
        throw new ForbiddenException('Account suspended');
      }
      const tier = dbUser.adminTier ?? 'SUPER';
      if (!tiers.includes(tier as AdminTierName)) {
        throw new ForbiddenException('Insufficient admin tier');
      }
    }

    return true;
  }
}
