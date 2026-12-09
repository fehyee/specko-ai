import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateWatchlistDto {
  @ApiProperty({ example: 'My Top Picks' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name!: string;
}

export class AddWatchlistItemDto {
  @ApiProperty({ example: 'token', description: 'Entity kind: wallet | token | contract | …' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  kind!: string;

  @ApiProperty({ example: 'JUP' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  title!: string;

  @ApiPropertyOptional({ example: 'Jupiter · Solana' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  subtitle?: string;

  @ApiPropertyOptional({ example: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  address?: string;

  @ApiPropertyOptional({ example: 'solana' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  chainId?: string;
}

export class ToggleWatchlistItemDto extends AddWatchlistItemDto {
  @ApiPropertyOptional({
    description: 'Target list id. Defaults to the user default list.',
  })
  @IsOptional()
  @IsUUID()
  watchlistId?: string;
}
