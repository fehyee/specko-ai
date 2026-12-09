import { Injectable } from '@nestjs/common';

import {
  AiJob,
  DEFAULT_MODELS,
  JOB_TIER,
  ModelTier,
  PROMPT_JOB,
  PromptVersion,
} from './ai-jobs';

export interface ModelResolution {
  job: AiJob;
  tier: ModelTier;
  model: string;
  promptVersion?: PromptVersion;
}

@Injectable()
export class ModelRouterService {
  resolveJob(job: AiJob): ModelResolution {
    const tier = JOB_TIER[job];
    return {
      job,
      tier,
      model: this.modelForTier(tier),
    };
  }

  resolvePrompt(promptVersion: PromptVersion): ModelResolution {
    const job = PROMPT_JOB[promptVersion];
    return {
      ...this.resolveJob(job),
      promptVersion,
    };
  }

  modelForTier(tier: ModelTier): string {
    const fromEnv = this.envModel(tier);
    return fromEnv || DEFAULT_MODELS[tier];
  }

  /** List configured models for smoke / admin introspection. */
  catalog(): Record<ModelTier, string> {
    return {
      nano: this.modelForTier('nano'),
      mini: this.modelForTier('mini'),
      full: this.modelForTier('full'),
    };
  }

  private envModel(tier: ModelTier): string | undefined {
    const map: Record<ModelTier, string | undefined> = {
      nano: process.env.OPENAI_MODEL_NANO,
      mini: process.env.OPENAI_MODEL_MINI,
      // OPENAI_MODEL kept as alias for full (backward compatible)
      full: process.env.OPENAI_MODEL_FULL || process.env.OPENAI_MODEL,
    };
    const value = map[tier]?.trim();
    return value || undefined;
  }
}
