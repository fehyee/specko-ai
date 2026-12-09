import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InvestigationType } from '@prisma/client';

export class CreateInvestigationDto {
  @ApiProperty({ example: 'Investigate this Solana wallet' })
  @IsString()
  @MinLength(1)
  query!: string;

  @ApiPropertyOptional({ example: 'Wallet deep dive' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ enum: InvestigationType })
  @IsOptional()
  @IsEnum(InvestigationType)
  type?: InvestigationType;

  @ApiPropertyOptional({ example: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg' })
  @IsOptional()
  @IsString()
  target?: string;

  @ApiPropertyOptional({
    description: 'When resolving an ambiguous name, pass the chosen contract/wallet.',
    example: '0x6982508145454Ce325dDbE47a25d4ec3d2311933',
  })
  @IsOptional()
  @IsString()
  selectedAddress?: string;

  @ApiPropertyOptional({ example: 'ethereum' })
  @IsOptional()
  @IsString()
  selectedChain?: string;

  @ApiPropertyOptional({ example: 'token', description: 'token | wallet | contract' })
  @IsOptional()
  @IsString()
  selectedType?: string;
}

export class AddMessageDto {
  @ApiProperty({ example: 'What is the risk profile of this wallet?' })
  @IsString()
  @MinLength(1)
  content!: string;
}
