import { Injectable, Logger } from '@nestjs/common';

import { OpenAiService } from '../ai/openai.service';

export type ProactiveQuestion = {
  label: string;
  send: string;
};

export type ProactiveEntityHint = {
  kind?: 'token' | 'wallet' | 'tx' | null;
  symbol?: string | null;
  name?: string | null;
  address?: string | null;
  chain?: string | null;
};

/** User-facing capability list — no vendor / tool names. */
const SIC_CAPABILITIES = `
SIC can answer follow-ups about:
- Token security / honeypot / tax / mint / blacklist risk
- Holder concentration, whales, mean holding, top-% supply
- Smart-money buying / selling / accumulation
- DEX trades, buy vs sell volume, windowed trading stats
- Market movers, token snapshots, price / volume context
- Wallet funding, counterparties, related / cluster wallets, path tracing
- Address risk flags (mixer, drain, scam adjacency)
- Social / news buzz and narrative heat
- Opening a chart for a token
- Broader market overview and token search by name/ticker
`.trim();

const SYSTEM = `
You write exactly 3 proactive follow-up questions after SIC's last reply.

Return JSON only (no markdown fences):
{"questions":[{"label":"...","send":"..."},{"label":"...","send":"..."},{"label":"...","send":"..."}]}

Rules:
- label: short chip text, max ~58 characters, natural investigator tone
- send: full question the user will send next; keep the same subject (ticker, name, and/or address when known)
- Questions must be answerable with the SIC capabilities listed in the user message
- Do NOT repeat what was already asked or clearly answered
- Prefer three different angles (e.g. holders vs security vs smart money), not near-duplicates
- Never name third-party vendors, APIs, or internal tool names
- Never invent tickers or addresses that are not in the context
- If the thread is general (no token/wallet), suggest useful market / smart-money / narrative probes SIC can answer
`.trim();

@Injectable()
export class ProactiveQuestionsService {
  private readonly logger = new Logger(ProactiveQuestionsService.name);

  constructor(private readonly openai: OpenAiService) {}

  async suggest(input: {
    lastUser?: string | null;
    lastAssistant: string;
    entity?: ProactiveEntityHint | null;
    surface?: 'ask' | 'investigate';
  }): Promise<ProactiveQuestion[]> {
    const lastAssistant = input.lastAssistant.trim();
    if (!lastAssistant) return [];
    if (!this.openai.isConfigured()) return [];

    const lastUser = (input.lastUser ?? '').trim();
    const entity = input.entity ?? null;
    const userInput = [
      SIC_CAPABILITIES,
      '',
      `Surface: ${input.surface ?? 'ask'}`,
      entity
        ? `Known subject: ${JSON.stringify({
            kind: entity.kind ?? null,
            symbol: entity.symbol ?? null,
            name: entity.name ?? null,
            address: entity.address ?? null,
            chain: entity.chain ?? null,
          })}`
        : 'Known subject: none',
      '',
      `Last user message:\n${clip(lastUser, 1200) || '(none)'}`,
      '',
      `Last SIC reply:\n${clip(lastAssistant, 4500)}`,
    ].join('\n');

    try {
      const result = await this.openai.completeForJob(
        'proactive_questions',
        SYSTEM,
        userInput,
      );
      return parseQuestions(result.text);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'proactive questions failed';
      this.logger.warn(message);
      return [];
    }
  }
}

function clip(text: string, max: number) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function parseQuestions(raw: string): ProactiveQuestion[] {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return [];
  try {
    const parsed = JSON.parse(jsonText) as { questions?: unknown };
    if (!Array.isArray(parsed.questions)) return [];
    const out: ProactiveQuestion[] = [];
    for (const row of parsed.questions) {
      if (!row || typeof row !== 'object') continue;
      const label = String((row as { label?: unknown }).label ?? '').trim();
      const send = String((row as { send?: unknown }).send ?? '').trim();
      if (!label || !send) continue;
      if (out.some((item) => item.send === send || item.label === label)) continue;
      out.push({
        label: label.slice(0, 80),
        send: send.slice(0, 400),
      });
      if (out.length === 3) break;
    }
    return out;
  } catch {
    return [];
  }
}

function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]?.trim().startsWith('{')) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return null;
}
