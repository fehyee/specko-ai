import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt.guard';
import { CreateShareDto } from './dto/create-share.dto';
import { SharesService } from './shares.service';

@ApiTags('shares')
@Controller('shares')
export class SharesController {
  constructor(private readonly shares: SharesService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Publish one SIC reply for a public preview link' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateShareDto) {
    const data = await this.shares.create(user.userId, dto.messageId, dto.source);
    return { success: true, data };
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Read a shared SIC reply. Anonymous viewers receive a clipped preview.' })
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    const data = await this.shares.get(id, user?.userId);
    return { success: true, data };
  }
}
