import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { SIZE_MODES } from '../conviction.types';

export class ConvictionDisclosureDto {
  @ApiPropertyOptional({ enum: SIZE_MODES, default: 'bucket' })
  @IsOptional()
  @IsIn(SIZE_MODES)
  sizeMode?: (typeof SIZE_MODES)[number];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  liveStatus?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showPnl?: boolean;

  @ApiPropertyOptional({ maxLength: 280 })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(280)
  note?: string | null;
}

export class CreateConvictionDto {
  @ApiProperty({ example: 'sol' })
  @IsString()
  @MinLength(1)
  chain!: string;

  @ApiPropertyOptional({ description: 'Token mint / contract. Required unless executionOrderId is set.' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  tokenMint?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  tokenSymbol?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  tokenName?: string;

  @ApiPropertyOptional({
    description: 'ExecutionOrder UUID or provider order / tx id from a filled Specko buy.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  executionOrderId?: string;

  @ApiPropertyOptional({ type: ConvictionDisclosureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ConvictionDisclosureDto)
  disclosure?: ConvictionDisclosureDto;
}

export class PatchConvictionDto {
  @ApiPropertyOptional({ type: ConvictionDisclosureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ConvictionDisclosureDto)
  disclosure?: ConvictionDisclosureDto;

  @ApiPropertyOptional({ enum: ['REVOKED'] })
  @IsOptional()
  @IsIn(['REVOKED'])
  status?: 'REVOKED';
}
