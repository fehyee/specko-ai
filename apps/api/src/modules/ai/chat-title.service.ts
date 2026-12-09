import { Injectable, Logger } from '@nestjs/common';

import { OpenAiService } from './openai.service';

const SYSTEM = `
You name SIC chats and investigations.

Return ONLY a short title (3–7 words). No quotes, no trailing punctuation, no markdown.
Rules:
- Capture the subject (token, wallet, tx, theme) — not a verbatim paste of the user message
- Prefer readable names: "PEPE holder risk", "Base whale funding", "Smart money inflows"
- Shorten long addresses (keep first 6 + last 4 if needed)
- Never invent tickers or chains that are not implied by the input
- Never name vendors or APIs
`.trim();

@Injectable()
export class ChatTitleService {
  private readonly logger = new Logger(ChatTitleService.name);

  constructor(private readonly openai: OpenAiService) {}

  async suggest(input: {
    surface: 'ask' | 'investigate';
    userMessage: string;
    hint?: string | null;
  }): Promise<string> {
    const fallback = this.fallbackTitle(input.hint || input.userMessage);
    if (!this.openai.isConfigured()) return fallback;

    const userInput = [
      `Surface: ${input.surface}`,
      input.hint?.trim() ? `Hint: ${input.hint.trim()}` : null,
      `User message:\n${clip(input.userMessage.trim(), 800)}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const result = await this.openai.completeForJob('chat_title', SYSTEM, userInput);
      const cleaned = cleanTitle(result.text);
      return cleaned || fallback;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'title failed';
      this.logger.warn(message);
      return fallback;
    }
  }

  fallbackTitle(raw: string) {
    const trimmed = raw.trim().replace(/\s+/g, ' ');
    if (!trimmed) return 'New chat';
    return trimmed.length > 48 ? `${trimmed.slice(0, 45)}…` : trimmed;
  }
}

function clip(text: string, max: number) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function cleanTitle(raw: string) {
  let text = raw.trim();
  text = text.replace(/^```(?:\w+)?\s*([\s\S]*?)```$/u, '$1').trim();
  text = text.split('\n')[0]?.trim() ?? '';
  text = text.replace(/^["'`]+|["'`]+$/gu, '').trim();
  text = text.replace(/[.!?]+$/u, '').trim();
  if (!text) return '';
  if (text.length > 56) text = `${text.slice(0, 53).trim()}…`;
  return text;
}
