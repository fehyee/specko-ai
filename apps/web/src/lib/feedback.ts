import { apiFetch } from '@/lib/api';

export type FeedbackKind = 'ANSWER_REPORT' | 'FEATURE' | 'ESCALATION';

export type SubmitFeedbackInput = {
  kind: FeedbackKind;
  message: string;
  rating?: number;
  context?: Record<string, unknown>;
};

export async function submitFeedback(input: SubmitFeedbackInput) {
  const res = await apiFetch('/feedback', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.error?.message || 'Failed to submit feedback');
  }
  return json.data ?? json;
}
