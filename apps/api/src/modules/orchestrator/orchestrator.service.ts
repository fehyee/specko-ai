import { Injectable, Logger } from '@nestjs/common';
import {
  ConfidenceLevel,
  FindingSeverity,
  InvestigationStatus,
  MessageRole,
} from '@prisma/client';

import { ContextBuilderService } from '../ai/context-builder.service';
import { OpenAiService } from '../ai/openai.service';
import { AskAgentService } from '../ask/ask-agent.service';
import type { CapabilityResult } from '../capabilities/capability.types';
import { CapabilityRouterService } from '../capabilities/capability-router.service';
import { ClassifyService } from '../classify/classify.service';
import { EvidenceService } from '../evidence/evidence.service';
import { PrismaService } from '../prisma/prisma.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { HeliusService } from '../providers/helius/helius.service';

const GOPLUS_CHAIN: Record<string, string> = {
  ethereum: '1',
  bsc: '56',
  polygon: '137',
  arbitrum: '42161',
  base: '8453',
  optimism: '10',
};

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly evidenceService: EvidenceService,
    private readonly helius: HeliusService,
    private readonly goplus: GoPlusService,
    private readonly capabilities: CapabilityRouterService,
    private readonly openAi: OpenAiService,
    private readonly contextBuilder: ContextBuilderService,
    private readonly classifyService: ClassifyService,
    private readonly askAgent: AskAgentService,
  ) {}

  async runInvestigation(investigationId: string) {
    const investigation = await this.prisma.investigation.findUniqueOrThrow({
      where: { id: investigationId },
    });

    await this.prisma.investigation.update({
      where: { id: investigationId },
      data: { status: InvestigationStatus.COLLECTING },
    });

    const evidenceIds: string[] = [];
    const errors: string[] = [];
    const classification = await this.classifyService.classify(
      investigation.target ? `${investigation.target} ${investigation.query}` : investigation.query,
    );
    const target = classification.extracted ?? investigation.target ?? undefined;
    let tokenSymbol: string | null = null;

    try {
      if (classification.family === 'solana' && target) {
        if (classification.kind === 'token') {
          const mint = await this.helius.getMintInfo(target);
          tokenSymbol = mint.symbol ?? null;
          const evidence = await this.evidenceService.create({
            investigationId,
            type: 'token_mint',
            provider: 'helius',
            title: 'Solana token mint',
            summary: `${mint.symbol ?? mint.name ?? target} · mint confirmed`,
            rawData: mint.raw,
            normalizedData: mint,
          });
          evidenceIds.push(evidence.id);
          await this.evidenceService.createFinding({
            investigationId,
            title: 'Solana mint detected',
            description: `Address is a token mint${mint.symbol ? ` (${mint.symbol})` : ''}.`,
            confidence: ConfidenceLevel.HIGH,
            confidenceScore: classification.confidence,
            severity: FindingSeverity.INFO,
            evidenceIds: [evidence.id],
          });
        }

        const heliusResult = await this.helius.getWalletBalances(target);
        const evidence = await this.evidenceService.create({
          investigationId,
          type: 'wallet_balances',
          provider: 'helius',
          title: classification.kind === 'token' ? 'Related Solana balances' : 'Solana wallet balances',
          summary: `${heliusResult.normalized.nativeBalance.toFixed(6)} SOL (${heliusResult.normalized.lamports} lamports)`,
          rawData: heliusResult.raw,
          normalizedData: {
            ...heliusResult.normalized,
            classification,
          },
        });
        evidenceIds.push(evidence.id);

        await this.evidenceService.createFinding({
          investigationId,
          title:
            classification.kind === 'wallet'
              ? 'Native SOL balance observed'
              : 'Classification · Solana target',
          description: `${classification.label}. Balance ≈ ${heliusResult.normalized.nativeBalance.toFixed(6)} SOL.`,
          confidence: ConfidenceLevel.HIGH,
          confidenceScore: classification.confidence,
          severity: FindingSeverity.INFO,
          evidenceIds: [evidence.id],
        });
      } else if (classification.family === 'evm' && target) {
        const goPlusChain =
          (classification.chainId && GOPLUS_CHAIN[classification.chainId]) || '1';
        const security = await this.goplus.getTokenSecurity(goPlusChain, target);
        tokenSymbol = security.normalized.tokenSymbol ?? null;
        const label =
          security.normalized.tokenName && security.normalized.tokenSymbol
            ? `${security.normalized.tokenName} (${security.normalized.tokenSymbol})`
            : target;
        const evidence = await this.evidenceService.create({
          investigationId,
          type: classification.kind === 'wallet' ? 'evm_address' : 'token_security',
          provider: 'goplus',
          title:
            classification.kind === 'wallet'
              ? 'EVM address classification'
              : 'Token security scan',
          summary:
            classification.kind === 'wallet'
              ? classification.label
              : `${label} · honeypot=${security.normalized.isHoneypot ?? 'unknown'} · holders=${security.normalized.holderCount ?? 'unknown'}`,
          rawData: { security: security.raw, classification },
          normalizedData: {
            ...security.normalized,
            classification,
          },
        });
        evidenceIds.push(evidence.id);

        const isHoneypot = security.normalized.isHoneypot === '1';
        await this.evidenceService.createFinding({
          investigationId,
          title:
            classification.kind === 'wallet'
              ? 'EVM wallet / non-token address'
              : isHoneypot
                ? 'Honeypot indicators present'
                : classification.kind === 'token'
                  ? 'Token security observed'
                  : 'Contract observed',
          description: `${classification.label}. ${
            classification.kind === 'wallet'
              ? 'EOA wallet — no token security profile required.'
              : `${security.normalized.tokenSymbol ?? 'Token'} holders=${security.normalized.holderCount ?? 'unknown'}; buyTax=${security.normalized.buyTax ?? 'n/a'}; sellTax=${security.normalized.sellTax ?? 'n/a'}.`
          }${
            classification.ambiguous
              ? ` Ambiguous chains: ${classification.candidates.map((c) => c.chainName).join(', ')}.`
              : ''
          }`,
          confidence: ConfidenceLevel.HIGH,
          confidenceScore: classification.confidence,
          severity: isHoneypot ? FindingSeverity.HIGH : FindingSeverity.INFO,
          evidenceIds: [evidence.id],
        });
      } else if (classification.family === 'question') {
        errors.push('Question received — address collection skipped until a concrete target is supplied.');
      } else {
        errors.push(
          `Could not classify target (${classification.label}). Provide a Solana or EVM address.`,
        );
      }

      if (target && (classification.family === 'evm' || classification.family === 'solana')) {
        const chain =
          classification.chainId || (classification.family === 'solana' ? 'solana' : 'ethereum');
        const moreIds = await this.collectCapabilityEvidence({
          investigationId,
          chain,
          target,
          kind: classification.kind,
          symbol: tokenSymbol,
        });
        evidenceIds.push(...moreIds);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown collection error';
      this.logger.error(message);
      errors.push(message);
    }

    const status =
      evidenceIds.length === 0
        ? InvestigationStatus.FAILED
        : errors.length > 0
          ? InvestigationStatus.PARTIAL
          : InvestigationStatus.COMPLETED;

    const summary =
      evidenceIds.length > 0
        ? `Collected ${evidenceIds.length} evidence item(s).${errors.length ? ` Issues: ${errors.join('; ')}` : ''}`
        : `Investigation failed. ${errors.join('; ')}`;

    const evidence = await this.prisma.evidence.findMany({
      where: { investigationId },
      orderBy: { createdAt: 'asc' },
    });
    const findings = await this.prisma.finding.findMany({
      where: { investigationId },
      orderBy: { createdAt: 'asc' },
    });

    const { content, metadata } =
      evidenceIds.length === 0
        ? await this.buildToolAssistedReply(investigation.query, errors)
        : await this.buildAssistantMessage({
            query: investigation.query,
            target,
            summary,
            evidence,
            findings,
            errors,
            evidenceIds,
          });

    await this.prisma.message.create({
      data: {
        investigationId,
        role: MessageRole.ASSISTANT,
        content,
        metadata,
      },
    });

    return this.prisma.investigation.update({
      where: { id: investigationId },
      data: { status, summary },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        evidence: { orderBy: { createdAt: 'asc' } },
        findings: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  /** Snapshot / holders / risk / social via shared capability router (Ask + Investigate). */
  private async collectCapabilityEvidence(input: {
    investigationId: string;
    chain: string;
    target: string;
    kind: string;
    symbol?: string | null;
  }): Promise<string[]> {
    const { investigationId, chain, target, kind, symbol } = input;
    const isToken = kind === 'token' || kind === 'contract';
    const isWallet = kind === 'wallet';

    const jobs: Array<Promise<string | null>> = [];

    if (isToken) {
      jobs.push(
        this.persistCapability(investigationId, 'token_snapshot', () =>
          this.capabilities.tokenSnapshot({ chain, address: target }),
        ),
      );
      jobs.push(
        this.persistCapability(investigationId, 'token_holders', () =>
          this.capabilities.tokenHolders({ chain, address: target, limit: 15 }),
        ),
      );
      jobs.push(
        this.persistCapability(investigationId, 'token_dev_leads', () =>
          this.capabilities.tokenDevLeads({ chain, address: target, limit: 8 }),
        ),
      );
      if (symbol) {
        jobs.push(
          this.persistCapability(investigationId, 'social_buzz', () =>
            this.capabilities.socialBuzz({ topic: symbol }),
          ),
        );
      }
    }

    if (isWallet) {
      jobs.push(
        this.persistCapability(investigationId, 'address_risk', () =>
          this.capabilities.addressRisk({ chain, address: target }),
        ),
      );
    }

    const results = await Promise.all(jobs);
    return results.filter((id): id is string => Boolean(id));
  }

  private async persistCapability(
    investigationId: string,
    type: string,
    run: () => Promise<CapabilityResult>,
  ): Promise<string | null> {
    try {
      const result = await run();
      if (!result.ok || result.data == null) {
        this.logger.debug(`${type} skipped: ${result.error ?? 'no data'}`);
        return null;
      }
      const degraded = result.degraded ? ' · partial coverage' : '';
      const evidence = await this.evidenceService.create({
        investigationId,
        type,
        provider: 'sic',
        title: type.replace(/_/g, ' '),
        summary: `${result.capability}${degraded}${result.reason ? ` · ${result.reason}` : ''}`,
        rawData: result,
        normalizedData: {
          capability: result.capability,
          source: result.source,
          degraded: result.degraded,
          reason: result.reason,
          attempts: result.attempts,
          data: result.data,
        },
      });
      return evidence.id;
    } catch (error) {
      this.logger.warn(
        `${type} collection failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return null;
    }
  }

  /** Questions / unresolved targets — use Ask Specko tools instead of an empty case report. */
  private async buildToolAssistedReply(query: string, errors: string[]) {
    if (!this.askAgent.isConfigured()) {
      return {
        content: [
          'I could not collect case evidence for that query yet.',
          '',
          ...errors.map((e) => `- ${e}`),
          '',
          'Open **Ask Specko** for live lookups, or start an investigation with a concrete contract/wallet address.',
        ].join('\n'),
        metadata: { source: 'template', kind: 'tool_assisted', errors },
      };
    }

    try {
      const result = await this.askAgent.run({
        history: [{ role: 'USER', content: query }],
        onEvent: () => undefined,
      });
      const suffix =
        errors.length > 0
          ? `\n\n_Note: classic evidence collection was skipped (${errors.join('; ')}). Answered with live tools instead._`
          : '';
      return {
        content: `${result.text}${suffix}`,
        metadata: {
          source: 'openai',
          kind: 'tool_assisted',
          model: result.model,
          tools: result.toolNames,
          errors,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ask agent failed';
      this.logger.error(message);
      return {
        content: [
          'I could not resolve that as a case target, and live tools also failed.',
          '',
          `- ${message}`,
          '',
          'Try **Ask Specko**, or paste a concrete Ethereum/Solana address and re-run.',
        ].join('\n'),
        metadata: { source: 'error', kind: 'tool_assisted', reason: message, errors },
      };
    }
  }

  private async buildAssistantMessage(input: {
    query: string;
    target?: string | null;
    summary: string;
    evidence: Awaited<ReturnType<PrismaService['evidence']['findMany']>>;
    findings: Awaited<ReturnType<PrismaService['finding']['findMany']>>;
    errors: string[];
    evidenceIds: string[];
  }) {
    const fallback = this.buildFallbackReply(input.summary, input.errors);
    const baseMeta = { evidenceIds: input.evidenceIds, errors: input.errors };

    if (!this.openAi.isConfigured()) {
      return {
        content: fallback,
        metadata: { ...baseMeta, source: 'template', reason: 'OPENAI_API_KEY missing' },
      };
    }

    try {
      const userInput = this.contextBuilder.buildUserInput({
        query: input.query,
        target: input.target,
        summary: input.summary,
        evidence: input.evidence,
        findings: input.findings,
        errors: input.errors,
      });
      const explanation = await this.openAi.explainInvestigation(userInput);
      return {
        content: explanation.text,
        metadata: {
          ...baseMeta,
          source: 'openai',
          model: explanation.model,
          tier: explanation.tier,
          job: explanation.job,
          promptVersion: explanation.promptVersion,
          responseId: explanation.responseId,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'OpenAI explain failed';
      this.logger.error(message);
      return {
        content: `${fallback}\n\n### AI explain unavailable\n- ${message}`,
        metadata: { ...baseMeta, source: 'template', reason: message },
      };
    }
  }

  private buildFallbackReply(summary: string, errors: string[]) {
    const lines = [
      '## Investigation update',
      '',
      summary,
      '',
      'Evidence was collected by Specko (not invented by the model).',
    ];
    if (errors.length) {
      lines.push('', '### Limitations', ...errors.map((error) => `- ${error}`));
    }
    return lines.join('\n');
  }
}
