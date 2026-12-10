import { apiFetch } from '@/lib/api';

export type FollowUpEntity = {
  kind?: 'token' | 'wallet' | 'tx' | null;
  symbol?: string | null;
  name?: string | null;
  address?: string | null;
  chain?: string | null;
};

export type SuggestedFollowUp = {
  /** Short line shown on the chip */
  label: string;
  /** Full question sent to Specko — includes the address/ticker */
  send: string;
};

/**
 * Ask the API to generate 3 proactive follow-ups from the last Specko reply
 * (no client-side parsing / templates).
 */
export async function fetchSuggestedFollowUps(input: {
  lastUser?: string | null;
  lastAssistant?: string | null;
  entity?: FollowUpEntity | null;
  surface?: 'ask' | 'investigate';
}): Promise<SuggestedFollowUp[]> {
  const lastAssistant = (input.lastAssistant ?? '').trim();
  if (!lastAssistant) return [];

  const response = await apiFetch('/ask/proactive-questions', {
    method: 'POST',
    body: JSON.stringify({
      lastUser: (input.lastUser ?? '').trim() || undefined,
      lastAssistant,
      surface: input.surface ?? 'ask',
      entity: input.entity
        ? {
            kind: input.entity.kind ?? undefined,
            symbol: input.entity.symbol ?? undefined,
            name: input.entity.name ?? undefined,
            address: input.entity.address ?? undefined,
            chain: input.entity.chain ?? undefined,
          }
        : undefined,
    }),
  });

  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: SuggestedFollowUp[]; message?: string }
    | null;

  if (!response.ok) {
    throw new Error(
      (typeof json?.message === 'string' && json.message) ||
        `Proactive questions failed (${response.status})`,
    );
  }

  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .map((row) => ({
      label: String(row?.label ?? '').trim(),
      send: String(row?.send ?? '').trim(),
    }))
    .filter((row) => row.label && row.send)
    .slice(0, 3);
}
