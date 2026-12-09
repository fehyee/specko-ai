import { SetMetadata } from '@nestjs/common';

import type { UserRole } from './types';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export type AdminTierName = 'SUPER' | 'OPERATIONS' | 'SUPPORT';

export const ADMIN_TIERS_KEY = 'adminTiers';
export const AdminTiers = (...tiers: AdminTierName[]) => SetMetadata(ADMIN_TIERS_KEY, tiers);
