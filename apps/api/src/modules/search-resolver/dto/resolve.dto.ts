import { IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ResolveQueryDto {
  @ApiProperty({ example: 'PEPE' })
  @IsString()
  @MinLength(1)
  query!: string;

  @ApiPropertyOptional({
    description: 'When set, pick this address from candidates (or force-resolve).',
    example: '0x6982508145454Ce325dDbE47a25d4ec3d2311933',
  })
  @IsOptional()
  @IsString()
  selectedAddress?: string;

  @ApiPropertyOptional({ example: 'ethereum' })
  @IsOptional()
  @IsString()
  selectedChain?: string;

  @ApiPropertyOptional({
    description: 'Entity type when the user picked a probed possibility (token vs wallet).',
    example: 'token',
  })
  @IsOptional()
  @IsString()
  selectedType?: string;
}
