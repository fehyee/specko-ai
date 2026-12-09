import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { ProvidersModule } from '../providers/providers.module';
import { SearchResolverModule } from '../search-resolver/search-resolver.module';
import { AskAgentService } from './ask-agent.service';
import { AskController } from './ask.controller';
import { AskService } from './ask.service';
import { AskToolsService } from './ask-tools.service';
import { NansenAgentService } from './nansen-agent.service';
import { ProactiveQuestionsService } from './proactive-questions.service';

@Module({
  imports: [AiModule, AuthModule, ProvidersModule, SearchResolverModule, CapabilitiesModule],
  controllers: [AskController],
  providers: [
    AskService,
    AskAgentService,
    AskToolsService,
    NansenAgentService,
    ProactiveQuestionsService,
  ],
  exports: [AskAgentService, AskToolsService],
})
export class AskModule {}
