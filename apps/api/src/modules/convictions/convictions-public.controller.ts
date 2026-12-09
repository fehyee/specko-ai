import { Controller, Get, Ip, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { ConvictionsService } from './convictions.service';

@ApiTags('convictions')
@Controller('convictions/public')
export class ConvictionsPublicController {
  constructor(private readonly convictions: ConvictionsService) {}

  @Get(':slug')
  @ApiOperation({ summary: 'Public Conviction Call-out card (no wallet or tx)' })
  async getPublic(@Param('slug') slug: string, @Ip() ip: string) {
    this.convictions.assertPublicRateLimit(ip);
    const data = await this.convictions.getPublicBySlug(slug);
    return { success: true, data };
  }
}
