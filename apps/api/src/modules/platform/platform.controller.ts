import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FeatureFlagsService } from './feature-flags.service';

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('platform')
export class PlatformController {
  constructor(private readonly featureFlags: FeatureFlagsService) {}

  @Get('feature-flags')
  @ApiOperation({ summary: 'Feature flags enabled for the current user' })
  async listFlags(@CurrentUser() user: AuthUser) {
    const keys = await this.featureFlags.getEnabledKeys(user.userId, user.role);
    return { success: true, data: { keys } };
  }
}
