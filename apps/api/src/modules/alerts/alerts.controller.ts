import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AlertsService } from './alerts.service';
import { CreateAlertRuleDto, UpdateAlertRuleDto } from './dto/alert.dto';

@ApiTags('alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get('events')
  @ApiOperation({ summary: 'List alert inbox events' })
  async listEvents(
    @CurrentUser() user: AuthUser,
    @Query('unread') unread?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.alerts.listEvents(user.userId, {
      unreadOnly: unread === '1' || unread === 'true',
      limit: limitRaw ? Number(limitRaw) : 50,
    });
    return { success: true, data };
  }

  @Get('events/unread-count')
  @ApiOperation({ summary: 'Unread alert count for navbar badge' })
  async unreadCount(@CurrentUser() user: AuthUser) {
    const data = await this.alerts.unreadCount(user.userId);
    return { success: true, data };
  }

  @Post('events/read-all')
  @ApiOperation({ summary: 'Mark all alerts as read' })
  async markAllRead(@CurrentUser() user: AuthUser) {
    const data = await this.alerts.markAllRead(user.userId);
    return { success: true, data };
  }

  @Post('events/:id/read')
  @ApiOperation({ summary: 'Mark one alert as read' })
  async markRead(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.alerts.markRead(user.userId, id);
    return { success: true, data };
  }

  @Get('rules')
  @ApiOperation({ summary: 'List alert rules' })
  async listRules(@CurrentUser() user: AuthUser) {
    const data = await this.alerts.listRules(user.userId);
    return { success: true, data };
  }

  @Post('rules')
  @ApiOperation({ summary: 'Create an alert rule' })
  async createRule(@CurrentUser() user: AuthUser, @Body() dto: CreateAlertRuleDto) {
    const data = await this.alerts.createRule(user.userId, dto);
    return { success: true, data };
  }

  @Patch('rules/:id')
  @ApiOperation({ summary: 'Update an alert rule' })
  async updateRule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAlertRuleDto,
  ) {
    const data = await this.alerts.updateRule(user.userId, id, dto);
    return { success: true, data };
  }

  @Delete('rules/:id')
  @ApiOperation({ summary: 'Delete an alert rule' })
  async deleteRule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.alerts.deleteRule(user.userId, id);
    return { success: true, data };
  }

  @Post('evaluate')
  @ApiOperation({ summary: 'Manually evaluate enabled rules for the current user' })
  async evaluate(@CurrentUser() user: AuthUser) {
    const data = await this.alerts.evaluateUser(user.userId);
    return { success: true, data };
  }
}
