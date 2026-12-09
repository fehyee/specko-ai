import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { AskModule } from '../ask/ask.module';
import { AuthModule } from '../auth/auth.module';
import { OrchestratorModule } from '../orchestrator/orchestrator.module';
import { SearchResolverModule } from '../search-resolver/search-resolver.module';
import { InvestigationsController } from './investigations.controller';
import { InvestigationsService } from './investigations.service';

@Module({
  imports: [OrchestratorModule, SearchResolverModule, AiModule, AskModule, AuthModule],
  controllers: [InvestigationsController],
  providers: [InvestigationsService],
  exports: [InvestigationsService],
})
export class InvestigationsModule {}
