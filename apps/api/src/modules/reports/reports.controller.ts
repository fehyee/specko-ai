import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports')
  @ApiOperation({ summary: 'List all reports for the current user' })
  async list(@CurrentUser() user: AuthUser) {
    const data = await this.reports.list(user.userId);
    return { success: true, data };
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Get a report by id' })
  async getById(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.reports.getById(user.userId, id);
    return { success: true, data };
  }

  @Post('investigations/:id/reports')
  @ApiOperation({ summary: 'Generate and persist a report for an investigation' })
  async generate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.reports.generate(user.userId, id);
    return { success: true, data };
  }

  @Delete('reports/:id')
  @ApiOperation({ summary: 'Delete a report' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.reports.remove(user.userId, id);
    return { success: true, data };
  }
}
