import { Injectable, Logger } from '@nestjs/common';

import { publicAiError } from '../../common/provider-privacy';
import { ModelRouterService } from '../ai/model-router.service';
import { getPromptTemplate } from '../ai/investigation.prompt';
import { ASK_TOOLS, AskToolsService, type AskThreadContext } from './ask-tools.service';

type ChatMessageParam =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

type ToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

export type AskStreamEvent =
  | { type: 'status'; message: string }
  | { type: 'tool.start'; name: string; args?: string }
  | { type: 'tool.end'; name: string }
  | { type: 'token'; text: string }
  | { type: 'clear' }
  | { type: 'error'; message: string };

@Injectable()
export class AskAgentService {
  private readonly logger = new Logger(AskAgentService.name);
  private readonly chatUrl = 'https://api.openai.com/v1/chat/completions';
  private readonly maxToolRounds = 6;

  constructor(
    private readonly modelRouter: ModelRouterService,
    private readonly tools: AskToolsService,
  ) {}

  isConfigured() {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }

  async run(input: {
    history: Array<{ role: 'USER' | 'ASSISTANT' | 'SYSTEM'; content: string }>;
    /** Optional investigation case file to ground answers + tools */
    caseContext?: string;
    /** Persisted thread entity memory (active token, etc.) */
    threadContext?: AskThreadContext | null;
    onEvent: (event: AskStreamEvent) => void;
  }): Promise<{
    text: string;
    model: string;
    toolNames: string[];
    threadContext: AskThreadContext;
  }> {
    if (!this.isConfigured()) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    let threadContext: AskThreadContext = { ...(input.threadContext ?? {}) };
    const lastUser = [...input.history].reverse().find((m) => m.role === 'USER' && m.content.trim());
    if (lastUser?.content) {
      threadContext = { ...threadContext, lastUserText: lastUser.content };
    }
    const resolution = this.modelRouter.resolvePrompt('ask-v1');
    const baseSystem = getPromptTemplate('ask-v1').system;
    const memoryParts: string[] = [];
    if (threadContext.activeToken) {
      memoryParts.push(`activeToken: ${JSON.stringify(threadContext.activeToken)}`);
    }
    if (threadContext.activeWallet) {
      memoryParts.push(`activeWallet: ${JSON.stringify(threadContext.activeWallet)}`);
    }
    if (threadContext.activeTx) {
      memoryParts.push(`activeTx: ${JSON.stringify(threadContext.activeTx)}`);
    }
    const memoryBlock = memoryParts.length
      ? `\n\n## Thread entity memory\n${memoryParts.join('\n')}\nWhen the user says "this token" / "this wallet" / "this tx", reuse the matching entity unless they name a different one.`
      : '';
    const system = `${baseSystem}${memoryBlock}${
      input.caseContext?.trim()
        ? `\n\n## Active case file\nUse this evidence when relevant. Still call tools for anything not covered here.\n${input.caseContext.trim()}`
        : ''
    }`;
    const messages: ChatMessageParam[] = [
      { role: 'system', content: system },
      ...input.history
        .filter((m) => m.content.trim())
        .slice(-24)
        .map((m) => ({
          role: (m.role === 'USER' ? 'user' : m.role === 'ASSISTANT' ? 'assistant' : 'system') as
            | 'user'
            | 'assistant'
            | 'system',
          content: m.content,
        })),
    ];

    const toolNames: string[] = [];

    for (let round = 0; round < this.maxToolRounds; round++) {
      input.onEvent({
        type: 'status',
        message:
          round === 0
            ? 'Reading your question…'
            : round === 1
              ? 'Analyzing tool results…'
              : 'Pulling more on-chain context…',
      });

      // Buffer tokens during tool rounds — only reveal the final answer to the UI.
      let streamed = '';
      const { content, toolCalls } = await this.streamCompletion({
        model: resolution.model,
        messages,
        toolsEnabled: true,
        onToken: (text) => {
          streamed += text;
        },
      });

      if (!toolCalls.length) {
        const text = (content || streamed).trim() || 'I could not generate a reply.';
        input.onEvent({ type: 'status', message: 'Writing answer…' });
        input.onEvent({ type: 'clear' });
        input.onEvent({ type: 'token', text });
        return {
          text,
          model: resolution.model,
          toolNames,
          threadContext,
        };
      }

      input.onEvent({ type: 'status', message: 'Gathering on-chain data…' });

      messages.push({
        role: 'assistant',
        content: content || null,
        tool_calls: toolCalls,
      });

      for (const call of toolCalls) {
        toolNames.push(call.function.name);
        input.onEvent({
          type: 'tool.start',
          name: call.function.name,
          args: call.function.arguments,
        });
        const executed = await this.tools.execute(
          call.function.name,
          call.function.arguments,
          threadContext,
        );
        if (executed.contextPatch) {
          threadContext = {
            ...threadContext,
            ...(executed.contextPatch.activeToken
              ? { activeToken: executed.contextPatch.activeToken }
              : {}),
            ...(executed.contextPatch.activeWallet
              ? { activeWallet: executed.contextPatch.activeWallet }
              : {}),
            ...(executed.contextPatch.activeTx
              ? { activeTx: executed.contextPatch.activeTx }
              : {}),
          };
        }
        input.onEvent({ type: 'tool.end', name: call.function.name });
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: executed.result,
        });
      }
    }

    input.onEvent({ type: 'status', message: 'Writing answer…' });
    input.onEvent({ type: 'clear' });
    // Buffer the full final reply, then emit once so the client can type it into chat.
    const { content } = await this.streamCompletion({
      model: resolution.model,
      messages,
      toolsEnabled: false,
    });
    const text =
      content.trim() || 'I reached the tool-call limit. Please try a narrower question.';
    input.onEvent({ type: 'token', text });

    return {
      text,
      model: resolution.model,
      toolNames,
      threadContext,
    };
  }

  private async streamCompletion(input: {
    model: string;
    messages: ChatMessageParam[];
    toolsEnabled?: boolean;
    onToken?: (text: string) => void;
  }): Promise<{ content: string; toolCalls: ToolCall[] }> {
    const apiKey = process.env.OPENAI_API_KEY!.trim();
    const useTools = input.toolsEnabled !== false;

    const response = await fetch(this.chatUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        stream: true,
        ...(useTools ? { tools: ASK_TOOLS, tool_choice: 'auto' } : {}),
      }),
    });

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => '');
      this.logger.error(`OpenAI chat HTTP ${response.status}: ${errText}`);
      throw new Error(publicAiError(`OpenAI HTTP ${response.status}: ${errText}`));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const toolAcc = new Map<number, { id: string; name: string; arguments: string }>();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;

        let parsed: {
          choices?: Array<{
            delta?: {
              content?: string | null;
              tool_calls?: Array<{
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
          }>;
        };
        try {
          parsed = JSON.parse(payload) as typeof parsed;
        } catch {
          continue;
        }

        const delta = parsed.choices?.[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          content += delta.content;
          input.onToken?.(delta.content);
        }

        for (const part of delta.tool_calls ?? []) {
          const index = part.index ?? 0;
          const existing = toolAcc.get(index) ?? { id: '', name: '', arguments: '' };
          if (part.id) existing.id = part.id;
          if (part.function?.name) existing.name += part.function.name;
          if (part.function?.arguments) existing.arguments += part.function.arguments;
          toolAcc.set(index, existing);
        }
      }
    }

    const toolCalls: ToolCall[] = [...toolAcc.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, value]) => ({
        id: value.id || `tool_${Math.random().toString(36).slice(2)}`,
        type: 'function' as const,
        function: { name: value.name, arguments: value.arguments || '{}' },
      }))
      .filter((call) => call.function.name);

    // If tools were requested, don't leave partial prose streamed when tool calls win.
    // (onToken only used on final no-tools pass, or when we know there are no tools.)
    return { content, toolCalls };
  }
}
