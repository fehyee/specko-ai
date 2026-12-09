import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { AdminTiers, Roles } from '../../common/roles.decorator';
import { RolesGuard } from '../../common/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminService } from './admin.service';
import {
  AdminCreateFeatureFlagDto,
  AdminFeatureFlagDto,
  AdminPaginationDto,
  AdminPatchUserDto,
  AdminRangeDto,
  AdminSettingsPatchDto,
} from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Admin dashboard overview KPIs' })
  async overview(@CurrentUser() user: AuthUser) {
    await this.admin.touchActive(user.userId);
    return this.admin.overview();
  }

  @Get('users')
  listUsers(@Query() query: AdminPaginationDto) {
    return this.admin.listUsers(query);
  }

  @Get('users/:id')
  getUser(@Param('id') id: string) {
    return this.admin.getUser(id);
  }

  @Patch('users/:id')
  @AdminTiers('SUPER', 'OPERATIONS')
  patchUser(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminPatchUserDto,
  ) {
    return this.admin.patchUser(user.userId, id, dto);
  }

  @Delete('users/:id')
  @AdminTiers('SUPER')
  deleteUser(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.deleteUser(user.userId, id);
  }

  @Post('users/:id/reset-password')
  @AdminTiers('SUPER', 'OPERATIONS', 'SUPPORT')
  resetPassword(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.resetUserPassword(user.userId, id);
  }

  @Get('investigations')
  listInvestigations(
    @Query() query: AdminPaginationDto,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('userId') userId?: string,
  ) {
    return this.admin.listInvestigations({ ...query, status, type, userId });
  }

  @Get('investigations/:id')
  inspectInvestigation(@Param('id') id: string) {
    return this.admin.inspectInvestigation(id);
  }

  @Post('investigations/:id/retry')
  @AdminTiers('SUPER', 'OPERATIONS')
  retryInvestigation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.retryInvestigation(user.userId, id);
  }

  @Delete('investigations/:id')
  @AdminTiers('SUPER')
  deleteInvestigation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.deleteInvestigation(user.userId, id);
  }

  @Get('ai-usage')
  aiUsage(@Query() query: AdminPaginationDto, @Query('days') days?: string) {
    return this.admin.aiUsage({
      ...query,
      days: days ? Number(days) : undefined,
    });
  }

  @Get('providers')
  providers() {
    return this.admin.listProviders();
  }

  @Post('providers/:id/test')
  @AdminTiers('SUPER', 'OPERATIONS')
  testProvider(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.testProvider(user.userId, id);
  }

  @Get('queues')
  queues() {
    return this.admin.queues();
  }

  @Get('jobs')
  jobs(
    @Query() query: AdminPaginationDto,
    @Query('queue') queue?: string,
  ) {
    return this.admin.listJobs({ ...query, queue });
  }

  @Post('jobs/:id/retry')
  @AdminTiers('SUPER', 'OPERATIONS')
  retryJob(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.retryJob(user.userId, id);
  }

  @Post('jobs/:id/cancel')
  @AdminTiers('SUPER', 'OPERATIONS')
  cancelJob(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.cancelJob(user.userId, id);
  }

  @Get('analytics')
  analytics(@Query() query: AdminRangeDto) {
    return this.admin.analytics(query);
  }

  @Get('logs')
  logs(
    @Query() query: AdminPaginationDto,
    @Query('level') level?: string,
    @Query('category') category?: string,
    @Query('provider') provider?: string,
  ) {
    return this.admin.listLogs({ ...query, level, category, provider });
  }

  @Get('feature-flags')
  flags() {
    return this.admin.listFlags();
  }

  @Post('feature-flags')
  @AdminTiers('SUPER')
  createFlag(@CurrentUser() user: AuthUser, @Body() dto: AdminCreateFeatureFlagDto) {
    return this.admin.createFlag(user.userId, dto);
  }

  @Patch('feature-flags/:id')
  @AdminTiers('SUPER')
  patchFlag(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminFeatureFlagDto,
  ) {
    return this.admin.patchFlag(user.userId, id, dto);
  }

  @Get('settings')
  settings() {
    return this.admin.listSettings();
  }

  @Patch('settings')
  @AdminTiers('SUPER')
  patchSettings(@CurrentUser() user: AuthUser, @Body() dto: AdminSettingsPatchDto) {
    return this.admin.patchSetting(user.userId, dto.key, dto.value);
  }

  @Get('notifications')
  notifications(@Query() query: AdminPaginationDto) {
    return this.admin.listNotifications(query);
  }

  @Post('notifications/:id/read')
  markRead(@Param('id') id: string) {
    return this.admin.markNotificationRead(id);
  }

  @Get('audit')
  audit(@Query() query: AdminPaginationDto) {
    return this.admin.listAudit(query);
  }
}
