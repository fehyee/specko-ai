/**
 * AI job tiers from Project Bible/06-ai-architecture.md
 * Mapped to current OpenAI API model IDs (overridable via env).
 */
export type ModelTier = 'nano' | 'mini' | 'full';

export type AiJob =
  // Nano — planning / routing / light summarization
  | 'classify_query'
  | 'plan_investigation'
  | 'summarize_evidence'
  | 'route_prompt'
  | 'proactive_questions'
  | 'chat_title'
  // Mini — everyday explanations
  | 'follow_up'
  | 'ask_chat'
  | 'investigation_summary'
  | 'report_edit'
  | 'daily_explanation'
  // Full — deep / final / complex
  | 'deep_investigation'
  | 'final_report'
  | 'complex_reasoning'
  | 'cross_investigation';

export type PromptVersion =
  | 'investigation-v1'
  | 'follow-up-v1'
  | 'ask-v1'
  | 'report-v1'
  | 'summary-v1';

export const JOB_TIER: Record<AiJob, ModelTier> = {
  classify_query: 'nano',
  plan_investigation: 'nano',
  summarize_evidence: 'nano',
  route_prompt: 'nano',
  proactive_questions: 'nano',
  chat_title: 'nano',

  follow_up: 'mini',
  ask_chat: 'full',
  investigation_summary: 'mini',
  report_edit: 'mini',
  daily_explanation: 'mini',

  deep_investigation: 'full',
  final_report: 'full',
  complex_reasoning: 'full',
  cross_investigation: 'full',
};

export const PROMPT_JOB: Record<PromptVersion, AiJob> = {
  'investigation-v1': 'deep_investigation',
  'follow-up-v1': 'follow_up',
  'ask-v1': 'ask_chat',
  'summary-v1': 'investigation_summary',
  'report-v1': 'final_report',
};

export const DEFAULT_MODELS: Record<ModelTier, string> = {
  nano: 'gpt-5.4-nano',
  mini: 'gpt-5.4-mini',
  full: 'gpt-5.5',
};
