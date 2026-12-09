import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class TokenScreenerDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  chains?: string[];

  @IsOptional()
  @IsIn(['5m', '10m', '1h', '6h', '24h', '7d', '30d'])
  timeframe?: string;

  @IsOptional()
  @IsIn(['all', 'sm', 'whale', 'public_figure', 'trending'])
  traderType?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeStablecoins?: boolean;

  @IsOptional()
  @IsIn([
    'volume',
    'buy_volume',
    'sell_volume',
    'price_change',
    'market_cap_usd',
    'liquidity',
    'netflow',
    'nof_traders',
    'token_age_days',
  ])
  orderBy?: string;

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  orderDirection?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minMarketCap?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxMarketCap?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minVolume?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minLiquidity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minPriceChange?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxTokenAgeDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number;
}
