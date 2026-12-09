import { Module } from '@nestjs/common';

import { MarketModule } from '../market/market.module';
import { ProvidersModule } from '../providers/providers.module';
import { SmartMoneyModule } from '../smart-money/smart-money.module';
import { SocialController } from './social.controller';
import { SocialDeskService } from './social.service';

@Module({
  imports: [ProvidersModule, MarketModule, SmartMoneyModule],
  controllers: [SocialController],
  providers: [SocialDeskService],
  exports: [SocialDeskService],
})
export class SocialModule {}
