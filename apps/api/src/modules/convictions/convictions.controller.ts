import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConvictionsService } from './convictions.service';
import { CreateConvictionDto, PatchConvictionDto } from './dto/conviction.dto';

@ApiTags('convictions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('convictions')
export class ConvictionsController {
  constructor(private readonly convictions: ConvictionsService) {}

  @Get()
  @ApiOperation({ summary: 'List my Conviction Call-outs' })
  async listMine(@CurrentUser() user: AuthUser) {
    const data = await this.convictions.listMine(user.userId);
    return { success: true, data };
  }

  @Get('leaderboard')
  @ApiOperation({ summary: 'Public SIC call-out leaderboard across all users' })
  async leaderboard() {
    const data = await this.convictions.listLeaderboard();
    return { success: true, data };
  }

  @Get('fills')
  @ApiOperation({ summary: 'Recent Specko Trade buys that can be called out' })
  async listFills(@CurrentUser() user: AuthUser) {
    const data = await this.convictions.listCallableFills(user.userId);
    return { success: true, data };
  }

  @Post()
  @ApiOperation({ summary: 'Publish a wallet-private buy call-out' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateConvictionDto) {
    const data = await this.convictions.create(user.userId, user.role, dto);
    return { success: true, data };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update disclosure or revoke a Conviction' })
  async patch(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PatchConvictionDto,
  ) {
    const data = await this.convictions.patch(user.userId, id, dto);
    return { success: true, data };
  }
}
