import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module';
import { ProvidersModule } from '../providers/providers.module';
import { GmgnOpenApiClient } from './providers/gmgn/gmgn-openapi.client';
import { GmgnExecutionProvider } from './providers/gmgn-execution.provider';
import { LifiOpenApiClient } from './providers/lifi/lifi-openapi.client';
import { JupiterOpenApiClient } from './providers/jupiter/jupiter-openapi.client';
import { JupiterTriggerClient } from './providers/jupiter/jupiter-trigger.client';
import { LifiTurnkeyExecutionProvider } from './providers/lifi-turnkey-execution.provider';
import { TurnkeyWalletService } from './providers/turnkey/turnkey-wallet.service';
import { TradeAgentService } from './trade-agent.service';
import { TradeController } from './trade.controller';
import { TradeService } from './trade.service';
import { CopyTradePollerService } from './copy-trade.poller';
import { StrategyOrderPollerService } from './strategy-order.poller';
import { RobinhoodBlockscoutClient } from './providers/robinhood/blockscout.client';

@Module({
  imports: [PlatformModule, ProvidersModule],
  controllers: [TradeController],
  providers: [
    TradeService,
    TradeAgentService,
    GmgnOpenApiClient,
    GmgnExecutionProvider,
    LifiOpenApiClient,
    JupiterOpenApiClient,
    JupiterTriggerClient,
    TurnkeyWalletService,
    LifiTurnkeyExecutionProvider,
    RobinhoodBlockscoutClient,
    CopyTradePollerService,
    StrategyOrderPollerService,
  ],
  exports: [TradeService],
})
export class TradeModule {}
