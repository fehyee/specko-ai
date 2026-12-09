import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ContextBuilderService } from '../ai/context-builder.service';
import { OpenAiService } from '../ai/openai.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly openAi: OpenAiService,
    private readonly contextBuilder: ContextBuilderService,
  ) {}

  async list(userId: string) {
    return this.prisma.report.findMany({
      where: { investigation: { userId } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        investigation: {
          select: {
            id: true,
            title: true,
            type: true,
            target: true,
            status: true,
            query: true,
          },
        },
      },
    });
  }

  async getById(userId: string, id: string) {
    const report = await this.prisma.report.findFirst({
      where: { id, investigation: { userId } },
      include: {
        investigation: {
          select: {
            id: true,
            title: true,
            type: true,
            target: true,
            status: true,
            query: true,
            summary: true,
          },
        },
      },
    });
    if (!report) throw new NotFoundException('Report not found');
    return report;
  }

  async generate(userId: string, investigationId: string) {
    const investigation = await this.prisma.investigation.findFirst({
      where: { id: investigationId, userId },
      include: {
        evidence: { orderBy: { createdAt: 'asc' } },
        findings: { orderBy: { createdAt: 'asc' } },
        reports: { orderBy: { version: 'desc' }, take: 1, select: { version: true } },
      },
    });
    if (!investigation) throw new NotFoundException('Investigation not found');

    if (!investigation.evidence.length && !investigation.findings.length) {
      throw new BadRequestException(
        'Collect evidence or findings before generating a report',
      );
    }

    const nextVersion = (investigation.reports[0]?.version ?? 0) + 1;
    let markdown: string;
    let meta: Record<string, unknown> = { source: 'template' };

    if (this.openAi.isConfigured()) {
      try {
        const userInput = this.contextBuilder.buildReportInput({
          title: investigation.title,
          query: investigation.query,
          target: investigation.target,
          summary: investigation.summary,
          evidence: investigation.evidence,
          findings: investigation.findings,
        });
        const result = await this.openAi.finalReport(userInput);
        markdown = result.text.trim();
        meta = {
          source: 'openai',
          model: result.model,
          job: result.job,
          promptVersion: result.promptVersion,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Report generation failed';
        this.logger.error(message);
        throw new ServiceUnavailableException(message);
      }
    } else {
      markdown = this.fallbackMarkdown(investigation);
      meta = { source: 'template', reason: 'OPENAI_API_KEY missing' };
    }

    if (!markdown) {
      throw new ServiceUnavailableException('Empty report from model');
    }

    const report = await this.prisma.report.create({
      data: {
        investigationId: investigation.id,
        version: nextVersion,
        markdown,
        html: null,
        pdfUrl: null,
      },
      include: {
        investigation: {
          select: {
            id: true,
            title: true,
            type: true,
            target: true,
            status: true,
            query: true,
          },
        },
      },
    });

    return { ...report, meta };
  }

  async remove(userId: string, id: string) {
    await this.getById(userId, id);
    await this.prisma.report.delete({ where: { id } });
    return { ok: true };
  }

  private fallbackMarkdown(investigation: {
    title: string;
    query: string;
    target: string | null;
    summary: string | null;
    evidence: Array<{ provider: string; title: string | null; summary: string | null; type: string }>;
    findings: Array<{
      title: string;
      description: string;
      severity: string;
      confidence: string;
    }>;
  }) {
    const evidenceLines = investigation.evidence.length
      ? investigation.evidence
          .map(
            (e, i) =>
              `${i + 1}. **[${e.provider}]** ${e.title ?? e.type}${e.summary ? ` — ${e.summary}` : ''}`,
          )
          .join('\n')
      : '_No evidence collected._';

    const findingLines = investigation.findings.length
      ? investigation.findings
          .map(
            (f, i) =>
              `${i + 1}. **${f.title}** (${f.severity} / ${f.confidence})\n   ${f.description}`,
          )
          .join('\n')
      : '_No findings yet._';

    return [
      `# ${investigation.title}`,
      '',
      '## Executive Summary',
      investigation.summary ?? '_AI report generation unavailable (no OpenAI key). Snapshot below._',
      '',
      '## Target',
      `- Query: ${investigation.query}`,
      `- Target: ${investigation.target ?? 'n/a'}`,
      '',
      '## Evidence Summary',
      evidenceLines,
      '',
      '## Findings',
      findingLines,
      '',
      '## Recommended Next Steps',
      '- Re-run collection if evidence is thin.',
      '- Configure OPENAI_API_KEY for a full narrative report.',
    ].join('\n');
  }
}
