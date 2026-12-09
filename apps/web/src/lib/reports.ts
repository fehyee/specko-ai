import { apiFetch } from '@/lib/api';

export type ReportListItem = {
  id: string;
  investigationId: string;
  version: number;
  markdown: string;
  html: string | null;
  pdfUrl: string | null;
  createdAt: string;
  investigation: {
    id: string;
    title: string;
    type: string;
    target: string | null;
    status: string;
    query: string;
  };
};

export type ReportDetail = ReportListItem & {
  investigation: ReportListItem['investigation'] & {
    summary?: string | null;
  };
  meta?: Record<string, unknown>;
};

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null;
  if (!response.ok || json?.data === undefined) {
    throw new Error(json?.message || `${fallback} (${response.status})`);
  }
  return json.data;
}

export async function listReports() {
  const response = await apiFetch('/reports');
  return parseData<ReportListItem[]>(response, 'Failed to load reports');
}

export async function getReport(id: string) {
  const response = await apiFetch(`/reports/${encodeURIComponent(id)}`);
  return parseData<ReportDetail>(response, 'Failed to load report');
}

export async function generateInvestigationReport(investigationId: string) {
  const response = await apiFetch(
    `/investigations/${encodeURIComponent(investigationId)}/reports`,
    { method: 'POST' },
  );
  return parseData<ReportDetail>(response, 'Failed to generate report');
}

export async function deleteReport(id: string) {
  const response = await apiFetch(`/reports/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseData<{ ok: boolean }>(response, 'Failed to delete report');
}

export function reportFilename(report: Pick<ReportListItem, 'version' | 'investigation'>) {
  const slug = (report.investigation.title || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `${slug || 'report'}-v${report.version}.md`;
}

export function downloadMarkdown(filename: string, markdown: string) {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
