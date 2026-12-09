import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { SmartMoneyController } from './smart-money.controller';
import { SmartMoneyDeskService } from './smart-money.service';

@Module({
  imports: [ProvidersModule],
  controllers: [SmartMoneyController],
  providers: [SmartMoneyDeskService],
  exports: [SmartMoneyDeskService],
})
export class SmartMoneyModule {}
