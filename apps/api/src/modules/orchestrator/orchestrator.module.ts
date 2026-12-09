import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { AskModule } from '../ask/ask.module';
import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { ClassifyModule } from '../classify/classify.module';
import { EvidenceService } from '../evidence/evidence.service';
import { ProvidersModule } from '../providers/providers.module';
import { OrchestratorService } from './orchestrator.service';

@Module({
  imports: [ProvidersModule, AiModule, ClassifyModule, AskModule, CapabilitiesModule],
  providers: [OrchestratorService, EvidenceService],
  exports: [OrchestratorService, EvidenceService],
})
export class OrchestratorModule {}
