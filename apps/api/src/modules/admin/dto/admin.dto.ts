import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class AdminPaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;
}

export class AdminPatchUserDto {
  @ApiPropertyOptional({ enum: ['USER', 'ADMIN'] })
  @IsOptional()
  @IsIn(['USER', 'ADMIN'])
  role?: 'USER' | 'ADMIN';

  @ApiPropertyOptional({ enum: ['SUPER', 'OPERATIONS', 'SUPPORT'] })
  @IsOptional()
  @IsIn(['SUPER', 'OPERATIONS', 'SUPPORT'])
  adminTier?: 'SUPER' | 'OPERATIONS' | 'SUPPORT' | null;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: 'ACTIVE' | 'SUSPENDED';
}

export class AdminFeatureFlagDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  rolloutPercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  internalOnly?: boolean;
}

export class AdminCreateFeatureFlagDto extends AdminFeatureFlagDto {
  @ApiPropertyOptional()
  @IsString()
  key!: string;
}

export class AdminSettingsPatchDto {
  @IsString()
  key!: string;

  @IsObject()
  value!: Record<string, unknown>;
}

export class AdminRangeDto {
  @ApiPropertyOptional({ description: 'days lookback', default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}
