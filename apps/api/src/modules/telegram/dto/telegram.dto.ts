import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { SIZE_MODES } from '../../convictions/conviction.types';

export class PatchTelegramSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoPost?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyOnFill?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  postToDm?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  skipStables?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minUsd?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mintAllowlist?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mintBlocklist?: string[];

  @ApiPropertyOptional({ enum: SIZE_MODES })
  @IsOptional()
  @IsIn(SIZE_MODES)
  sizeMode?: (typeof SIZE_MODES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  liveStatus?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showPnl?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(280)
  noteTemplate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  captionTemplate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  includePrice?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  includeMcap?: boolean;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  quietHoursStart?: string | null;

  @ApiPropertyOptional({ example: '08:00' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  quietHoursEnd?: string | null;
}

export class TelegramMiniAppSessionDto {
  @ApiProperty()
  @IsString()
  initData!: string;
}

export class PatchTelegramDestinationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class ClaimTelegramDestinationDto {
  @ApiProperty({ example: '@mychannel' })
  @IsString()
  @MaxLength(128)
  chat!: string;
}
