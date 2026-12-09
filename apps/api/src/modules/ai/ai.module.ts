import { Module } from '@nestjs/common';

import { AiUsageService } from '../admin/ai-usage.service';
import { ChatTitleService } from './chat-title.service';
import { ContextBuilderService } from './context-builder.service';
import { ModelRouterService } from './model-router.service';
import { OpenAiService } from './openai.service';

@Module({
  providers: [
    ModelRouterService,
    OpenAiService,
    ContextBuilderService,
    AiUsageService,
    ChatTitleService,
  ],
  exports: [
    ModelRouterService,
    OpenAiService,
    ContextBuilderService,
    AiUsageService,
    ChatTitleService,
  ],
})
export class AiModule {}
