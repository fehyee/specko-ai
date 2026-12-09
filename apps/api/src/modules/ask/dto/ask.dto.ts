import { IsIn, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateAskThreadDto {
  @ApiPropertyOptional({ example: 'PEPE security questions' })
  @IsOptional()
  @IsString()
  title?: string;
}

export class SendAskMessageDto {
  @ApiProperty({ example: 'What is the contract address for PEPE on Ethereum?' })
  @IsString()
  @MinLength(1)
  content!: string;

  /** Research depth when Ask engine is Nansen Agent. Ignored for SIC engine. */
  @ApiPropertyOptional({ enum: ['fast', 'expert'], default: 'fast' })
  @IsOptional()
  @IsIn(['fast', 'expert'])
  agentMode?: 'fast' | 'expert';
}

export class ProactiveEntityDto {
  @ApiPropertyOptional({ enum: ['token', 'wallet', 'tx'] })
  @IsOptional()
  @IsIn(['token', 'wallet', 'tx'])
  kind?: 'token' | 'wallet' | 'tx';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  symbol?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  chain?: string;
}

export class ProactiveQuestionsDto {
  @ApiPropertyOptional({ description: 'Most recent user message' })
  @IsOptional()
  @IsString()
  lastUser?: string;

  @ApiProperty({ description: 'Most recent SIC assistant reply' })
  @IsString()
  @MinLength(1)
  lastAssistant!: string;

  @ApiPropertyOptional({ type: ProactiveEntityDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProactiveEntityDto)
  entity?: ProactiveEntityDto;

  @ApiPropertyOptional({ enum: ['ask', 'investigate'], default: 'ask' })
  @IsOptional()
  @IsIn(['ask', 'investigate'])
  surface?: 'ask' | 'investigate';
}
