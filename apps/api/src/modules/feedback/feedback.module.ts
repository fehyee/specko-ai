import { Module } from '@nestjs/common';

import { RolesGuard } from '../../common/roles.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

@Module({
  imports: [PrismaModule],
  controllers: [FeedbackController],
  providers: [FeedbackService, RolesGuard],
  exports: [FeedbackService],
})
export class FeedbackModule {}
