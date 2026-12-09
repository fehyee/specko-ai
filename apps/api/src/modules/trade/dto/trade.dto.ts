import { IsInt, IsObject, IsOptional, IsString, Matches, Max, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';



export class SendTradeMessageDto {

  @ApiProperty({ example: 'Buy 0.1 SOL of EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' })

  @IsString()

  @MinLength(1)

  content!: string;



  @ApiPropertyOptional({ description: 'Optional chain scope from deep link' })

  @IsOptional()

  @IsString()

  chain?: string;

}



export class SwapQuoteDto {
  @ApiProperty({ example: 'eth' })
  @IsString()
  fromChain!: string;

  @ApiProperty({ example: 'sol' })
  @IsString()
  toChain!: string;

  @ApiProperty({ description: 'Token address, or native' })
  @IsString()
  fromToken!: string;

  @ApiProperty({ description: 'Token address, or native' })
  @IsString()
  toToken!: string;

  @ApiProperty({ example: '0.01', description: 'Human amount of the source token' })
  @IsString()
  @MinLength(1)
  amount!: string;

  @ApiPropertyOptional({
    example: 50,
    description: 'Slippage in basis points (50 = 0.5%). Default 50. Max 500 (5%).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  slippageBps?: number;
}

export class SwapExecuteDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  confirmId!: string;
}

export class ConfirmTradeActionDto {

  @ApiProperty({ description: 'Trade message id containing the confirm card' })

  @IsString()

  @MinLength(1)

  messageId!: string;



  @ApiProperty({ description: 'Confirm card payload id' })

  @IsString()

  @MinLength(1)

  confirmId!: string;



  @ApiPropertyOptional()

  @IsOptional()

  @IsObject()

  edits?: Record<string, unknown>;



  @ApiPropertyOptional({ description: 'Authenticator code, required when 2FA is on and this confirm is a withdrawal' })

  @IsOptional()

  @IsString()

  @Matches(/^\d{6}$/)

  totpCode?: string;

}



export class CancelStrategyOrderDto {

  @ApiProperty({ example: 'sol' })

  @IsString()

  chain!: string;



  @ApiProperty()

  @IsString()

  orderId!: string;

}



export class AddWithdrawWhitelistDto {

  @ApiProperty({ example: 'sol' })

  @IsString()

  chain!: string;



  @ApiProperty()

  @IsString()

  address!: string;



  @ApiPropertyOptional()

  @IsOptional()

  @IsString()

  label?: string;

}


