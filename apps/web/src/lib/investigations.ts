import { apiFetch } from '@/lib/api';
import {
  ResolveNoMatchError,
  ResolveSelectionRequiredError,
  type ResolveResult,
} from '@/lib/search-resolve';

export type InvestigationStatus =
  | 'PENDING'
  | 'COLLECTING'
  | 'ANALYZING'
  | 'COMPLETED'
  | 'FAILED'
  | 'PARTIAL';

export type InvestigationType =
  | 'WALLET'
  | 'TOKEN'
  | 'TRANSACTION'
  | 'CONTRACT'
  | 'COMPARE'
  | 'GENERAL';

export type InvestigationFindingSummary = {
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceScore: number | null;
  createdAt: string;
};

export type InvestigationListItem = {
  id: string;
  title: string;
  type: InvestigationType | string;
  target: string | null;
  query: string;
  status: InvestigationStatus | string;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    evidence: number;
    findings: number;
    messages: number;
  };
  findings: InvestigationFindingSummary[];
};

export type InvestigationMessage = {
  id: string;
  investigationId: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  metadata: unknown;
  createdAt: string;
};

export type InvestigationEvidence = {
  id: string;
  investigationId: string;
  type: string;
  provider: string;
  title: string | null;
  summary: string | null;
  rawData: unknown;
  normalizedData: unknown;
  createdAt: string;
};

export type InvestigationFinding = {
  id: string;
  investigationId: string;
  title: string;
  description: string;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceScore: number | null;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  evidenceIds: string[];
  createdAt: string;
};

export type InvestigationDetail = {
  id: string;
  title: string;
  type: InvestigationType | string;
  target: string | null;
  query: string;
  status: InvestigationStatus | string;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
  messages: InvestigationMessage[];
  evidence: InvestigationEvidence[];
  findings: InvestigationFinding[];
  reports?: Array<{
    id: string;
    version: number;
    markdown: string;
    html: string | null;
    pdfUrl: string | null;
    createdAt: string;
  }>;
};

export type CreateInvestigationInput = {
  query: string;
  title?: string;
  type?: InvestigationType;
  target?: string;
  selectedAddress?: string;
  selectedChain?: string;
  selectedType?: string;
};

function isHighFinding(finding: InvestigationFindingSummary) {
  if (finding.confidence === 'HIGH') return true;
  if (typeof finding.confidenceScore === 'number') {
    return finding.confidenceScore >= 0.85;
  }
  return false;
}

export function maxConfidenceScore(item: InvestigationListItem): number | null {
  let best: number | null = null;
  for (const finding of item.findings) {
    if (typeof finding.confidenceScore === 'number') {
      best = best == null ? finding.confidenceScore : Math.max(best, finding.confidenceScore);
      continue;
    }
    const mapped = finding.confidence === 'HIGH' ? 0.9 : finding.confidence === 'MEDIUM' ? 0.7 : 0.4;
    best = best == null ? mapped : Math.max(best, mapped);
  }
  return best;
}

export function mapKindToInvestigationType(kind?: string | null): InvestigationType | undefined {
  switch ((kind ?? '').toLowerCase()) {
    case 'wallet':
      return 'WALLET';
    case 'token':
      return 'TOKEN';
    case 'contract':
      return 'CONTRACT';
    case 'transaction':
      return 'TRANSACTION';
    default:
      return undefined;
  }
}

