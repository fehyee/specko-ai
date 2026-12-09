import { apiFetch } from '@/lib/api';

export type AlertSource =
  | 'SMART_MONEY'
  | 'WATCHLIST'
  | 'INVESTIGATION'
  | 'RISK'
  | 'GRAPH_PATH';

export type AlertRuleConfig = {
  chains?: string[];
  minChange24hPct?: number;
  minValueUsd?: number;
  minHolders?: number;
  address?: string;
  chain?: string;
  addresses?: string[];
  minRisk?: 'medium' | 'high';
  pathFrom?: string;
  pathTo?: string;
  minConfidence?: 'HIGH' | 'MEDIUM';
};

export type AlertRule = {
  id: string;
  userId: string;
  name: string;
  enabled: boolean;
  source: AlertSource;
  config: AlertRuleConfig;
  notifyInApp: boolean;
  notifyEmail: boolean;
  webhookUrl: string | null;
  lastCheckedAt: string | null;
  lastFiredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AlertEvent = {
  id: string;
  userId: string;
  ruleId: string | null;
  source: AlertSource;
  title: string;
  body: string;
  href: string | null;
  entityKind: string | null;
  entityAddress: string | null;
  entityChain: string | null;
  fingerprint: string;
  readAt: string | null;
  emailedAt: string | null;
  webhookAt: string | null;
  createdAt: string;
  rule?: { id: string; name: string; source: AlertSource } | null;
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

export async function fetchAlertEvents(opts?: { unreadOnly?: boolean; limit?: number }) {
  const qs = new URLSearchParams();
  if (opts?.unreadOnly) qs.set('unread', '1');
  if (opts?.limit) qs.set('limit', String(opts.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  const response = await apiFetch(`/alerts/events${suffix}`);
  return parseData<AlertEvent[]>(response, 'Failed to load alerts');
}

export async function fetchUnreadAlertCount() {
  const response = await apiFetch('/alerts/events/unread-count');
  return parseData<{ count: number }>(response, 'Failed to load unread count');
}

export async function markAlertRead(id: string) {
  const response = await apiFetch(`/alerts/events/${encodeURIComponent(id)}/read`, {
    method: 'POST',
  });
  return parseData<AlertEvent>(response, 'Failed to mark read');
}

export async function markAllAlertsRead() {
  const response = await apiFetch('/alerts/events/read-all', { method: 'POST' });
  return parseData<{ updated: number }>(response, 'Failed to mark all read');
}

export async function fetchAlertRules() {
  const response = await apiFetch('/alerts/rules');
  return parseData<AlertRule[]>(response, 'Failed to load rules');
}

export async function createAlertRule(input: {
  name: string;
  source: AlertSource;
  config?: AlertRuleConfig;
  enabled?: boolean;
  notifyInApp?: boolean;
  notifyEmail?: boolean;
  webhookUrl?: string | null;
}) {
  const response = await apiFetch('/alerts/rules', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<AlertRule>(response, 'Failed to create rule');
}

export async function updateAlertRule(
  id: string,
  input: Partial<{
    name: string;
    config: AlertRuleConfig;
    enabled: boolean;
    notifyInApp: boolean;
    notifyEmail: boolean;
    webhookUrl: string | null;
  }>,
) {
  const response = await apiFetch(`/alerts/rules/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return parseData<AlertRule>(response, 'Failed to update rule');
}

export async function deleteAlertRule(id: string) {
  const response = await apiFetch(`/alerts/rules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseData<{ ok: boolean }>(response, 'Failed to delete rule');
}

export async function evaluateAlertsNow() {
  const response = await apiFetch('/alerts/evaluate', { method: 'POST' });
  return parseData<{ rules: number; fired: number }>(response, 'Evaluate failed');
}

/** One-time migrate of local Smart Money desk rules into server rules. */
export async function migrateLocalSmAlertRules() {
  if (typeof window === 'undefined') return 0;
  const flag = 'sic.alerts.sm-migrated.v1';
  if (window.localStorage.getItem(flag)) return 0;
  try {
    const raw = window.localStorage.getItem('sic.smart-money.alerts.v1');
    const parsed = raw ? (JSON.parse(raw) as Array<{
      name?: string;
      minChange24hPct?: number;
      minValueUsd?: number;
      chains?: string[];
    }>) : [];
    if (!Array.isArray(parsed) || !parsed.length) {
      window.localStorage.setItem(flag, '1');
      return 0;
    }
    let created = 0;
    for (const rule of parsed.slice(0, 10)) {
      await createAlertRule({
        name: rule.name || 'Smart Money (migrated)',
        source: 'SMART_MONEY',
        config: {
          chains: rule.chains,
          minChange24hPct: rule.minChange24hPct,
          minValueUsd: rule.minValueUsd,
        },
        notifyInApp: true,
      });
      created += 1;
    }
    window.localStorage.setItem(flag, '1');
    return created;
  } catch {
    return 0;
  }
}

export function sourceLabel(source: AlertSource) {
  switch (source) {
    case 'SMART_MONEY':
      return 'Smart Money';
    case 'WATCHLIST':
      return 'Watchlist';
    case 'INVESTIGATION':
      return 'Investigation';
    case 'RISK':
      return 'Risk';
    case 'GRAPH_PATH':
      return 'Graph path';
    default:
      return source;
  }
}
