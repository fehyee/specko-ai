import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';

import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';



import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import {

  AddWithdrawWhitelistDto,

  CancelStrategyOrderDto,

  ConfirmTradeActionDto,

  SendTradeMessageDto,

  SwapExecuteDto,

  SwapQuoteDto,

} from './dto/trade.dto';

import { TRADE_CHAIN_MATRIX } from './trade-chain-matrix';

import { GMGN_WITHDRAW_HANDOFF_URL } from './providers/gmgn-execution.provider';

import { TradeService } from './trade.service';



@ApiTags('trade')

@ApiBearerAuth()

@UseGuards(JwtAuthGuard)

@Controller('trade')

export class TradeController {

  constructor(private readonly tradeService: TradeService) {}



  @Get('bootstrap')

  @ApiOperation({ summary: 'Specko Trade bootstrap — session, account, rail snapshot' })

  async bootstrap(@CurrentUser() user: AuthUser) {

    const data = await this.tradeService.bootstrap(user.userId, user.role);

    return { success: true, data };

  }



  @Get('positions')

  @ApiOperation({ summary: 'Live positions with unrealized P&L (sol | robinhood | eth | bsc)' })

  async positions(
    @CurrentUser() user: AuthUser,
    @Query('chain') chain?: string,
  ) {

    const data = await this.tradeService.listPositions(
      user.userId,
      user.role,
      chain ?? 'sol',
    );

    return { success: true, data };

  }



  @Get('chains')

  @ApiOperation({ summary: 'Chain capability matrix for Specko Trade' })

  async chains(@CurrentUser() user: AuthUser) {

    await this.tradeService.bootstrap(user.userId, user.role);

    return {

      success: true,

      data: { chains: TRADE_CHAIN_MATRIX, gmgnHandoffUrl: GMGN_WITHDRAW_HANDOFF_URL },

    };

  }



  @Get('deposit')

  @ApiOperation({ summary: 'Deposit addresses for hosted trading wallets' })

  async deposit(@CurrentUser() user: AuthUser) {

    const data = await this.tradeService.getDepositAddresses(user.userId, user.role);

    return { success: true, data };

  }



  @Post('enable')

  @ApiOperation({ summary: 'Enable hosted trading account for current user' })

  async enable(@CurrentUser() user: AuthUser) {

    const data = await this.tradeService.enableTrading(user.userId, user.role);

    return { success: true, data };

  }



  @Get('swap/tokens')

  @ApiOperation({ summary: 'Tokens available for a custody-wallet cross-chain swap' })

  async swapTokens(@CurrentUser() user: AuthUser, @Query('chain') chain?: string) {

    const data = await this.tradeService.listSwapTokens(user.userId, user.role, chain ?? 'eth');

    return { success: true, data };

  }



  @Get('swap/token')

  @ApiOperation({ summary: 'Resolve a pasted token address for the cross-chain swap desk' })

  async swapTokenLookup(

    @CurrentUser() user: AuthUser,

    @Query('chain') chain?: string,

    @Query('token') token?: string,

  ) {

    const data = await this.tradeService.lookupSwapToken(

      user.userId,

      user.role,

      chain ?? 'eth',

      token ?? '',

    );

    return { success: true, data };

  }



  @Post('swap/quote')

  @ApiOperation({ summary: 'Quote a cross-chain swap from the SIC custody wallet' })

  async swapQuote(@CurrentUser() user: AuthUser, @Body() dto: SwapQuoteDto) {

    const data = await this.tradeService.quoteDeskSwap(user.userId, user.role, dto);

    return { success: true, data };

  }



  @Post('swap/execute')

  @ApiOperation({ summary: 'Execute a quoted cross-chain swap from the SIC custody wallet' })

  async swapExecute(@CurrentUser() user: AuthUser, @Body() dto: SwapExecuteDto) {

    const data = await this.tradeService.executeDeskSwap(user.userId, user.role, dto);

    return { success: true, data };

  }



  @Post('messages')

  @ApiOperation({ summary: 'Send a trade chat message (text-only v1)' })

  async sendMessage(@CurrentUser() user: AuthUser, @Body() dto: SendTradeMessageDto) {

    const data = await this.tradeService.sendMessage(user.userId, user.role, dto);

    return { success: true, data };

  }



  @Post('confirm')

  @ApiOperation({ summary: 'Confirm a trade card action (swap, strategy, copy, withdraw)' })

  async confirm(@CurrentUser() user: AuthUser, @Body() dto: ConfirmTradeActionDto) {

    const data = await this.tradeService.confirmAction(user.userId, user.role, dto);

    return { success: true, data };

  }



  @Post('strategy/cancel')

  @ApiOperation({ summary: 'Cancel a strategy order from account rail' })

  async cancelStrategy(@CurrentUser() user: AuthUser, @Body() dto: CancelStrategyOrderDto) {

    const data = await this.tradeService.cancelStrategyOrder(user.userId, user.role, dto);

    return { success: true, data };

  }



  @Post('copy-tasks/:id/pause')

  @ApiOperation({ summary: 'Pause an armed copy trade task' })

  async pauseCopy(@CurrentUser() user: AuthUser, @Param('id') id: string) {

    const data = await this.tradeService.pauseCopyTask(user.userId, user.role, id);

    return { success: true, data };

  }



  @Post('copy-tasks/:id/stop')

  @ApiOperation({ summary: 'Stop a copy trade task' })

  async stopCopy(@CurrentUser() user: AuthUser, @Param('id') id: string) {

    const data = await this.tradeService.stopCopyTask(user.userId, user.role, id);

    return { success: true, data };

  }



  @Post('withdraw/whitelist')

  @ApiOperation({ summary: 'Add address to withdraw allowlist' })

  async whitelist(@CurrentUser() user: AuthUser, @Body() dto: AddWithdrawWhitelistDto) {

    const data = await this.tradeService.addWithdrawWhitelist(user.userId, user.role, dto);

    return { success: true, data };

  }

}


