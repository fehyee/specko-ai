import { Module } from '@nestjs/common';

import { RolesGuard } from '../../common/roles.guard';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { OrchestratorModule } from '../orchestrator/orchestrator.module';
import { ProvidersModule } from '../providers/providers.module';
import { AdminController } from './admin.controller';
import { AdminOpsService } from './admin-ops.service';
import { AdminService } from './admin.service';

@Module({
  imports: [AuthModule, AiModule, OrchestratorModule, ProvidersModule],
  controllers: [AdminController],
  providers: [AdminService, AdminOpsService, RolesGuard],
  exports: [AdminOpsService],
})
export class AdminModule {}
