import { Injectable, Logger } from '@nestjs/common';

import { publicAiError } from '../../common/provider-privacy';
import { AiUsageService } from '../admin/ai-usage.service';
import { AiJob, PromptVersion } from './ai-jobs';
import { getPromptTemplate } from './investigation.prompt';
import { ModelResolution, ModelRouterService } from './model-router.service';

interface ResponsesApiOutput {
  id?: string;
  status?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
  output_text?: string;
  error?: { message?: string };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
}

export interface AiCompletionResult {
  text: string;
  model: string;
  tier: string;
  job: AiJob;
  promptVersion?: PromptVersion;
  responseId?: string;
}

@Injectable()
export class OpenAiService {
  private readonly logger = new Logger(OpenAiService.name);
  private readonly baseUrl = 'https://api.openai.com/v1/responses';

  constructor(
    private readonly modelRouter: ModelRouterService,
    private readonly aiUsage: AiUsageService,
  ) {}

  isConfigured() {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }

  /** @deprecated Prefer modelRouter.catalog().full — kept for callers expecting a single model. */
  getModel() {
    return this.modelRouter.modelForTier('full');
  }

  async explainInvestigation(userInput: string): Promise<AiCompletionResult> {
    return this.completeForPrompt('investigation-v1', userInput);
  }

  async followUp(userInput: string): Promise<AiCompletionResult> {
    return this.completeForPrompt('follow-up-v1', userInput);
  }

  async summarizeInvestigation(userInput: string): Promise<AiCompletionResult> {
    return this.completeForPrompt('summary-v1', userInput);
  }

  async finalReport(userInput: string): Promise<AiCompletionResult> {
    return this.completeForPrompt('report-v1', userInput);
  }

  async completeForPrompt(
    promptVersion: PromptVersion,
    userInput: string,
  ): Promise<AiCompletionResult> {
    const resolution = this.modelRouter.resolvePrompt(promptVersion);
    const system = getPromptTemplate(promptVersion).system;
    return this.complete({ resolution, system, userInput });
  }

  async completeForJob(
    job: AiJob,
    system: string,
    userInput: string,
  ): Promise<AiCompletionResult> {
    const resolution = this.modelRouter.resolveJob(job);
    return this.complete({ resolution, system, userInput });
  }

  private async complete(input: {
    resolution: ModelResolution;
    system: string;
    userInput: string;
  }): Promise<AiCompletionResult> {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const { resolution, system, userInput } = input;
    this.logger.log(
      `OpenAI ${resolution.job} → tier=${resolution.tier} model=${resolution.model}`,
    );

    const started = Date.now();
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: resolution.model,
        store: true,
        input: [
          { role: 'system', content: system },
          { role: 'user', content: userInput },
        ],
      }),
    });

    const raw = (await response.json()) as ResponsesApiOutput;
    const latencyMs = Date.now() - started;
    if (!response.ok) {
      const message = raw.error?.message ?? `OpenAI HTTP ${response.status}`;
      this.logger.error(message);
      void this.aiUsage.record({
        job: resolution.job,
        model: resolution.model,
        tier: resolution.tier,
        latencyMs,
        status: 'error',
        meta: { message },
      });
      throw new Error(publicAiError(message));
    }

    const text = this.extractText(raw);
    if (!text) {
      throw new Error('OpenAI returned an empty response');
    }

    void this.aiUsage.record({
      job: resolution.job,
      model: resolution.model,
      tier: resolution.tier,
      promptTokens: raw.usage?.input_tokens ?? 0,
      completionTokens: raw.usage?.output_tokens ?? 0,
      latencyMs,
      status: 'ok',
      meta: { responseId: raw.id, promptVersion: resolution.promptVersion },
    });

    return {
      text,
      model: resolution.model,
      tier: resolution.tier,
      job: resolution.job,
      promptVersion: resolution.promptVersion,
      responseId: raw.id,
    };
  }

  private extractText(payload: ResponsesApiOutput): string {
    if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
      return payload.output_text.trim();
    }

    const chunks: string[] = [];
    for (const item of payload.output ?? []) {
      for (const part of item.content ?? []) {
        if (part.type === 'output_text' && part.text?.trim()) {
          chunks.push(part.text.trim());
        }
      }
    }
    return chunks.join('\n\n').trim();
  }
}
