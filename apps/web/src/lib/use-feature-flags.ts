import { useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

async function fetchFeatureFlags(): Promise<string[]> {
  const response = await apiFetch('/platform/feature-flags');
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { keys?: string[] }; message?: string }
    | null;
  if (response.status === 401) {
    throw new Error('Unauthorized');
  }
  if (!response.ok || !json?.success) {
    throw new Error(json?.message || 'Failed to load feature flags');
  }
  return json.data?.keys ?? [];
}

export function useFeatureFlags() {
  return useQuery({
    queryKey: queryKeys.featureFlags,
    queryFn: fetchFeatureFlags,
    staleTime: queryStaleTime.featureFlags,
    retry: 2,
  });
}

export function useFeatureFlag(key: string) {
  const query = useFeatureFlags();
  const enabled = (query.data ?? []).includes(key);
  return { ...query, enabled };
}

export function invalidateFeatureFlags(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.featureFlags });
}
