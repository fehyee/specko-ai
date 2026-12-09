import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InvestigationStatus, InvestigationType, MessageRole, type Evidence, type Finding, type Message } from '@prisma/client';

import { ChatTitleService } from '../ai/chat-title.service';
import { ContextBuilderService } from '../ai/context-builder.service';
import { OpenAiService } from '../ai/openai.service';
import { AskAgentService } from '../ask/ask-agent.service';
import { SessionPolicyService } from '../auth/session-policy.service';
import { OrchestratorService } from '../orchestrator/orchestrator.service';
import { PrismaService } from '../prisma/prisma.service';
import { SearchResolverService } from '../search-resolver/search-resolver.service';
import type { ResolveResult } from '../search-resolver/search-resolver.types';
import {
  formatEvmClarifyAssistant,
  needsEvmClarification,
} from '../search-resolver/evm-clarify';
import { AddMessageDto, CreateInvestigationDto } from './dto/investigation.dto';
import { isPublicAiCooldown, publicAiError } from '../../common/provider-privacy';

@Injectable()
export class InvestigationsService {
  private readonly logger = new Logger(InvestigationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: OrchestratorService,
    private readonly searchResolver: SearchResolverService,
    private readonly openAi: OpenAiService,
    private readonly contextBuilder: ContextBuilderService,
    private readonly askAgent: AskAgentService,
    private readonly chatTitles: ChatTitleService,
    private readonly sessions: SessionPolicyService,
  ) {}

