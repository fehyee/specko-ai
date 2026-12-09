import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { SocialHeatDto } from './dto/social.dto';
import { SocialDeskService, type SocialBoardChain, type SocialSort } from './social.service';

function parseSort(raw?: string): SocialSort {
  if (raw === 'sentiment' || raw === 'mentions' || raw === 'attention') {
    return raw;
  }
  return 'change';
}

@ApiTags('social')
@Controller('social')
export class SocialController {
  constructor(private readonly desk: SocialDeskService) {}

  @Get('board')
  @ApiOperation({ summary: 'Social attention board (aggregated mentions, no live feeds)' })
  async board(
    @Query('sort') sortRaw?: string,
    @Query('sector') sector?: string,
    @Query('limit') limitRaw?: string,
    @Query('chain') chain?: string,
  ) {
    const data = await this.desk.getBoard({
      sort: parseSort(sortRaw),
      sector,
      limit: limitRaw ? Number(limitRaw) : 50,
      chain: chain as SocialBoardChain | undefined,
    });
    return { success: data.ok, data };
  }

  @Get('topic/:topic')
  @ApiOperation({ summary: 'Topic drill-down: CoinGecko token + social snapshot, posts, crowd vs SM' })
  async topic(@Param('topic') topic: string) {
    const data = await this.desk.getTopicDesk(topic);
    return { success: data.ok, data };
  }

  @Post('heat')
  @ApiOperation({ summary: 'Watchlist social heat for a list of tickers/topics' })
  async heat(@Body() dto: SocialHeatDto) {
    const data = await this.desk.getWatchlistHeat(dto.topics ?? []);
    return { success: data.ok, data };
  }
}
