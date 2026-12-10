import { Injectable, Logger } from '@nestjs/common';

import {
  publicAiError,
  scrubAskProse,
  scrubAskProseChunk,
  scrubVendorNames,
} from '../../common/provider-privacy';

export type NansenAgentMode = 'fast' | 'expert';

export type NansenAgentStreamEvent =
  | { type: 'status'; message: string }
  | { type: 'token'; text: string }
  | { type: 'tool.start'; name: string }
  | { type: 'tool.end'; name: string }
  | { type: 'error'; message: string };

@Injectable()
export class NansenAgentService {
  private readonly logger = new Logger(NansenAgentService.name);
  private readonly baseUrl = (
    process.env.NANSEN_API_BASE_URL || 'https://api.nansen.ai'
  ).replace(/\/$/, '');

  isConfigured(): boolean {
    return Boolean(process.env.NANSEN_API_KEY?.trim());
  }

  /**
   * Stream a research answer from Nansen Agent and map events into Ask Specko's shape.
   * Vendor names are scrubbed before anything reaches the client.
   */
  async run(input: {
    text: string;
    mode: NansenAgentMode;
    conversationId?: string | null;
    onEvent: (event: NansenAgentStreamEvent) => void;
  }): Promise<{
    text: string;
    conversationId: string | null;
    toolNames: string[];
    mode: NansenAgentMode;
  }> {
    const apiKey = process.env.NANSEN_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('NANSEN_API_KEY is not configured');
    }

    const mode: NansenAgentMode = input.mode === 'expert' ? 'expert' : 'fast';
    const path = mode === 'expert' ? '/api/v1/agent/expert' : '/api/v1/agent/fast';
    const url = `${this.baseUrl}${path}`;

    input.onEvent({
      type: 'status',
      message: mode === 'expert' ? 'Running deep analysis…' : 'Reading your question…',
    });

    const body: Record<string, string> = {
      text: [
        'You are Specko AI on specko.ai — a crypto investigation assistant.',
        'Answer only the research question. Do not introduce yourself as another brand.',
        'Never mention third-party analytics vendors by name. Never discuss who “powers” you or compare brands.',
        'If the user asks who you are or about other platforms, say only: you are Specko AI at specko.ai.',
        'Do not emit nansen.ai links or product names like Token God Mode.',
        'When you link a token or wallet, use a relative path: /app/tokens/{chain}/{address} or /app/wallets/{chain}/{address}.',
        'Never use sicweb3.com, specko.ai, or any other absolute product URL.',
        '',
        'User message:',
        input.text,
      ].join('\n'),
    };
    if (input.conversationId?.trim()) {
      body.conversation_id = input.conversationId.trim();
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        apikey: apiKey,
        'NANSEN-API-KEY': apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(mode === 'expert' ? 180_000 : 90_000),
    });

    if (!response.ok || !response.body) {
      const rawText = await response.text().catch(() => '');
      this.logger.warn(`Nansen agent ${mode} HTTP ${response.status}: ${rawText.slice(0, 400)}`);
      throw new Error(publicAiError(rawText || `HTTP ${response.status}`));
    }

    const headerConversationId = headerValue(
      response.headers,
      'x-conversation-id',
      'conversation-id',
    );

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let conversationId: string | null =
      input.conversationId?.trim() || headerConversationId || null;
    const toolNames: string[] = [];
    const seenTools = new Set<string>();
    const eventCounts = new Map<string, number>();
    let frames = 0;
    let parseMisses = 0;
    const sampleTypes: string[] = [];

    const ingest = (raw: Record<string, unknown>, sseEventName: string) => {
      frames += 1;
      const type = (
        (typeof raw.type === 'string' && raw.type) ||
        sseEventName ||
        ''
      ).trim();
      if (type) {
        eventCounts.set(type, (eventCounts.get(type) ?? 0) + 1);
        if (sampleTypes.length < 8 && !sampleTypes.includes(type)) sampleTypes.push(type);
      }

      const id = extractConversationId(raw);
      if (id) conversationId = id;

      const delta = extractDeltaText(raw, type);
      if (delta !== null && delta.length > 0) {
        const piece = scrubAskProseChunk(delta);
        text += piece;
        if (piece.length > 0) input.onEvent({ type: 'token', text: piece });
      }

      const toolName = extractToolName(raw, type);
      if (toolName) {
        const label = scrubVendorNames(toolName, 'intel');
        if (!seenTools.has(label)) {
          seenTools.add(label);
          toolNames.push(label);
          input.onEvent({ type: 'status', message: 'Gathering on-chain intel…' });
          input.onEvent({ type: 'tool.start', name: 'sic_live_intel' });
          input.onEvent({ type: 'tool.end', name: 'sic_live_intel' });
        }
      }

      if (type === 'error' || typeof raw.error === 'string') {
        const message = publicAiError(
          typeof raw.error === 'string'
            ? raw.error
            : typeof raw.message === 'string'
              ? raw.message
              : 'Upstream agent error',
        );
        input.onEvent({ type: 'error', message });
        throw new Error(message);
      }
    };

    const consumeBuffer = (flush: boolean) => {
      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = flush ? '' : (chunks.pop() ?? '');
      for (const chunk of chunks) {
        if (!chunk.trim()) continue;
        const parsed = parseStreamChunk(chunk);
        if (!parsed) {
          parseMisses += 1;
          continue;
        }
        for (const item of parsed) ingest(item.row, item.eventName);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        consumeBuffer(true);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      consumeBuffer(false);
    }

    if (!conversationId && input.conversationId?.trim()) {
      conversationId = input.conversationId.trim();
    } else if (!conversationId) {
      this.logger.warn(
        `Nansen agent finished without conversation_id — follow-ups may lose thread (frames=${frames} types=${sampleTypes.join(',') || 'none'})`,
      );
    }

    const cleaned = scrubAskProse(text).trim();
    if (!cleaned) {
      const typeSummary = [...eventCounts.entries()]
        .map(([k, v]) => `${k}:${v}`)
        .join(',') || 'none';
      this.logger.error(
        `Nansen agent empty answer mode=${mode} frames=${frames} misses=${parseMisses} types=${typeSummary}`,
      );
      throw new Error(
        frames === 0
          ? 'Specko AI did not receive a research stream. Please try again.'
          : 'Specko AI returned an empty answer. Please try again.',
      );
    }

    return {
      text: cleaned,
      conversationId,
      toolNames,
      mode,
    };
  }
}

