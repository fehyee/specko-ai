'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Download,
  GitBranch,
  Loader2,
  Pin,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { UpgradeNodesHint } from '@/components/billing/UpgradeNodesHint';
import { GraphCanvas } from '@/components/graph/GraphCanvas';
import { GraphNodeSidebar } from '@/components/graph/GraphNodeSidebar';
import { LoadingGif } from '@/components/ui/PageLoader';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { SicSelect } from '@/components/ui/SicSelect';
import {
  downloadGraphSnapshot,
  expandGraphNode,
  findGraphPath,
  findSessionPath,
  loadGraphSnapshot,
  mergeGraph,
  sanitizeGraphWarnings,
  saveGraphSnapshot,
  scoreGraphRisk,
  type GraphEdge,
  type GraphExpandMode,
  type GraphNode,
  type GraphNodeKind,
} from '@/lib/graph-desk';
import { createInvestigation, getInvestigation } from '@/lib/investigations';
import { publicDataNote } from '@/lib/public-copy';
import { toggleWatchlistItem } from '@/lib/watchlists-api';

const CHAINS = [
  { id: 'robinhood', label: 'Robinhood' },
  { id: 'ethereum', label: 'Ethereum' },
  { id: 'solana', label: 'Solana' },
  { id: 'base', label: 'Base' },
  { id: 'arbitrum', label: 'Arbitrum' },
  { id: 'bsc', label: 'BNB Chain' },
] as const;

const WALLET_MODES: { id: GraphExpandMode; label: string }[] = [
  { id: 'counterparties', label: 'Counterparties' },
  { id: 'related', label: 'Related' },
  { id: 'breadcrumbs_out', label: 'Flow out' },
  { id: 'breadcrumbs_in', label: 'Flow in' },
];

const TOKEN_MODES: { id: GraphExpandMode; label: string }[] = [
  { id: 'holders', label: 'Holders' },
  { id: 'bought', label: 'Bought' },
  { id: 'sold', label: 'Sold' },
];

/** Keep the canvas splash up long enough to read, even on fast responses. */
const CANVAS_LOADER_MS = 2400;
const SEEKING_NODES_LABEL = 'Seeking Active Nodes...';

function SeekingNodesTypewriter({ className }: { className?: string }) {
  const [displayed, setDisplayed] = useState('');
  const [typing, setTyping] = useState(true);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setDisplayed(SEEKING_NODES_LABEL);
      setTyping(false);
      return;
    }

    setDisplayed('');
    setTyping(true);
    let index = 0;
    const msPerChar = 42;
    const interval = setInterval(() => {
      index += 1;
      setDisplayed(SEEKING_NODES_LABEL.slice(0, index));
      if (index >= SEEKING_NODES_LABEL.length) {
        clearInterval(interval);
        setTyping(false);
      }
    }, msPerChar);
    return () => clearInterval(interval);
  }, []);

  return (
    <p className={className} aria-label={SEEKING_NODES_LABEL}>
      <span>{displayed}</span>
      {typing ? (
        <span
          aria-hidden
          className="ml-0.5 inline-block h-[0.9em] w-[2px] translate-y-px animate-pulse bg-sic-primary"
        />
      ) : null}
    </p>
  );
}

