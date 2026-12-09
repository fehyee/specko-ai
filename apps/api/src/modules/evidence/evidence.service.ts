import { Injectable } from '@nestjs/common';
import { ConfidenceLevel, FindingSeverity, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EvidenceService {
  constructor(private readonly prisma: PrismaService) {}

  create(params: {
    investigationId: string;
    type: string;
    provider: string;
    title: string;
    summary: string;
    rawData: unknown;
    normalizedData: unknown;
  }) {
    return this.prisma.evidence.create({
      data: {
        investigationId: params.investigationId,
        type: params.type,
        provider: params.provider,
        title: params.title,
        summary: params.summary,
        rawData: params.rawData as Prisma.InputJsonValue,
        normalizedData: params.normalizedData as Prisma.InputJsonValue,
      },
    });
  }

  createFinding(params: {
    investigationId: string;
    title: string;
    description: string;
    confidence: ConfidenceLevel;
    confidenceScore?: number;
    severity: FindingSeverity;
    evidenceIds: string[];
  }) {
    return this.prisma.finding.create({
      data: {
        investigationId: params.investigationId,
        title: params.title,
        description: params.description,
        confidence: params.confidence,
        confidenceScore: params.confidenceScore,
        severity: params.severity,
        evidenceIds: params.evidenceIds,
      },
    });
  }
}