async function parseData<T>(response: Response, fallbackError: string): Promise<T> {
  if (!response.ok) {
    let detail = fallbackError;
    try {
      const body = (await response.json()) as { message?: string | string[]; error?: string };
      if (typeof body.message === 'string') detail = body.message;
      else if (Array.isArray(body.message)) detail = body.message.join(', ');
      else if (body.error) detail = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(`${detail} (${response.status})`);
  }
  const json = (await response.json()) as { success: boolean; data: T };
  return json.data;
}

export async function listInvestigations(): Promise<InvestigationListItem[]> {
  const response = await apiFetch('/investigations');
  return parseData<InvestigationListItem[]>(response, 'Failed to load investigations');
}

export async function getInvestigation(id: string): Promise<InvestigationDetail> {
  const response = await apiFetch(`/investigations/${encodeURIComponent(id)}`);
  return parseData<InvestigationDetail>(response, 'Failed to load investigation');
}

export async function createInvestigation(
  input: CreateInvestigationInput,
): Promise<InvestigationDetail> {
  const response = await apiFetch('/investigations', {
    method: 'POST',
    body: JSON.stringify(input),
  });

  if (response.status === 422) {
    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      message?: string | string[] | { message?: string; code?: string; resolution?: ResolveResult };
      code?: string;
      resolution?: ResolveResult;
      statusCode?: number;
    } | null;

    const nested =
      body && typeof body.message === 'object' && !Array.isArray(body.message)
        ? (body.message as { message?: string; code?: string; resolution?: ResolveResult })
        : null;

    const resolution = nested?.resolution ?? body?.resolution ?? null;
    const code = nested?.code ?? body?.code ?? null;
    const text =
      (typeof nested?.message === 'string' && nested.message) ||
      (typeof body?.message === 'string' && body.message) ||
      (Array.isArray(body?.message) ? body.message.join(', ') : null);

    const needsSelection =
      code === 'RESOLVE_SELECTION_REQUIRED' ||
      Boolean(resolution?.requiresUserSelection && resolution.candidates?.length);

    if (needsSelection && resolution) {
      throw new ResolveSelectionRequiredError(resolution, text || undefined);
    }
    if ((code === 'RESOLVE_NO_MATCH' || resolution?.candidates?.length === 0) && resolution) {
      throw new ResolveNoMatchError(resolution, text || undefined);
    }
    throw new Error(`${text || 'Could not create investigation'} (422)`);
  }

  return parseData<InvestigationDetail>(response, 'Failed to create investigation');
}

export async function runInvestigation(id: string): Promise<InvestigationDetail> {
  const response = await apiFetch(`/investigations/${encodeURIComponent(id)}/run`, {
    method: 'POST',
  });
  return parseData<InvestigationDetail>(response, 'Failed to re-run investigation');
}

export async function addInvestigationMessage(
  id: string,
  content: string,
): Promise<InvestigationDetail> {
  const response = await apiFetch(`/investigations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });
  return parseData<InvestigationDetail>(response, 'Failed to send message');
}

export async function deleteInvestigation(id: string): Promise<void> {
  const response = await apiFetch(`/investigations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseData<{ deleted: boolean }>(response, 'Failed to delete investigation');
}

export function countInvestigationsToday(items: InvestigationListItem[], now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime();
  return items.filter((item) => new Date(item.createdAt).getTime() >= startMs).length;
}

export function countHighConfidenceFindings(items: InvestigationListItem[]) {
  return items.reduce((sum, item) => sum + item.findings.filter(isHighFinding).length, 0);
}

/** Last N day buckets (oldest → newest) of investigation creates. */
export function investigationSparkSeries(items: InvestigationListItem[], days = 7, now = new Date()) {
  const series = Array.from({ length: days }, () => 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  for (const item of items) {
    const created = new Date(item.createdAt);
    const diffDays = Math.floor((end.getTime() - created.getTime()) / 86_400_000);
    if (diffDays >= 0 && diffDays < days) {
      const index = days - 1 - diffDays;
      series[index] = (series[index] ?? 0) + 1;
    }
  }
  return series;
}

/** Last N day buckets of high-confidence findings. */
export function highConfidenceSparkSeries(items: InvestigationListItem[], days = 7, now = new Date()) {
  const series = Array.from({ length: days }, () => 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  for (const item of items) {
    for (const finding of item.findings) {
      if (!isHighFinding(finding)) continue;
      const created = new Date(finding.createdAt);
      const diffDays = Math.floor((end.getTime() - created.getTime()) / 86_400_000);
      if (diffDays >= 0 && diffDays < days) {
        const index = days - 1 - diffDays;
        series[index] = (series[index] ?? 0) + 1;
      }
    }
  }
  return series;
}