export function GraphWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [kind, setKind] = useState<GraphNodeKind>('token');
  const [chain, setChain] = useState<string>('robinhood');
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [seedId, setSeedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightEdgeIds, setHighlightEdgeIds] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [pathFrom, setPathFrom] = useState('');
  const [pathTo, setPathTo] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [canvasLoading, setCanvasLoading] = useState(false);
  const [loaderEpoch, setLoaderEpoch] = useState(0);
  const canvasLoaderUntil = useRef(0);
  const canvasLoaderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearCanvasLoaderTimer() {
    if (canvasLoaderTimer.current) {
      clearTimeout(canvasLoaderTimer.current);
      canvasLoaderTimer.current = null;
    }
  }

  function beginCanvasLoader(minMs = CANVAS_LOADER_MS) {
    clearCanvasLoaderTimer();
    canvasLoaderUntil.current = Date.now() + minMs;
    setLoaderEpoch((n) => n + 1);
    setCanvasLoading(true);
  }

  function endCanvasLoader() {
    const wait = Math.max(0, canvasLoaderUntil.current - Date.now());
    clearCanvasLoaderTimer();
    canvasLoaderTimer.current = setTimeout(() => {
      setCanvasLoading(false);
      canvasLoaderTimer.current = null;
    }, wait);
  }

  useEffect(() => () => clearCanvasLoaderTimer(), []);

  const selected = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId],
  );
  const seed = useMemo(
    () => nodes.find((n) => n.id === seedId) ?? null,
    [nodes, seedId],
  );

  const onWalletMeta = useCallback(
    (
      nodeId: string,
      patch: {
        firstSeen?: string;
        label?: string;
        smartMoneyScore?: number;
        rugRisk?: 'low' | 'medium' | 'high';
        riskFlags?: string[];
        clusterSize?: number;
      },
    ) => {
      setNodes((prev) =>
        prev.map((node) => {
          if (node.id !== nodeId) return node;
          const nextLabel =
            patch.label &&
            (node.label === node.address ||
              /^0x[a-fA-F0-9]{3,}…[a-fA-F0-9]{3}$/i.test(node.label) ||
              node.label.length <= 10)
              ? patch.label
              : node.label;
          return {
            ...node,
            firstSeen: patch.firstSeen || node.firstSeen,
            label: nextLabel,
            riskLevel: patch.rugRisk || node.riskLevel,
            riskFlags: patch.riskFlags?.length ? patch.riskFlags : node.riskFlags,
            meta: {
              ...(node.meta ?? {}),
              ...(patch.smartMoneyScore != null
                ? { smartMoneyScore: patch.smartMoneyScore, smartMoney: true }
                : {}),
              ...(patch.rugRisk ? { rugRisk: patch.rugRisk } : {}),
              ...(patch.clusterSize != null ? { clusterSize: patch.clusterSize } : {}),
            },
          };
        }),
      );
    },
    [],
  );

  useEffect(() => {
    const qChain = searchParams.get('chain');
    const qAddress = searchParams.get('address');
    const qKind = searchParams.get('kind');
    const investigationId = searchParams.get('investigationId');

    if (qChain) setChain(qChain.toLowerCase());
    if (qKind === 'token' || qKind === 'wallet') setKind(qKind);
    if (qAddress) {
      const nextKind: GraphNodeKind = qKind === 'wallet' ? 'wallet' : 'token';
      setKind(nextKind);
      setAddress(qAddress);
      void seedAndExpand(
        nextKind,
        (qChain || 'ethereum').toLowerCase(),
        qAddress,
      );
      return;
    }

    if (investigationId) {
      void (async () => {
        try {
          const inv = await getInvestigation(investigationId);
          const target = inv.target || '';
          const invKind: GraphNodeKind =
            inv.type === 'TOKEN' || inv.type === 'CONTRACT' ? 'token' : 'wallet';
          if (target) {
            setKind(invKind);
            setAddress(target);
            setLabel(inv.title || '');
            await seedAndExpand(invKind, chain, target, inv.title || undefined);
          }
        } catch {
          setStatus('Could not load investigation seed');
        }
      })();
      return;
    }

    const snap = loadGraphSnapshot();
    if (snap?.nodes.length) {
      beginCanvasLoader();
      setNodes(snap.nodes);
      setEdges(snap.edges);
      setSeedId(snap.seed?.id ?? snap.nodes[0]?.id ?? null);
      setChain(snap.chain);
      setStatus('Restored local snapshot');
      endCanvasLoader();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function seedAndExpand(
    nextKind: GraphNodeKind,
    nextChain: string,
    nextAddress: string,
    nextLabel?: string,
    modes?: GraphExpandMode[],
  ) {
    setBusy('expand');
    beginCanvasLoader();
    setStatus(null);
    setWarnings([]);
    try {
      const result = await expandGraphNode({
        kind: nextKind,
        chain: nextChain,
        address: nextAddress,
        label: nextLabel,
        modes,
        limit: 16,
      });
      const merged = mergeGraph({ nodes: [], edges: [] }, result);
      setNodes(merged.nodes);
      setEdges(merged.edges);
      setSeedId(result.seed.id);
      setSelectedId(result.seed.id);
      setKind(result.seed.kind);
      if (result.seed.label) setLabel((prev) => prev || result.seed.label);
      setHighlightEdgeIds([]);
      setWarnings(sanitizeGraphWarnings(result.warnings));
      setStatus(
        merged.edges.length
          ? `Seeded ${result.seed.label} · ${merged.nodes.length} nodes · ${merged.edges.length} links`
          : `Seeded ${result.seed.label} — no links yet. Try Token kind or another chain.`,
      );
      persist(merged.nodes, merged.edges, result.seed, nextChain);
    } catch (error) {
      setStatus(publicDataNote(error instanceof Error ? error.message : 'Expand failed', 'Expand failed'));
    } finally {
      setBusy(null);
      endCanvasLoader();
    }
  }

  function persist(
    nextNodes: GraphNode[],
    nextEdges: GraphEdge[],
    seed?: GraphNode | null,
    nextChain = chain,
  ) {
    saveGraphSnapshot({
      version: 1,
      chain: nextChain,
      seed: seed ?? nextNodes.find((n) => n.id === seedId) ?? null,
      nodes: nextNodes,
      edges: nextEdges,
      savedAt: new Date().toISOString(),
    });
  }

  async function onSeed(event: FormEvent) {
    event.preventDefault();
    if (!address.trim()) return;
    await seedAndExpand(kind, chain, address.trim(), label.trim() || undefined);
  }

  async function expandSelected(modes: GraphExpandMode[]) {
    if (!selected) return;
    setBusy('expand-node');
    setWarnings([]);
    try {
      const result = await expandGraphNode({
        kind: selected.kind,
        chain: selected.chain,
        address: selected.address,
        label: selected.label,
        modes,
        limit: 16,
      });
      const merged = mergeGraph({ nodes, edges }, result);
      setNodes(merged.nodes);
      setEdges(merged.edges);
      setWarnings(sanitizeGraphWarnings(result.warnings));
      setStatus(`Expanded ${selected.label} (+${result.nodes.length - 1} nodes)`);
      persist(merged.nodes, merged.edges);
    } catch (error) {
      setStatus(publicDataNote(error instanceof Error ? error.message : 'Expand failed', 'Expand failed'));
    } finally {
      setBusy(null);
    }
  }

  async function runRisk() {
    const wallets = nodes.filter((n) => n.kind === 'wallet');
    if (!wallets.length) {
      setStatus('No wallet nodes to score');
      return;
    }
    setBusy('risk');
    try {
      const result = await scoreGraphRisk({
        chain,
        addresses: wallets.map((w) => w.address),
      });
      const byAddr = new Map(result.items.map((i) => [i.address.toLowerCase(), i]));
      const next = nodes.map((node) => {
        if (node.kind !== 'wallet') return node;
        const hit = byAddr.get(node.address.toLowerCase());
        if (!hit) return node;
        return {
          ...node,
          riskLevel: hit.riskLevel,
          riskFlags: hit.riskFlags,
          meta: {
            ...(node.meta ?? {}),
            ...(hit.riskLevel !== 'unknown' ? { rugRisk: hit.riskLevel } : {}),
          },
        };
      });
      setNodes(next);
      setWarnings(sanitizeGraphWarnings(result.warnings));
      setStatus(`Risk scored ${result.items.length} wallets`);
      persist(next, edges);
    } catch (error) {
      setStatus(publicDataNote(error instanceof Error ? error.message : 'Risk scoring failed', 'Risk scoring failed'));
    } finally {
      setBusy(null);
    }
  }

  async function runPath(mode: 'session' | 'breadcrumbs') {
    const from = pathFrom.trim() || selected?.address || '';
    const to = pathTo.trim();
    if (!from || !to) {
      setStatus('Set path from + to addresses');
      return;
    }
    setBusy('path');
    try {
      if (mode === 'session') {
        const fromNode = nodes.find(
          (n) => n.address.toLowerCase() === from.toLowerCase() || n.id === from,
        );
        const toNode = nodes.find(
          (n) => n.address.toLowerCase() === to.toLowerCase() || n.id === to,
        );
        if (!fromNode || !toNode) {
          setStatus('Both addresses must already be on the canvas for session path');
          return;
        }
        const path = findSessionPath(nodes, edges, fromNode.id, toNode.id);
        if (!path) {
          setHighlightEdgeIds([]);
          setStatus('No path on the current session graph — expand more, or run a path search');
          return;
        }
        setHighlightEdgeIds(path.map((e) => e.id));
        setStatus(`Session path: ${path.length} hop${path.length === 1 ? '' : 's'}`);
        return;
      }

      const result = await findGraphPath({ chain, from, to });
      const merged = mergeGraph({ nodes, edges }, result);
      setNodes(merged.nodes);
      setEdges(merged.edges);
      setHighlightEdgeIds(result.edges.map((e) => e.id));
      setWarnings(sanitizeGraphWarnings(result.warnings));
      setStatus(
        result.ok
          ? `Path found · ${result.edges.length} edges`
          : result.hint || result.warnings[0] || 'Path unavailable',
      );
      persist(merged.nodes, merged.edges);
    } catch (error) {
      setStatus(publicDataNote(error instanceof Error ? error.message : 'Path failed', 'Path failed'));
    } finally {
      setBusy(null);
    }
  }

  async function onInvestigate(node: GraphNode) {
    setBusy('investigate');
    try {
      const inv = await createInvestigation({
        query: node.label,
        title: `Graph: ${node.label}`,
        target: node.address,
        selectedAddress: node.address,
        selectedChain: node.chain,
        type: node.kind === 'token' ? 'TOKEN' : 'WALLET',
      });
      router.push(`/app/investigations?id=${encodeURIComponent(inv.id)}`);
    } finally {
      setBusy(null);
    }
  }

  async function onWatch(node: GraphNode) {
    setBusy('watch');
    try {
      await toggleWatchlistItem({
        kind: node.kind === 'token' ? 'token' : 'wallet',
        title: node.label,
        subtitle: node.chain,
        address: node.address,
        chainId: node.chain,
      });
      setStatus(`Watch toggled · ${node.label}`);
    } finally {
      setBusy(null);
    }
  }

  function pinSnapshot() {
    const snapshot = {
      version: 1 as const,
      chain,
      seed: nodes.find((n) => n.id === seedId) ?? null,
      nodes,
      edges,
      savedAt: new Date().toISOString(),
    };
    saveGraphSnapshot(snapshot);
    downloadGraphSnapshot(snapshot);
    setStatus('Pinned locally + downloaded JSON');
  }

  async function pinToInvestigation() {
    if (!nodes.length) return;
    setBusy('pin');
    try {
      const seed = nodes.find((n) => n.id === seedId) ?? nodes[0];
      if (!seed) return;
      const summary = [
        `Graph snapshot · ${nodes.length} nodes · ${edges.length} edges`,
        `Seed: ${seed.kind} ${seed.address} on ${chain}`,
        ...edges.slice(0, 12).map((e) => `${e.kind}: ${e.source} → ${e.target} (${e.label})`),
      ].join('\n');
      const inv = await createInvestigation({
        query: summary,
        title: `Graph pin: ${seed.label || 'snapshot'}`,
        target: seed.address,
        selectedAddress: seed.address,
        selectedChain: chain,
        type: seed.kind === 'token' ? 'TOKEN' : 'WALLET',
      });
      pinSnapshot();
      router.push(`/app/investigations?id=${encodeURIComponent(inv.id)}`);
    } catch (error) {
      setStatus(publicDataNote(error instanceof Error ? error.message : 'Pin to case failed', 'Pin to case failed'));
    } finally {
      setBusy(null);
    }
  }

  function clearGraph() {
    clearCanvasLoaderTimer();
    setCanvasLoading(false);
    setNodes([]);
    setEdges([]);
    setSeedId(null);
    setSelectedId(null);
    setHighlightEdgeIds([]);
    setWarnings([]);
    setStatus('Canvas cleared');
  }

  const expandModes = selected?.kind === 'token' ? TOKEN_MODES : WALLET_MODES;

  return (
    <div className="space-y-4">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
            Relationships
          </p>
          <h1 className="mt-1 font-display text-2xl tracking-tight text-sic-foreground">
            Graphmap
          </h1>
          <p className="mt-1 text-sm text-sic-muted">
            Seed a wallet or token, expand links, path-find,{' '}
            <span className="font-display text-[15px] font-semibold tracking-wide text-sic-foreground">
              Trace Active Entities
            </span>
            .{' '}
            <span className="font-display text-[15px] font-semibold tracking-wide text-sic-foreground">
              Cluster Connections
            </span>{' '}
            and{' '}
            <span className="font-display text-[15px] font-semibold tracking-wide text-sic-foreground">
              Capital flow
            </span>
            .
          </p>
        </div>
        <div data-tour="graph-toolbar" className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void runRisk()}
            disabled={!!busy || !nodes.length}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sic-border px-3 text-sm text-sic-foreground hover:border-sic-border-strong disabled:opacity-50"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Risk color
          </button>
          <button
            type="button"
            onClick={pinSnapshot}
            disabled={!nodes.length}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={() => void pinToInvestigation()}
            disabled={!!busy || !nodes.length}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sic-primary px-3 text-sm font-medium text-[#0b0f0e] disabled:opacity-50"
          >
            <Pin className="h-3.5 w-3.5" />
            Pin to case
          </button>
        </div>
      </section>

      <form
        data-tour="graph-seed"
        onSubmit={onSeed}
        className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-sic-border/80 bg-sic-surface/40 p-3"
      >
        <label className="block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Kind</span>
          <SicSelect
            value={kind}
            onChange={(v) => setKind(v as GraphNodeKind)}
            aria-label="Kind"
            className="min-w-[7.5rem]"
            buttonClassName={cn(
              'rounded-lg border-sic-primary/40 bg-sic-primary/10 text-sic-primary',
              'shadow-[0_0_12px_rgba(124,255,178,0.22)] hover:border-sic-primary/55 hover:bg-sic-primary/15',
              'hover:shadow-[0_0_18px_rgba(124,255,178,0.32)]',
            )}
            options={[
              { value: 'token', label: 'Token' },
              { value: 'wallet', label: 'Wallet' },
            ]}
          />
        </label>
        <label className="block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Chain</span>
          <SicSelect
            value={chain}
            onChange={setChain}
            aria-label="Chain"
            className="min-w-[7.5rem]"
            buttonClassName={cn(
              'border-sic-primary/40 bg-sic-primary/10 text-sic-primary',
              'shadow-[0_0_12px_rgba(189,255,0,0.28)] hover:border-sic-primary/55 hover:bg-sic-primary/15',
              'hover:shadow-[0_0_18px_rgba(189,255,0,0.4)]',
            )}
            options={CHAINS.map((row) => ({ value: row.id, label: row.label }))}
          />
        </label>
        <label className="min-w-[220px] flex-1 block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Address</span>
          <div className="flex h-9 items-center rounded-xl border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="0x… or mint"
              className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono text-sm outline-none"
            />
            <SearchFieldActions value={address} onValueChange={setAddress} />
          </div>
        </label>
        <label className="block">
          <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">Label</span>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optional"
            className="h-9 border border-sic-border bg-sic-background px-2 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={!!busy || !address.trim()}
          className="inline-flex h-9 items-center gap-1.5 bg-sic-primary px-3 text-sm font-medium text-sic-background disabled:opacity-50"
        >
          {busy === 'expand' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Seed & expand
        </button>
        <button
          type="button"
          onClick={clearGraph}
          className="inline-flex h-9 items-center gap-1.5 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </form>

      <UpgradeNodesHint className="px-0.5" />

      {(status || warnings.length > 0) && (
        <div className="space-y-1 text-xs">
          {status ? <p className="text-sic-muted">{status}</p> : null}
          {warnings.slice(0, 4).map((w) => (
            <p key={w} className="font-mono text-[10px] text-sic-warning">
              {w}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <div data-tour="graph-canvas">
            {canvasLoading || busy === 'expand' ? (
              <div
                className="flex h-[min(70vh,720px)] flex-col items-center justify-center gap-3 rounded-2xl border border-sic-border/80 bg-sic-background"
                role="status"
                aria-live="polite"
                aria-label={SEEKING_NODES_LABEL}
              >
                <LoadingGif height={120} />
                <SeekingNodesTypewriter
                  key={loaderEpoch}
                  className="min-h-[1.25rem] font-mono text-xs tracking-[0.18em] text-sic-muted uppercase"
                />
              </div>
            ) : nodes.length ? (
              <GraphCanvas
                nodes={nodes}
                edges={edges}
                seedId={seedId}
                selectedId={selectedId}
                highlightEdgeIds={highlightEdgeIds}
                onSelect={setSelectedId}
              />
            ) : (
              <div className="flex h-[min(70vh,720px)] items-center justify-center border border-dashed border-sic-border text-sm text-sic-muted">
                Seed a wallet or token to open the relationship canvas.
              </div>
            )}
          </div>

          <section data-tour="graph-path" className="border border-sic-border bg-sic-surface/30 p-3">
            <div className="mb-2 flex items-center gap-2">
              <GitBranch className="h-3.5 w-3.5 text-sic-primary" />
              <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                Path finding
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[160px] flex-1 block">
                <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">From</span>
                <div className="flex h-9 items-center rounded-xl border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
                  <input
                    value={pathFrom}
                    onChange={(e) => setPathFrom(e.target.value)}
                    placeholder={selected?.address || 'Address on canvas'}
                    className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono text-xs outline-none"
                  />
                  <SearchFieldActions value={pathFrom} onValueChange={setPathFrom} />
                </div>
              </label>
              <label className="min-w-[160px] flex-1 block">
                <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">To</span>
                <div className="flex h-9 items-center rounded-xl border border-sic-border bg-sic-background focus-within:border-sic-primary/50">
                  <input
                    value={pathTo}
                    onChange={(e) => setPathTo(e.target.value)}
                    placeholder="Target address"
                    className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono text-xs outline-none"
                  />
                  <SearchFieldActions value={pathTo} onValueChange={setPathTo} />
                </div>
              </label>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void runPath('session')}
                className="h-9 border border-sic-border px-3 text-sm text-sic-foreground disabled:opacity-50"
              >
                Session path
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void runPath('breadcrumbs')}
                className="h-9 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground disabled:opacity-50"
              >
                Find path
              </button>
            </div>
          </section>
        </div>

        <aside data-tour="graph-sidebar" className="space-y-3">
          <GraphNodeSidebar
            selected={selected}
            nodes={nodes}
            edges={edges}
            seed={seed}
            expandModes={expandModes}
            busy={busy}
            onExpand={(modes) => void expandSelected(modes)}
            onExpandAll={() => void expandSelected(expandModes.map((m) => m.id))}
            onInvestigate={(node) => void onInvestigate(node)}
            onWatch={(node) => void onWatch(node)}
            onWalletMeta={onWalletMeta}
            onPathFrom={() => {
              if (!selected) return;
              setPathFrom(selected.address);
              setStatus(`Path from set to ${selected.label}`);
            }}
            onPathTo={() => {
              if (!selected) return;
              setPathTo(selected.address);
              setStatus(`Path to set to ${selected.label}`);
            }}
          />

          <section className="border border-sic-border bg-sic-surface/30 p-3">
            <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Legend</p>
            <ul className="mt-2 space-y-1 font-mono text-[10px] text-sic-muted">
              <li>counterparty / related — wallet links</li>
              <li>holder / bought / sold — token cohort edges</li>
              <li>flow — inbound / outbound exposure</li>
              <li>path — path search or session hops</li>
              <li className={cn('text-sic-warning')}>risk color — security flags</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
