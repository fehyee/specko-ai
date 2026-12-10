import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MessageRole, Prisma } from '@prisma/client';
import type { Response } from 'express';

import { PrismaService } from '../prisma/prisma.service';
import { ChatTitleService } from '../ai/chat-title.service';
import { SearchResolverService } from '../search-resolver/search-resolver.service';
import {
  formatEvmClarifyAssistant,
  needsEvmClarification,
} from '../search-resolver/evm-clarify';
import { SessionPolicyService } from '../auth/session-policy.service';
import { AskAgentService } from './ask-agent.service';
import type { AskThreadContext } from './ask-tools.service';
import { CreateAskThreadDto, SendAskMessageDto } from './dto/ask.dto';
import { NansenAgentService, type NansenAgentMode } from './nansen-agent.service';
import { publicAiError, isPublicAiCooldown, scrubAskProse, isAskIdentityQuestion, SIC_ASK_IDENTITY_REPLY } from '../../common/provider-privacy';

type AskEngine = 'sic' | 'nansen';

@Injectable()
export class AskService {
  private readonly logger = new Logger(AskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agent: AskAgentService,
    private readonly nansenAgent: NansenAgentService,
    private readonly resolver: SearchResolverService,
    private readonly chatTitles: ChatTitleService,
    private readonly sessions: SessionPolicyService,
  ) {}

  private resolveEngine(): AskEngine {
    const raw = (process.env.ASK_ENGINE || 'nansen').trim().toLowerCase();
    if (raw === 'sic' || raw === 'openai' || raw === 'legacy') return 'sic';
    return 'nansen';
  }

  private parseThreadContext(value: unknown): AskThreadContext & {
    nansenConversationId?: string | null;
  } {
    if (!value || typeof value !== 'object') return {};
    const obj = value as AskThreadContext & { nansenConversationId?: string | null };
    const out: AskThreadContext & { nansenConversationId?: string | null } = {};
    if (obj.activeToken?.address && obj.activeToken.chain) {
      out.activeToken = {
        address: String(obj.activeToken.address),
        chain: String(obj.activeToken.chain),
        symbol: obj.activeToken.symbol ?? null,
        name: obj.activeToken.name ?? null,
      };
    }
    if (obj.activeWallet?.address && obj.activeWallet.chain) {
      out.activeWallet = {
        address: String(obj.activeWallet.address),
        chain: String(obj.activeWallet.chain),
      };
    }
    if (obj.activeTx?.hash && obj.activeTx.chain) {
      out.activeTx = {
        hash: String(obj.activeTx.hash),
        chain: String(obj.activeTx.chain),
      };
    }
    if (typeof obj.nansenConversationId === 'string' && obj.nansenConversationId.trim()) {
      out.nansenConversationId = obj.nansenConversationId.trim();
    }
    return out;
  }

