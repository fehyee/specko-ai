import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { ConvictionsModule } from '../convictions/convictions.module';
import { TelegramApi } from './telegram-api';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramController } from './telegram.controller';
import { TelegramService } from './telegram.service';

@Module({
  imports: [AuthModule, ConvictionsModule],
  controllers: [TelegramController],
  providers: [TelegramApi, TelegramService, TelegramBotService],
  exports: [TelegramService],
})
export class TelegramModule {}
