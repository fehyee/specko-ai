import {
  Body,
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
import { AddMessageDto, CreateInvestigationDto } from './dto/investigation.dto';
import { InvestigationsService } from './investigations.service';

@ApiTags('investigations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('investigations')
export class InvestigationsController {
  constructor(private readonly investigationsService: InvestigationsService) {}

  @Post()
  @ApiOperation({ summary: 'Create investigation and collect evidence' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateInvestigationDto) {
    const data = await this.investigationsService.create(user.userId, dto);
    return { success: true, data };
  }

  @Get()
  @ApiOperation({ summary: 'List investigations' })
  async list(@CurrentUser() user: AuthUser) {
    const data = await this.investigationsService.list(user.userId);
    return { success: true, data };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get investigation with evidence and findings' })
  async getById(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.investigationsService.getById(user.userId, id);
    return { success: true, data };
  }

  @Post(':id/run')
  @ApiOperation({ summary: 'Re-run evidence collection for an investigation' })
  async run(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.investigationsService.run(user.userId, id);
    return { success: true, data };
  }

  @Post(':id/messages')
  @ApiOperation({
    summary: 'Ask a follow-up; returns the investigation with user + Specko AI reply',
  })
  async addMessage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMessageDto,
  ) {
    const data = await this.investigationsService.addMessage(user.userId, id, dto);
    return { success: true, data };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete investigation' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.investigationsService.remove(user.userId, id);
    return { success: true, data };
  }
}