function headerValue(headers: Headers, ...names: string[]): string | null {
  for (const name of names) {
    const value = headers.get(name)?.trim();
    if (value) return value;
  }
  return null;
}

function parseStreamChunk(
  chunk: string,
): Array<{ eventName: string; row: Record<string, unknown> }> | null {
  const trimmed = chunk.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return null;

  let eventName = '';
  const dataLines: string[] = [];
  let sawSse = false;

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(':')) continue;
    if (/^event:/i.test(line)) {
      sawSse = true;
      eventName = line.replace(/^event:/i, '').trim();
      continue;
    }
    if (/^data:/i.test(line)) {
      sawSse = true;
      let value = line.replace(/^data:/i, '');
      if (value.startsWith(' ')) value = value.slice(1);
      dataLines.push(value);
      continue;
    }
    if (/^(id|retry):/i.test(line)) {
      sawSse = true;
    }
  }

  const payload = sawSse ? dataLines.join('\n').trim() : trimmed;
  if (!payload || payload === '[DONE]') return null;

  const rows = parseJsonPayload(payload);
  if (!rows.length) return null;
  return rows.map((row) => ({ eventName, row }));
}

function parseJsonPayload(payload: string): Record<string, unknown>[] {
  try {
    const data = JSON.parse(payload) as unknown;
    return asRowList(data);
  } catch {
    // NDJSON / concatenated objects in one frame
    const rows: Record<string, unknown>[] = [];
    for (const line of payload.split(/\r?\n/)) {
      const piece = line.trim();
      if (!piece || piece === '[DONE]') continue;
      try {
        rows.push(...asRowList(JSON.parse(piece)));
      } catch {
        // ignore
      }
    }
    return rows;
  }
}

function asRowList(data: unknown): Record<string, unknown>[] {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
  }
  if (typeof data !== 'object') return [];
  const row = data as Record<string, unknown>;
  if (row.data && typeof row.data === 'object' && !Array.isArray(row.data) && typeof row.type !== 'string') {
    return [row.data as Record<string, unknown>];
  }
  return [row];
}

function extractConversationId(row: Record<string, unknown>): string | null {
  const direct = row.conversation_id ?? row.conversationId;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const nested = row.data;
  if (nested && typeof nested === 'object') {
    const obj = nested as Record<string, unknown>;
    const id = obj.conversation_id ?? obj.conversationId;
    if (typeof id === 'string' && id.trim()) return id.trim();
  }
  return null;
}

function extractDeltaText(row: Record<string, unknown>, type: string): string | null {
  const looksDelta =
    !type ||
    /^(delta|text|message|content|message_delta|text_delta|answer)$/i.test(type) ||
    type.toLowerCase().includes('delta');

  const candidates: unknown[] = [row.text, row.content, row.answer, row.message, row.delta];
  if (row.delta && typeof row.delta === 'object') {
    const delta = row.delta as Record<string, unknown>;
    candidates.push(delta.text, delta.content);
  }
  if (row.data && typeof row.data === 'object') {
    const data = row.data as Record<string, unknown>;
    candidates.push(data.text, data.content);
  }

  for (const value of candidates) {
    if (typeof value === 'string' && value.length > 0) {
      if (!looksDelta && type && /^(tool_call|finish|error|start|ping)$/i.test(type)) {
        continue;
      }
      return value;
    }
  }
  return null;
}

function extractToolName(row: Record<string, unknown>, type: string): string | null {
  if (type && !/tool/i.test(type) && type !== 'tool_call') {
    if (typeof row.name !== 'string') return null;
  }
  if (typeof row.name === 'string' && row.name.trim()) return row.name.trim();
  const tools = row.tool_calls ?? row.toolCalls;
  if (Array.isArray(tools) && tools[0] && typeof tools[0] === 'object') {
    const first = tools[0] as Record<string, unknown>;
    if (typeof first.name === 'string' && first.name.trim()) return first.name.trim();
  }
  return null;
}