  async create(userId: string, dto: CreateInvestigationDto) {
    await this.sessions.assertBurstOrStartCooldown(userId);

    const query = dto.query.trim();

    const resolution = await this.searchResolver.resolve({
      query,
      selectedAddress: dto.selectedAddress || dto.target,
      selectedChain: dto.selectedChain,
      selectedType: dto.selectedType,
    });

    if (resolution.requiresUserSelection && !resolution.resolved) {
      throw new HttpException(
        {
          success: false,
          code: 'RESOLVE_SELECTION_REQUIRED',
          message: 'Ambiguous target — select an entity to continue',
          resolution,
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    if (
      resolution.intent === 'token_name' &&
      !resolution.resolved &&
      resolution.candidates.length === 0
    ) {
      throw new HttpException(
        {
          success: false,
          code: 'RESOLVE_NO_MATCH',
          message: 'Could not resolve target to a blockchain entity',
          resolution,
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const target =
      dto.target?.trim() ||
      resolution.resolved?.address ||
      undefined;

    const type =
      dto.type ??
      this.mapResolvedType(resolution) ??
      InvestigationType.GENERAL;

    const hint = resolution.resolved
      ? [
          resolution.resolved.symbol || resolution.resolved.name,
          resolution.resolved.chain,
          resolution.resolved.type,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

    const title =
      dto.title?.trim() ||
      (await this.chatTitles.suggest({
        surface: 'investigate',
        userMessage: query,
        hint,
      }));

    const investigation = await this.prisma.investigation.create({
      data: {
        userId,
        title,
        query,
        type,
        target,
        status: InvestigationStatus.PENDING,
        messages: {
          create: {
            role: MessageRole.USER,
            content: query,
          },
        },
      },
    });

    // Persist resolver context as a system note when we auto-resolved a name
    if (resolution.resolved && resolution.intent !== 'address') {
      await this.prisma.message.create({
        data: {
          investigationId: investigation.id,
          role: MessageRole.SYSTEM,
          content: this.formatResolutionNote(resolution),
          metadata: { resolution },
        },
      });
    }

    try {
      return await this.orchestrator.runInvestigation(investigation.id);
    } catch (error) {
      // Local/dev provider limits should not block case creation.
      this.logger.warn(
        `Initial investigation run failed for ${investigation.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return this.getById(userId, investigation.id);
    }
  }

  list(userId: string) {
    return this.prisma.investigation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: { evidence: true, findings: true, messages: true },
        },
        findings: {
          select: {
            confidence: true,
            confidenceScore: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async getById(userId: string, id: string) {
    const investigation = await this.prisma.investigation.findFirst({
      where: { id, userId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        evidence: { orderBy: { createdAt: 'asc' } },
        findings: { orderBy: { createdAt: 'asc' } },
        reports: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!investigation) {
      throw new NotFoundException('Investigation not found');
    }

    return investigation;
  }

  async addMessage(userId: string, id: string, dto: AddMessageDto) {
    await this.sessions.assertBurstOrStartCooldown(userId);

    const investigation = await this.getById(userId, id);
    const question = dto.content.trim();
    if (!question) {
      throw new HttpException(
        { success: false, message: 'Message content is required' },
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.prisma.message.create({
      data: {
        investigationId: id,
        role: MessageRole.USER,
        content: question,
      },
    });

    const clarify = needsEvmClarification(question);
    if (clarify.needed) {
      let resolution: ResolveResult | null = null;
      try {
        resolution = await this.searchResolver.resolve({ query: question });
      } catch (error) {
        this.logger.warn(
          `EVM clarify resolve failed: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
      const candidates = resolution?.candidates?.length
        ? resolution.candidates
        : [];
      const content = formatEvmClarifyAssistant({
        address: clarify.address,
        candidates:
          candidates.length > 0
            ? candidates
            : [
                {
                  type: 'wallet',
                  chain: 'Ethereum',
                  chainId: 'ethereum',
                  reason: 'Confirm chain — I will not guess',
                },
              ],
      });
      await this.prisma.message.create({
        data: {
          investigationId: id,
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
      return this.getById(userId, id);
    }

    const priorMessages = investigation.messages.filter(
      (message) => message.content.trim().length > 0,
    );

    const { content, metadata } = await this.buildFollowUpReply({
      query: investigation.query,
      target: investigation.target,
      summary: investigation.summary,
      evidence: investigation.evidence,
      findings: investigation.findings,
      priorMessages,
      question,
    });

    await this.prisma.message.create({
      data: {
        investigationId: id,
        role: MessageRole.ASSISTANT,
        content,
        metadata,
      },
    });

    return this.getById(userId, id);
  }

  private async buildFollowUpReply(input: {
    query: string;
    target?: string | null;
    summary?: string | null;
    evidence: Evidence[];
    findings: Finding[];
    priorMessages: Message[];
    question: string;
  }) {
    const fallback = [
      'I could not answer that follow-up just now.',
      '',
      input.summary ? `Case summary: ${input.summary}` : 'No collection summary yet.',
      '',
      `Your question: ${input.question}`,
    ].join('\n');

    const caseContext = this.contextBuilder.buildFollowUpInput({
      query: input.query,
      target: input.target,
      summary: input.summary,
      evidence: input.evidence,
      findings: input.findings,
      priorMessages: [],
      question: '(see conversation)',
    });

    if (this.askAgent.isConfigured()) {
      try {
        const result = await this.askAgent.run({
          caseContext,
          history: [
            ...input.priorMessages.map((m) => ({
              role: m.role as 'USER' | 'ASSISTANT' | 'SYSTEM',
              content: m.content,
            })),
            { role: 'USER', content: input.question },
          ],
          onEvent: () => undefined,
        });
        return {
          content: result.text,
          metadata: {
            source: 'openai',
            kind: 'follow_up_tools',
            model: result.model,
            tools: result.toolNames,
            activeToken: result.threadContext?.activeToken ?? null,
            activeWallet: result.threadContext?.activeWallet ?? null,
          },
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Ask agent follow-up failed';
        this.logger.error(message);
        // fall through to legacy follow-up
      }
    }

    if (!this.openAi.isConfigured()) {
      return {
        content: `${fallback}\n\n_AI follow-up is unavailable because OPENAI_API_KEY is not configured._`,
        metadata: {
          source: 'template',
          reason: 'OPENAI_API_KEY missing',
          kind: 'follow_up',
        },
      };
    }

    try {
      const userInput = this.contextBuilder.buildFollowUpInput({
        query: input.query,
        target: input.target,
        summary: input.summary,
        evidence: input.evidence,
        findings: input.findings,
        priorMessages: input.priorMessages,
        question: input.question,
      });
      const reply = await this.openAi.followUp(userInput);
      return {
        content: reply.text,
        metadata: {
          source: 'openai',
          kind: 'follow_up',
          model: reply.model,
          tier: reply.tier,
          job: reply.job,
          promptVersion: reply.promptVersion,
          responseId: reply.responseId,
        },
      };
    } catch (error) {
      const raw = error instanceof Error ? error.message : 'OpenAI follow-up failed';
      this.logger.error(raw);
      const message = publicAiError(raw);
      return {
        content: isPublicAiCooldown(message)
          ? `${fallback}\n\n${message}`
          : `${fallback}\n\n### AI follow-up unavailable\n- ${message}`,
        metadata: { source: 'template', reason: message, kind: 'follow_up' },
      };
    }
  }

  async run(userId: string, id: string) {
    await this.sessions.assertBurstOrStartCooldown(userId);
    await this.getById(userId, id);
    return this.orchestrator.runInvestigation(id);
  }

  async remove(userId: string, id: string) {
    await this.getById(userId, id);
    await this.prisma.investigation.delete({ where: { id } });
    return { deleted: true };
  }

  private mapResolvedType(resolution: ResolveResult): InvestigationType | undefined {
    const entity = resolution.resolved;
    if (!entity) return undefined;
    switch (entity.type) {
      case 'token':
        return InvestigationType.TOKEN;
      case 'contract':
        return InvestigationType.CONTRACT;
      case 'wallet':
      case 'ens':
        return InvestigationType.WALLET;
      case 'transaction':
        return InvestigationType.TRANSACTION;
      default:
        return undefined;
    }
  }

  private formatResolutionNote(resolution: ResolveResult) {
    const entity = resolution.resolved!;
    const label = entity.symbol || entity.name || 'target';
    const conf = Math.round(entity.confidence * 100);
    return `Resolved ${label} on ${entity.chain} → ${entity.address} (confidence ${conf}% · ${entity.source})`;
  }
}
