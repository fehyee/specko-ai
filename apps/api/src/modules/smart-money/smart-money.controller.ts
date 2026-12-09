import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { SmartMoneyDeskService } from './smart-money.service';

@ApiTags('smart-money')
@Controller('smart-money')
export class SmartMoneyController {
  constructor(private readonly desk: SmartMoneyDeskService) {}

  @Get('board')
  @ApiOperation({ summary: 'Smart Money holdings board with filters' })
  async board(
    @Query('chains') chainsRaw?: string,
    @Query('orderBy') orderByRaw?: string,
    @Query('minHolders') minHoldersRaw?: string,
    @Query('minChange') minChangeRaw?: string,
    @Query('minValue') minValueRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const chains = (chainsRaw || '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);
    const orderBy =
      orderByRaw === 'value_usd' || orderByRaw === 'holders_count'
        ? orderByRaw
        : 'balance_24h_percent_change';
    const data = await this.desk.getBoard({
      chains: chains.length ? chains : undefined,
      orderBy,
      minHolders: minHoldersRaw ? Number(minHoldersRaw) : undefined,
      minChange24hPct: minChangeRaw ? Number(minChangeRaw) : undefined,
      minValueUsd: minValueRaw ? Number(minValueRaw) : undefined,
      limit: limitRaw ? Number(limitRaw) : 40,
    });
    return { success: data.ok, data };
  }

  @Get('netflows')
  @ApiOperation({ summary: 'Smart Money aggregated netflows' })
  async netflows(@Query('chains') chainsRaw?: string, @Query('limit') limitRaw?: string) {
    const chains = (chainsRaw || '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);
    const data = await this.desk.getNetflows(
      chains.length ? chains : undefined,
      Math.min(Math.max(Number(limitRaw) || 25, 1), 50),
    );
    return { success: data.ok, data };
  }

  @Get('dex-trades')
  @ApiOperation({ summary: 'Recent Smart Money DEX trades' })
  async dexTrades(@Query('chains') chainsRaw?: string, @Query('limit') limitRaw?: string) {
    const chains = (chainsRaw || '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);
    const data = await this.desk.getDexTrades(
      chains.length ? chains : undefined,
      Math.min(Math.max(Number(limitRaw) || 25, 1), 50),
    );
    return { success: data.ok, data };
  }

  @Get('perp-trades')
  @ApiOperation({ summary: 'Recent Smart Money Hyperliquid perp trades' })
  async perpTrades(@Query('limit') limitRaw?: string) {
    const data = await this.desk.getPerpTrades(
      Math.min(Math.max(Number(limitRaw) || 25, 1), 50),
    );
    return { success: data.ok, data };
  }

  @Get('peek/:chain/:address')
  @ApiOperation({ summary: 'Why this signal — SM holders + 1d flow peek' })
  async peek(@Param('chain') chain: string, @Param('address') address: string) {
    const data = await this.desk.getSignalPeek(chain, address);
    return { success: true, data };
  }
}
