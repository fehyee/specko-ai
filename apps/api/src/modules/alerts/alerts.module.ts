import { Module } from '@nestjs/common';

import { EmailModule } from '../email/email.module';
import { GraphModule } from '../graph/graph.module';
import { SmartMoneyModule } from '../smart-money/smart-money.module';
import { AlertsController } from './alerts.controller';
import { AlertsPollerService } from './alerts-poller.service';
import { AlertsService } from './alerts.service';

@Module({
  imports: [EmailModule, SmartMoneyModule, GraphModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertsPollerService],
  exports: [AlertsService],
})
export class AlertsModule {}
