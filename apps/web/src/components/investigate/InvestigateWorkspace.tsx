'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, MessageSquare, PanelRight } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { CaseListPane } from '@/components/investigate/CaseListPane';
import { ChatPane } from '@/components/investigate/ChatPane';
import { EvidencePane } from '@/components/investigate/EvidencePane';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import {
  addInvestigationMessage,
  createInvestigation,
  deleteInvestigation,
  getInvestigation,
  listInvestigations,
  mapKindToInvestigationType,
  runInvestigation,
  type InvestigationDetail,
} from '@/lib/investigations';
import { generateInvestigationReport } from '@/lib/reports';
import { useChartWorkspaceOptional } from '@/lib/chart-workspace';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';
import {
  getErrorResolution,
  isResolveNoMatchError,
  isResolveSelectionRequiredError,
  resolveQuery,
  type ResolveCandidate,
  type ResolveResult,
} from '@/lib/search-resolve';
import {
  buildEvmChainResolution,
  enrichEvmPickerCandidates,
  needsEvmChainClarification,
  parseExplicitChainHint,
  withExplicitSelection,
} from '@/lib/evm-chain-gate';

type MobilePane = 'list' | 'chat' | 'evidence';

/** Survives React Strict Mode remounts so ?q= only creates once. */
const bootstrappedQueries = new Set<string>();

function extractAddressHint(query: string) {
  const evm = query.match(/\b(0x[a-fA-F0-9]{40})\b/)?.[1];
  if (evm) return evm;
  const sol = query.match(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/)?.[1];
  return sol ?? undefined;
}

