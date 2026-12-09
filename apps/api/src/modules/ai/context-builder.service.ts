import { Injectable } from '@nestjs/common';
import { Evidence, Finding, Message, MessageRole } from '@prisma/client';

export interface InvestigationContextInput {
  query: string;
  target?: string | null;
  summary?: string | null;
  evidence: Evidence[];
  findings: Finding[];
  errors?: string[];
}

export interface FollowUpContextInput extends InvestigationContextInput {
  question: string;
  /** Prior messages excluding the question just asked (optional) */
  priorMessages?: Array<Pick<Message, 'role' | 'content'>>;
}

@Injectable()
export class ContextBuilderService {
  buildUserInput(input: InvestigationContextInput): string {
    return [
      'Explain this investigation using only the evidence and findings below.',
      '',
      ...this.caseBlocks(input),
    ].join('\n');
  }

  buildFollowUpInput(input: FollowUpContextInput): string {
    const history =
      !input.priorMessages?.length
        ? '- None yet.'
        : input.priorMessages
            .slice(-12)
            .map((message) => {
              const speaker =
                message.role === MessageRole.USER
                  ? 'User'
                  : message.role === MessageRole.ASSISTANT
                    ? 'SIC'
                    : 'System';
              const text =
                message.content.length > 1200
                  ? `${message.content.slice(0, 1197)}…`
                  : message.content;
              return `- ${speaker}: ${text}`;
            })
            .join('\n');

    return [
      'Answer the investigator follow-up using only the case evidence, findings, and conversation below.',
      '',
      ...this.caseBlocks(input),
      '',
      '## Recent conversation',
      history,
      '',
      '## Current question',
      input.question.trim(),
    ].join('\n');
  }

  buildReportInput(input: InvestigationContextInput & { title?: string | null }): string {
    return [
      'Produce a polished, export-ready investigation report in Markdown.',
      'Use clear section headings. Cite only evidence and findings below — never invent facts.',
      'Include: Executive Summary, Target, Evidence Summary, Findings, Risks, Uncertainties, Recommended Next Steps.',
      '',
      `Investigation title: ${input.title ?? 'Untitled'}`,
      ...this.caseBlocks(input),
    ].join('\n');
  }

  private caseBlocks(input: InvestigationContextInput): string[] {
    const evidenceBlock =
      input.evidence.length === 0
        ? '- None collected.'
        : input.evidence
            .map((item, index) => {
              const normalized = item.normalizedData
                ? JSON.stringify(item.normalizedData)
                : 'n/a';
              const clipped =
                normalized.length > 2500 ? `${normalized.slice(0, 2497)}…` : normalized;
              return [
                `${index + 1}. [${item.provider}] ${item.title}`,
                `   type: ${item.type}`,
                `   summary: ${item.summary ?? 'n/a'}`,
                `   normalized: ${clipped}`,
              ].join('\n');
            })
            .join('\n');

    const findingsBlock =
      input.findings.length === 0
        ? '- None.'
        : input.findings
            .map((finding, index) => {
              return [
                `${index + 1}. ${finding.title}`,
                `   severity: ${finding.severity}`,
                `   confidence: ${finding.confidence} (${finding.confidenceScore ?? 'n/a'})`,
                `   description: ${finding.description}`,
              ].join('\n');
            })
            .join('\n');

    const errorsBlock =
      input.errors && input.errors.length > 0
        ? input.errors.map((error) => `- ${error}`).join('\n')
        : '- None.';

    return [
      `User query: ${input.query}`,
      `Target: ${input.target ?? 'unknown'}`,
      `Collection summary: ${input.summary ?? 'n/a'}`,
      '',
      '## Evidence',
      evidenceBlock,
      '',
      '## Findings',
      findingsBlock,
      '',
      '## Collection issues',
      errorsBlock,
    ];
  }
}
