'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchUnreadAlertCount } from '@/lib/alerts';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

export function useUnreadAlertCount(enabled = true) {
  return useQuery({
    queryKey: queryKeys.alertUnread,
    queryFn: fetchUnreadAlertCount,
    staleTime: queryStaleTime.alerts,
    refetchInterval: 30_000,
    enabled,
    select: (data) => data.count,
  });
}