export function InvestigateWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const charts = useChartWorkspaceOptional();
  const confirm = useConfirm();
  const idParam = searchParams.get('id');
  const qParam = searchParams.get('q');
  const kindParam = searchParams.get('kind');
  const targetParam = searchParams.get('target');

  const listQuery = useQuery({
    queryKey: queryKeys.investigations,
    queryFn: listInvestigations,
    staleTime: queryStaleTime.investigations,
  });
  const items = listQuery.data ?? [];
  const listLoading = listQuery.isLoading;

  const [detail, setDetail] = useState<InvestigationDetail | null>(null);
  const [activeId, setActiveId] = useState<string | null>(idParam);
  const [detailLoading, setDetailLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(qParam ?? '');
  const [startingQuery, setStartingQuery] = useState<string | null>(null);
  const [pendingResolution, setPendingResolution] = useState<ResolveResult | null>(null);
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<MobilePane>('chat');
  const createLock = useRef(false);

  const refreshList = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.investigations });
    return queryClient.fetchQuery({
      queryKey: queryKeys.investigations,
      queryFn: listInvestigations,
    });
  }, [queryClient]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await getInvestigation(id);
      setDetail(data);
      setActiveId(data.id);
      return data;
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : 'Failed to load investigation');
      return null;
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const selectCase = useCallback(
    (id: string) => {
      setActiveId(id);
      setMobilePane('chat');
      router.replace(`/app/investigations?id=${encodeURIComponent(id)}`);
      void loadDetail(id);
    },
    [loadDetail, router],
  );

  const startBlank = useCallback(() => {
    setActiveId(null);
    setDetail(null);
    setError(null);
    setDraft('');
    setStartingQuery(null);
    setPendingResolution(null);
    setPendingQuery(null);
    setMobilePane('chat');
    router.replace('/app/investigations');
  }, [router]);

  const startInvestigation = useCallback(
    async (
      query: string,
      selection?: {
        selectedAddress: string;
        selectedChain?: string;
        selectedType?: string;
        target?: string;
      },
    ) => {
      const trimmed = query.trim();
      if (!trimmed || createLock.current) return;
      createLock.current = true;

      setCreating(true);
      setBusy(true);
      setError(null);
      setStartingQuery(trimmed);
      setDetail(null);
      setActiveId(null);
      setMobilePane('chat');
      if (!selection) setPendingResolution(null);

      try {
        // Resolve first so ambiguous names (PEPE) and unmarked 0x show the picker.
        if (!selection) {
          try {
            const resolution = await resolveQuery({ query: trimmed });
            const gate = needsEvmChainClarification(trimmed);
            // Unmarked 0x: always show picker (wallet vs token / multi-chain).
            if (gate.needed) {
              const candidates = await enrichEvmPickerCandidates(
                trimmed,
                gate.address,
                resolution,
              );
              setPendingQuery(trimmed);
              setPendingResolution({
                ...resolution,
                resolved: null,
                candidates,
                requiresUserSelection: true,
              });
              setError(null);
              bootstrappedQueries.delete(trimmed);
              return;
            }
            if (resolution.requiresUserSelection && resolution.candidates.length > 0) {
              setPendingQuery(trimmed);
              setPendingResolution(resolution);
              setError(null);
              bootstrappedQueries.delete(trimmed);
              return;
            }
            if (
              resolution.intent === 'token_name' &&
              !resolution.resolved &&
              resolution.candidates.length === 0
            ) {
              setPendingResolution(null);
              setPendingQuery(null);
              setError('Could not resolve that name to a blockchain entity.');
              bootstrappedQueries.delete(trimmed);
              return;
            }
          } catch {
            const gate = needsEvmChainClarification(trimmed);
            if (gate.needed) {
              setPendingQuery(trimmed);
              setPendingResolution(buildEvmChainResolution(trimmed, gate.address));
              setError(null);
              bootstrappedQueries.delete(trimmed);
              return;
            }
          }
        }

        const target =
          selection?.target ||
          selection?.selectedAddress ||
          targetParam?.trim() ||
          extractAddressHint(trimmed);
        const type =
          mapKindToInvestigationType(selection?.selectedType) ||
          mapKindToInvestigationType(kindParam);
        const created = await createInvestigation({
          query: trimmed,
          target,
          type,
          selectedAddress: selection?.selectedAddress,
          selectedChain: selection?.selectedChain,
          selectedType: selection?.selectedType,
        });
        setPendingResolution(null);
        setPendingQuery(null);
        setDetail(created);
        setActiveId(created.id);
        await refreshList();
        router.replace(`/app/investigations?id=${encodeURIComponent(created.id)}`);
      } catch (err) {
        if (isResolveSelectionRequiredError(err)) {
          const resolution = getErrorResolution(err);
          if (resolution?.candidates?.length) {
            setPendingQuery(trimmed);
            setPendingResolution(resolution);
            setError(null);
            bootstrappedQueries.delete(trimmed);
            return;
          }
        }
        if (isResolveNoMatchError(err)) {
          setPendingResolution(null);
          setPendingQuery(null);
          setError(err instanceof Error ? err.message : 'No matching entity');
          bootstrappedQueries.delete(trimmed);
          return;
        }
        bootstrappedQueries.delete(trimmed);
        setError(err instanceof Error ? err.message : 'Failed to start investigation');
      } finally {
        createLock.current = false;
        setCreating(false);
        setBusy(false);
        setStartingQuery(null);
      }
    },
    [kindParam, refreshList, router, targetParam],
  );

  const onSelectCandidate = useCallback(
    (candidate: ResolveCandidate) => {
      const q = pendingQuery || pendingResolution?.query || draft;
      if (!q.trim()) return;
      const clarified = withExplicitSelection(q, candidate);
      setPendingResolution(null);
      setPendingQuery(null);

      // Follow-up in an open case: send clarified message instead of creating a new case.
      if (activeId && detail) {
        void (async () => {
          setBusy(true);
          setAwaitingReply(true);
          setError(null);
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  messages: [
                    ...prev.messages,
                    {
                      id: `local-${Date.now()}`,
                      investigationId: activeId,
                      role: 'USER',
                      content: clarified,
                      createdAt: new Date().toISOString(),
                      metadata: null,
                    },
                  ],
                }
              : prev,
          );
          try {
            const next = await addInvestigationMessage(activeId, clarified);
            setDetail(next);
            await refreshList();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to send message');
            await loadDetail(activeId);
          } finally {
            setAwaitingReply(false);
            setBusy(false);
          }
        })();
        return;
      }

      void startInvestigation(clarified, {
        selectedAddress: candidate.address,
        selectedChain: candidate.chainId,
        selectedType: candidate.type,
        target: candidate.address,
      });
    },
    [
      activeId,
      detail,
      draft,
      loadDetail,
      pendingQuery,
      pendingResolution?.query,
      refreshList,
      startInvestigation,
    ],
  );

  // Surface list load errors
  useEffect(() => {
    if (listQuery.isError) {
      setError(
        listQuery.error instanceof Error
          ? listQuery.error.message
          : 'Failed to load investigations',
      );
    }
  }, [listQuery.error, listQuery.isError]);

  // Open by id
  useEffect(() => {
    if (!idParam) return;
    if (detail?.id === idParam) return;
    setActiveId(idParam);
    void loadDetail(idParam);
  }, [detail?.id, idParam, loadDetail]);

  // Bootstrap from ?q= once (top bar / marketing handoff)
  useEffect(() => {
    const q = qParam?.trim();
    if (!q) return;
    if (idParam) return;
    if (bootstrappedQueries.has(q)) return;
    bootstrappedQueries.add(q);
    setDraft(q);
    void startInvestigation(q);
  }, [idParam, qParam, startInvestigation]);

  async function onSend(content: string) {
    if (!activeId || busy) return;

    const gate = needsEvmChainClarification(content, {
      address: detail?.target ?? null,
      chain: parseExplicitChainHint(detail?.query ?? '')?.chainId ?? null,
    });
    if (gate.needed) {
      setBusy(true);
      setError(null);
      try {
        const resolution = await resolveQuery({ query: content });
        // Unmarked 0x: always show picker — Dex-enrich for token hits.
        const candidates = await enrichEvmPickerCandidates(
          content,
          gate.address,
          resolution,
        );
        setPendingQuery(content);
        setPendingResolution({
          ...resolution,
          resolved: null,
          candidates,
          requiresUserSelection: true,
        });
        return;
      } catch {
        setPendingQuery(content);
        setPendingResolution(buildEvmChainResolution(content, gate.address));
        return;
      } finally {
        setBusy(false);
      }
    }

    setBusy(true);
    setAwaitingReply(true);
    setError(null);
    // Optimistic user bubble while SIC thinks
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            messages: [
              ...prev.messages,
              {
                id: `local-${Date.now()}`,
                investigationId: activeId,
                role: 'USER',
                content,
                createdAt: new Date().toISOString(),
                metadata: null,
              },
            ],
          }
        : prev,
    );
    try {
      const next = await addInvestigationMessage(activeId, content);
      setAwaitingReply(false);
      setDetail(next);
      await refreshList();

      const last = [...next.messages].reverse().find((m) => m.role === 'ASSISTANT');
      const meta = last?.metadata as
        | {
            tools?: string[];
            activeToken?: {
              address?: string;
              chain?: string;
              symbol?: string | null;
            } | null;
          }
        | null
        | undefined;
      const tools = meta?.tools ?? [];
      const askedChart = /\b(chart|candles?|ohlcv|price action)\b/i.test(content);
      const shouldOpen =
        tools.includes('sic_open_chart') ||
        tools.includes('nansen_token_ohlcv') ||
        askedChart;
      if (shouldOpen && meta?.activeToken?.address && charts) {
        charts.openChart({
          chain:
            meta.activeToken.chain ||
            parseExplicitChainHint(detail?.query ?? '')?.chainId ||
            'ethereum',
          address: meta.activeToken.address,
          symbol: meta.activeToken.symbol,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
      await loadDetail(activeId);
    } finally {
      setAwaitingReply(false);
      setBusy(false);
    }
  }

  async function onRerun() {
    if (!activeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await runInvestigation(activeId);
      setDetail(next);
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-run investigation');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveReport() {
    if (!activeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const report = await generateInvestigationReport(activeId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.reports });
      await loadDetail(activeId);
      router.push(`/app/reports?id=${encodeURIComponent(report.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save report');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (busyId) return;
    const ok = await confirm({
      title: 'Delete this investigation?',
      description: 'This cannot be undone.',
      confirmLabel: 'Delete investigation',
    });
    if (!ok) return;
    setBusyId(id);
    setError(null);
    try {
      await deleteInvestigation(id);
      const nextItems = await refreshList();
      if (activeId === id) {
        const next = nextItems[0];
        if (next) {
          selectCase(next.id);
        } else {
          startBlank();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete investigation');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Mobile pane switcher */}
      <div className="flex shrink-0 border-b border-sic-border lg:hidden">
        {(
          [
            { id: 'list', label: 'History', icon: History },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'evidence', label: 'Evidence', icon: PanelRight },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMobilePane(item.id)}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[9px] font-medium leading-tight',
              mobilePane === item.id
                ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
                : 'text-sic-muted',
            )}
          >
            <item.icon className="h-3.5 w-3.5" strokeWidth={1.7} />
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)_320px] xl:grid-cols-[280px_minmax(0,1fr)_340px]">
        <div
          className={cn(
            'h-full min-h-0',
            mobilePane === 'list' ? 'block' : 'hidden',
            'lg:block',
          )}
        >
          <CaseListPane
            items={items}
            activeId={activeId}
            loading={listLoading}
            busyId={busyId}
            onSelect={selectCase}
            onDelete={onDelete}
            onNew={startBlank}
          />
        </div>

        <div
          className={cn(
            'h-full min-h-0',
            mobilePane === 'chat' ? 'block' : 'hidden',
            'lg:block',
          )}
        >
          <ChatPane
            detail={detail}
            loading={detailLoading && !!idParam}
            creating={creating}
            startingQuery={startingQuery || pendingQuery}
            busy={busy}
            awaitingReply={awaitingReply}
            error={error}
            onStart={startInvestigation}
            onSend={onSend}
            onRerun={onRerun}
            onSaveReport={onSaveReport}
            draft={draft}
            onDraftChange={setDraft}
            pendingResolution={pendingResolution}
            onSelectCandidate={onSelectCandidate}
            onDismissResolution={() => {
              setPendingResolution(null);
              setPendingQuery(null);
            }}
          />
        </div>

        <div
          className={cn(
            'h-full min-h-0',
            mobilePane === 'evidence' ? 'block' : 'hidden',
            'lg:block',
          )}
        >
          <EvidencePane detail={detail} loading={detailLoading && !!idParam} />
        </div>
      </div>
    </div>
  );
}
