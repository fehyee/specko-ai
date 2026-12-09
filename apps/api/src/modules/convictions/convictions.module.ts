import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { TradeModule } from '../trade/trade.module';
import { ConvictionsController } from './convictions.controller';
import { ConvictionsPublicController } from './convictions-public.controller';
import { ConvictionsService } from './convictions.service';

@Module({
  imports: [TradeModule, ProvidersModule],
  controllers: [ConvictionsController, ConvictionsPublicController],
  providers: [ConvictionsService],
  exports: [ConvictionsService],
})
export class ConvictionsModule {}
