import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TokenScreenerDto } from './dto/entities.dto';
import { EntitiesService } from './entities.service';

@ApiTags('entities')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class EntitiesController {
  constructor(private readonly entities: EntitiesService) {}

  @Post('tokens/screener')
  @ApiOperation({ summary: 'Token screener (CoinGecko Pro megafilter for Solana; Nansen otherwise)' })
  async screenTokens(@Body() dto: TokenScreenerDto) {
    const data = await this.entities.screenTokens(dto as unknown as Record<string, unknown>);
    return { success: data.ok, data };
  }

  @Get('tokens/:chain/:address')
  @ApiOperation({ summary: 'Token entity hub profile' })
  async tokenProfile(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.entities.getTokenProfile(chain, address, { from, to });
    return { success: true, data };
  }

  @Get('tokens/:chain/:address/ohlcv')
  @ApiOperation({ summary: 'Token OHLCV candles for charts' })
  async tokenOhlcv(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('timeframe') timeframe?: string,
  ) {
    const data = await this.entities.getTokenOhlcv(chain, address, { from, to, timeframe });
    return { success: data.ok, data };
  }

  @Get('tokens/:chain/:address/holders')
  @ApiOperation({ summary: 'Token top holders' })
  async tokenHolders(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw) || 25, 1), 100);
    const data = await this.entities.getTokenHolders(chain, address, limit);
    return { success: data.ok, data };
  }

  @Get('tokens/:chain/:address/traders')
  @ApiOperation({ summary: 'Token top traders (PnL / volume)' })
  async tokenTraders(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw) || 25, 1), 100);
    const data = await this.entities.getTokenTraders(chain, address, limit);
    return { success: data.ok, data };
  }

  @Get('tokens/:chain/:address/who-bought-sold')
  @ApiOperation({ summary: 'Who bought/sold a token in a date range' })
  async tokenWhoBoughtSold(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('side') side?: string,
  ) {
    const data = await this.entities.getTokenWhoBoughtSold(chain, address, {
      from,
      to,
      buyOrSell: side === 'SELL' ? 'SELL' : 'BUY',
    });
    return { success: data.ok, data };
  }

  @Get('wallets/:chain/:address')
  @ApiOperation({ summary: 'Wallet entity hub profile' })
  async walletProfile(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.entities.getWalletProfile(chain, address, { from, to });
    return { success: true, data };
  }

  @Get('wallets/:chain/:address/sections/:section')
  @ApiOperation({ summary: 'Refetch a dated wallet section (pnl-summary|counterparties|dex-trades)' })
  async walletSection(
    @Param('chain') chain: string,
    @Param('address') address: string,
    @Param('section') section: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const allowed = ['pnl-summary', 'counterparties', 'dex-trades'] as const;
    const key = allowed.includes(section as (typeof allowed)[number])
      ? (section as (typeof allowed)[number])
      : 'pnl-summary';
    const data = await this.entities.getWalletSection(chain, address, key, { from, to });
    return { success: data.ok, data };
  }
}
