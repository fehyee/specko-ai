import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { RolesGuard } from '../../common/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminFeedbackQueryDto, CreateFeedbackDto, PatchFeedbackDto } from './dto/feedback.dto';
import { FeedbackService } from './feedback.service';

@ApiTags('feedback')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post('feedback')
  @ApiOperation({ summary: 'Submit product / answer feedback' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFeedbackDto) {
    return this.feedback.create(user.userId, dto);
  }

  @Get('feedback/mine')
  @ApiOperation({ summary: 'List my feedback submissions' })
  mine(@CurrentUser() user: AuthUser) {
    return this.feedback.listMine(user.userId);
  }

  @Get('admin/feedback')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Admin: list all user feedback' })
  adminList(@Query() query: AdminFeedbackQueryDto) {
    return this.feedback.adminList(query);
  }

  @Patch('admin/feedback/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Admin: update feedback status' })
  adminPatch(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PatchFeedbackDto) {
    return this.feedback.adminPatch(id, dto);
  }
}