  async listThreads(userId: string) {
    return this.prisma.chatThread.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true, role: true, createdAt: true },
        },
        _count: { select: { messages: true } },
      },
    });
  }

  async createThread(userId: string, dto: CreateAskThreadDto) {
    return this.prisma.chatThread.create({
      data: {
        userId,
        title: dto.title?.trim() || 'New chat',
      },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });
  }

  async getThread(userId: string, id: string) {
    const thread = await this.prisma.chatThread.findFirst({
      where: { id, userId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });
    if (!thread) throw new NotFoundException('Chat not found');
    return thread;
  }

  async deleteThread(userId: string, id: string) {
    await this.getThread(userId, id);
    await this.prisma.chatThread.delete({ where: { id } });
    return { deleted: true };
  }

  async streamMessage(
    userId: string,
    threadId: string,
    dto: SendAskMessageDto,
    res: Response,
  ) {
    await this.sessions.assertBurstOrStartCooldown(userId);

    const thread = await this.getThread(userId, threadId);
    const question = dto.content.trim();
    if (!question) {
      throw new HttpException('Message content is required', HttpStatus.BAD_REQUEST);
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const write = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const userMessage = await this.prisma.chatMessage.create({
      data: {
        threadId,
        role: MessageRole.USER,
        content: question,
      },
    });
    write('user_message', userMessage);

    if (!thread.title || thread.title === 'New chat') {
      const title = await this.chatTitles.suggest({
        surface: 'ask',
        userMessage: question,
      });
      await this.prisma.chatThread.update({
        where: { id: threadId },
        data: { title, updatedAt: new Date() },
      });
      write('thread', { id: threadId, title });
    } else {
      await this.prisma.chatThread.update({
        where: { id: threadId },
        data: { updatedAt: new Date() },
      });
    }

    // Hard stop only for Specko tools engine. Nansen Agent takes the question as-is
    // (including unmarked 0x) so Ask stays a direct research stream.
    const engine = this.resolveEngine();
    if (engine === 'sic') {
      const clarify = needsEvmClarification(question);
      if (clarify.needed) {
        write('status', { message: 'This address needs a chain/type pick…' });
        let resolution;
        try {
          resolution = await this.resolver.resolve({ query: question });
        } catch (error) {
          this.logger.warn(
            `EVM clarify resolve failed: ${error instanceof Error ? error.message : 'unknown'}`,
          );
          resolution = null;
        }
        const candidates =
          resolution?.candidates?.length
            ? resolution.candidates
            : [
                {
                  type: 'wallet',
                  chain: 'Ethereum',
                  chainId: 'ethereum',
                  address: clarify.address,
                  confidence: 0.5,
                  source: 'heuristic',
                  reason: 'Same 0x may exist on multiple chains — confirm',
                },
              ];
        write('clarify', {
          query: question,
          address: clarify.address,
          requiresUserSelection: true,
          candidates,
          reasons: resolution?.reasons ?? ['evm:ask_hard_gate'],
        });
        const content = formatEvmClarifyAssistant({
          address: clarify.address,
          candidates,
        });
        const assistant = await this.prisma.chatMessage.create({
          data: {
            threadId,
            role: MessageRole.ASSISTANT,
            content,
            metadata: {
              source: 'evm_clarify',
              kind: 'evm_chain_required',
              address: clarify.address,
              candidates,
              build: 'evm-probe-rh-wallets-v1',
            },
          },
        });
        write('assistant_message', assistant);
        write('done', { ok: true });
        res.end();
        return;
      }
    }

    const history: Array<{ role: 'USER' | 'ASSISTANT' | 'SYSTEM'; content: string }> = [
      ...thread.messages.map((m) => ({
        role: m.role as 'USER' | 'ASSISTANT' | 'SYSTEM',
        content: m.content,
      })),
      { role: 'USER', content: question },
    ];

    const agentMode: NansenAgentMode = dto.agentMode === 'expert' ? 'expert' : 'fast';

    try {
      if (engine === 'nansen') {
        if (isAskIdentityQuestion(question)) {
          write('status', { message: 'Reading your question…' });
          write('token', { text: SIC_ASK_IDENTITY_REPLY });
          const assistant = await this.prisma.chatMessage.create({
            data: {
              threadId,
              role: MessageRole.ASSISTANT,
              content: SIC_ASK_IDENTITY_REPLY,
              metadata: {
                source: 'template',
                kind: 'ask_identity',
                engine: 'nansen',
              },
            },
          });
          write('assistant_message', assistant);
          write('done', { ok: true });
          return;
        }

        await this.streamViaNansenAgent({
          threadId,
          question,
          agentMode,
          priorMessages: history.slice(0, -1),
          threadContext: this.parseThreadContext(thread.context),
          write,
        });
        return;
      }

      const threadContext = this.parseThreadContext(thread.context);
      let sicError: unknown = null;

      if (this.agent.isConfigured()) {
        try {
          const result = await this.agent.run({
            history,
            threadContext,
            onEvent: (event) => {
              if (event.type === 'token') write('token', { text: event.text });
              else if (event.type === 'clear') write('clear', {});
              else if (event.type === 'status') write('status', { message: event.message });
              else if (event.type === 'tool.start')
                write('tool', { phase: 'start', name: event.name, args: event.args });
              else if (event.type === 'tool.end') write('tool', { phase: 'end', name: event.name });
              else if (event.type === 'error') write('error', { message: event.message });
            },
          });

          await this.prisma.chatThread.update({
            where: { id: threadId },
            data: {
              context: result.threadContext as Prisma.InputJsonValue,
              updatedAt: new Date(),
            },
          });
          if (
            result.threadContext.activeToken ||
            result.threadContext.activeWallet ||
            result.threadContext.activeTx
          ) {
            write('context', result.threadContext);
          }

          const assistant = await this.prisma.chatMessage.create({
            data: {
              threadId,
              role: MessageRole.ASSISTANT,
              content: result.text,
              metadata: {
                source: 'openai',
                model: result.model,
                tools: result.toolNames,
                kind: 'ask_chat',
                engine: 'sic',
                activeToken: result.threadContext.activeToken ?? null,
                activeWallet: result.threadContext.activeWallet ?? null,
                activeTx: result.threadContext.activeTx ?? null,
              },
            },
          });
          write('assistant_message', assistant);
          write('done', { ok: true });
          return;
        } catch (error) {
          const raw = error instanceof Error ? error.message : 'Ask Specko failed';
          if (isPublicAiCooldown(publicAiError(raw))) throw error;
          sicError = error;
          this.logger.warn(`SIC ask failed, trying backup: ${raw}`);
        }
      } else {
        this.logger.warn('SIC ask is not configured, trying backup');
      }

      if (this.nansenAgent.isConfigured()) {
        write('clear', {});
        write('status', { message: 'Switching to backup research…' });
        await this.streamViaNansenAgent({
          threadId,
          question,
          agentMode,
          priorMessages: history.slice(0, -1),
          threadContext,
          write,
          fallbackFrom: 'sic',
        });
        return;
      }

      if (sicError) throw sicError;

      const fallback =
        'Ask Specko needs OPENAI_API_KEY configured on the API. Until then I can only acknowledge your message.';
      write('token', { text: fallback });
      const assistant = await this.prisma.chatMessage.create({
        data: {
          threadId,
          role: MessageRole.ASSISTANT,
          content: fallback,
          metadata: { source: 'template', reason: 'OPENAI_API_KEY missing' },
        },
      });
      write('assistant_message', assistant);
      write('done', { ok: true });
    } catch (error) {
      const raw = error instanceof Error ? error.message : 'Ask Specko failed';
      this.logger.error(raw);
      const message = publicAiError(raw);
      write('error', { message });
      const assistant = await this.prisma.chatMessage.create({
        data: {
          threadId,
          role: MessageRole.ASSISTANT,
          content: isPublicAiCooldown(message)
            ? message
            : `I hit an error while answering:\n\n- ${message}`,
          metadata: { source: isPublicAiCooldown(message) ? 'cooldown' : 'error', reason: message },
        },
      });
      write('assistant_message', assistant);
      write('done', { ok: false });
    } finally {
      res.end();
    }
  }

  private async streamViaNansenAgent(input: {
    threadId: string;
    question: string;
    agentMode: NansenAgentMode;
    priorMessages: Array<{ role: 'USER' | 'ASSISTANT' | 'SYSTEM'; content: string }>;
    threadContext: AskThreadContext & { nansenConversationId?: string | null };
    write: (event: string, data: unknown) => void;
    fallbackFrom?: 'sic';
  }) {
    if (!this.nansenAgent.isConfigured()) {
      const fallback =
        'Ask Specko research engine is not configured yet. Set NANSEN_API_KEY (or ASK_ENGINE=sic).';
      input.write('token', { text: fallback });
      const assistant = await this.prisma.chatMessage.create({
        data: {
          threadId: input.threadId,
          role: MessageRole.ASSISTANT,
          content: fallback,
          metadata: { source: 'template', reason: 'NANSEN_API_KEY missing', engine: 'nansen' },
        },
      });
      input.write('assistant_message', assistant);
      input.write('done', { ok: true });
      return;
    }

    const prompt = this.buildNansenFollowUpPrompt(
      input.question,
      input.priorMessages,
      input.threadContext,
    );
    const result = await this.nansenAgent.run({
      text: prompt,
      mode: input.agentMode,
      conversationId: input.threadContext.nansenConversationId ?? null,
      onEvent: (event) => {
        if (event.type === 'token') input.write('token', { text: event.text });
        else if (event.type === 'status') input.write('status', { message: event.message });
        else if (event.type === 'tool.start')
          input.write('tool', { phase: 'start', name: event.name });
        else if (event.type === 'tool.end')
          input.write('tool', { phase: 'end', name: event.name });
        else if (event.type === 'error') input.write('error', { message: event.message });
      },
    });

    const pinned = this.extractPinnedSubject(input.question, input.priorMessages, input.threadContext);
    const nextContext = {
      ...input.threadContext,
      nansenConversationId: result.conversationId,
      ...(pinned?.kind === 'token' && (pinned.address || input.threadContext.activeToken?.address)
        ? {
            activeToken: {
              address: pinned.address || input.threadContext.activeToken!.address,
              chain:
                pinned.chain || input.threadContext.activeToken?.chain || 'ethereum',
              symbol:
                pinned.symbol ?? input.threadContext.activeToken?.symbol ?? null,
              name: pinned.name ?? input.threadContext.activeToken?.name ?? null,
            },
          }
        : {}),
      ...(pinned?.kind === 'wallet' && pinned.address
        ? { activeWallet: { address: pinned.address, chain: pinned.chain || 'ethereum' } }
        : {}),
      ...(pinned?.kind === 'tx' && pinned.address
        ? { activeTx: { hash: pinned.address, chain: pinned.chain || 'ethereum' } }
        : {}),
    };
    await this.prisma.chatThread.update({
      where: { id: input.threadId },
      data: {
        context: nextContext as Prisma.InputJsonValue,
        updatedAt: new Date(),
      },
    });

    const content = scrubAskProse(result.text);
    const assistant = await this.prisma.chatMessage.create({
      data: {
        threadId: input.threadId,
        role: MessageRole.ASSISTANT,
        content,
        metadata: {
          source: 'research_agent',
          kind: 'ask_chat',
          engine: 'nansen',
          agentMode: result.mode,
          tools: result.toolNames,
          ...(input.fallbackFrom ? { fallbackFrom: input.fallbackFrom } : {}),
          conversationId: result.conversationId,
          followUpContext: prompt !== input.question,
        },
      },
    });
    input.write('assistant_message', assistant);
    input.write('done', { ok: true });
  }

  /**
   * Nansen Agent often drops pronoun follow-ups ("is smart money buying it?")
   * even with conversation_id. Re-anchor follow-ups on the prior token/wallet
   * by pinning the exact address in the prompt — never rely on "this wallet".
   */
  private buildNansenFollowUpPrompt(
    question: string,
    priorMessages: Array<{ role: 'USER' | 'ASSISTANT' | 'SYSTEM'; content: string }>,
    threadContext?: AskThreadContext,
  ): string {
    const prior = priorMessages.filter((m) => m.role === 'USER' || m.role === 'ASSISTANT');
    if (prior.length === 0) return question;

    const looksLikeFollowUp =
      prior.length > 0 &&
      (question.length < 280 ||
        /\b(it|this|that|they|them|the token|the wallet|same|still|also|now|exact address|stay on this)\b/i.test(
          question,
        ) ||
        /^(are|is|was|were|can|could|what|who|how|why|when|where|do|does|did|show|summarize)\b/i.test(
          question.trim(),
        ));

    if (!looksLikeFollowUp) return question;

    const pinned = this.extractPinnedSubject(question, prior, threadContext);
    const pinLines = pinned
      ? [
          'PINNED SUBJECT — you MUST use this entity. Do not ask the user to re-provide it.',
          pinned.kind === 'tx'
            ? `- Transaction: ${pinned.address}${pinned.chain ? ` (${pinned.chain})` : ''}`
            : pinned.kind === 'wallet'
              ? `- Wallet: ${pinned.address}${pinned.chain ? ` on ${pinned.chain}` : ''}`
              : `- Token:${pinned.symbol ? ` ticker ${pinned.symbol}` : ''}${pinned.name ? ` name ${pinned.name}` : ''}${pinned.address ? ` contract ${pinned.address}` : ''}${pinned.chain ? ` on ${pinned.chain}` : ''}`.replace(/\s+/g, ' ').trim(),
          'If the follow-up says "this token/ticker/it", it means the pinned subject above. Prefer ticker + name + contract together.',
          '',
        ]
      : [
          'Continue the SAME investigation as the prior turns. Resolve "this/it" from context.',
          '',
        ];

    const snippet = prior
      .slice(-6)
      .map((m) => {
        const role = m.role === 'USER' ? 'User' : 'Specko';
        const body = m.content.replace(/\s+/g, ' ').trim().slice(0, 1200);
        return `${role}: ${body}`;
      })
      .join('\n');

    return [
      ...pinLines,
      'Do NOT switch to a market-wide screener or unrelated tokens unless the user explicitly asks for the broader market.',
      '',
      'Prior turns:',
      snippet,
      '',
      `Follow-up: ${question}`,
    ].join('\n');
  }

  private extractPinnedSubject(
    question: string,
    prior: Array<{ role: string; content: string }>,
    threadContext?: AskThreadContext,
  ): {
    kind: 'token' | 'wallet' | 'tx';
    address?: string;
    chain?: string;
    symbol?: string | null;
    name?: string | null;
  } | null {
    const fromCtx = threadContext?.activeTx
      ? {
          kind: 'tx' as const,
          address: threadContext.activeTx.hash,
          chain: threadContext.activeTx.chain,
        }
      : threadContext?.activeWallet
        ? {
            kind: 'wallet' as const,
            address: threadContext.activeWallet.address,
            chain: threadContext.activeWallet.chain,
          }
        : threadContext?.activeToken
          ? {
              kind: 'token' as const,
              address: threadContext.activeToken.address,
              chain: threadContext.activeToken.chain,
              symbol: threadContext.activeToken.symbol ?? null,
              name: threadContext.activeToken.name ?? null,
            }
          : null;

    const blob = [...prior.map((m) => m.content), question].join('\n');
    const texts = [...prior.map((m) => m.content), question].reverse();
    const tokenish = /\b(token|ticker|mcap|holders?|liquidity|honeypot|contract)\b/i.test(blob) ||
      /\$[A-Z0-9]{2,12}\b/.test(blob);
    const walletish = /\b(this wallet|the wallet|wallet address|eoa|funded this)\b/i.test(blob);

    const symbol =
      blob.match(/\$([A-Z0-9]{2,12})\b/)?.[1] ??
      blob.match(/\b(?:token|ticker|symbol)\s+([A-Z0-9]{2,12})\b/i)?.[1] ??
      fromCtx?.symbol ??
      null;
    let name: string | null = fromCtx && 'name' in fromCtx ? (fromCtx.name ?? null) : null;
    if (symbol && !name) {
      const named =
        blob.match(new RegExp(`([A-Za-z][A-Za-z0-9 .&'/-]{1,48})\\s*\\(\\$?${symbol}\\)`, 'i'))?.[1] ??
        blob.match(new RegExp(`\\$${symbol}\\s*\\(([A-Za-z][A-Za-z0-9 .&'/-]{1,48})\\)`, 'i'))?.[1] ??
        null;
      if (named && named.toUpperCase() !== symbol.toUpperCase()) name = named.trim();
    }

    for (const text of texts) {
      const tx = text.match(/0x[a-fA-F0-9]{64}/)?.[0];
      if (tx && /\b(tx|transaction|hash)\b/i.test(text)) {
        return { kind: 'tx', address: tx, chain: this.inferChain(text) ?? fromCtx?.chain };
      }
    }

    let address: string | undefined = fromCtx?.address;
    let chain = fromCtx?.chain;
    for (const text of texts) {
      const evm = text.match(/0x[a-fA-F0-9]{40}/)?.[0];
      if (evm) {
        address = evm;
        chain = this.inferChain(text) ?? chain;
        break;
      }
    }

    if (tokenish || symbol || name) {
      return {
        kind: 'token',
        address,
        chain,
        symbol: symbol?.toUpperCase() ?? null,
        name,
      };
    }
    if (address && walletish) {
      return { kind: 'wallet', address, chain, symbol: symbol?.toUpperCase() ?? null, name };
    }
    if (address) {
      return {
        kind: walletish ? 'wallet' : 'token',
        address,
        chain,
        symbol: symbol?.toUpperCase() ?? null,
        name,
      };
    }
    return fromCtx;
  }

  private inferChain(text: string): string | undefined {
    const m = text.match(
      /\b(ethereum|base|solana|bsc|arbitrum|polygon|avalanche|optimism|ronin|scroll|linea|mantle|hyperliquid|robinhood)\b/i,
    );
    return m?.[1]?.toLowerCase();
  }
}
