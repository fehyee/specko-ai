'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { WalletFingerprint } from '@/components/graph/WalletFingerprint';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { shortAddress } from '@/lib/entities';
import {
  expandGraphNode,
  fingerprintTag,
  formatWalletAge,
  graphNeighbors,
  type GraphEdge,
  type GraphNode,
} from '@/lib/graph-desk';

export type LinkedWalletRow = {
  id: string;
  chain: string;
  address: string;
  label?: string | null;
  relation: string;
  firstSeen?: string | null;
  onGraph: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  seed: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  expectedCount?: number;
};

function relationLabel(raw: string) {
  const t = raw.trim();
  if (!t) return 'related';
  return t.replace(/_/g, ' ');
}

function rowsFromCanvas(seed: GraphNode, nodes: GraphNode[], edges: GraphEdge[]): LinkedWalletRow[] {
  return graphNeighbors(seed, nodes, edges)
    .filter(
      ({ node, edge }) =>
        node.kind === 'wallet' &&
        (edge.kind === 'related' ||
          edge.kind === 'shared_funding' ||
          edge.kind === 'counterparty' ||
          edge.kind === 'exposure'),
    )
    .map(({ node, edge }) => ({
      id: node.id,
      chain: node.chain,
      address: node.address,
      label: node.label || null,
      relation: edge.label || edge.kind,
      firstSeen: node.firstSeen ?? null,
      onGraph: true,
    }));
}

export function LinkedWalletsPopup({
  open,
  onClose,
  seed,
  nodes,
  edges,
  expectedCount,
}: Props) {
  const canvasRows = useMemo(() => rowsFromCanvas(seed, nodes, edges), [seed, nodes, edges]);
  const [remote, setRemote] = useState<LinkedWalletRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || seed.kind !== 'wallet') return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRemote(null);
    void expandGraphNode({
      kind: 'wallet',
      chain: seed.chain,
      address: seed.address,
      label: seed.label,
      modes: ['related'],
      limit: 50,
    })
      .then((result) => {
        if (cancelled) return;
        const byId = new Map(result.nodes.map((n) => [n.id, n]));
        const rows: LinkedWalletRow[] = [];
        for (const edge of result.edges) {
          if (edge.kind !== 'related' && edge.kind !== 'shared_funding') continue;
          const otherId = edge.source === result.seed.id ? edge.target : edge.source;
          if (otherId === result.seed.id) continue;
          const node = byId.get(otherId);
          if (!node || node.kind !== 'wallet') continue;
          rows.push({
            id: node.id,
            chain: node.chain,
            address: node.address,
            label: node.label || null,
            relation: edge.label || edge.kind,
            firstSeen: node.firstSeen ?? null,
            onGraph: nodes.some((n) => n.id === node.id),
          });
        }
        setRemote(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load linked wallets');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, seed.id, seed.kind, seed.chain, seed.address, seed.label, nodes]);

  const merged = useMemo(() => {
    const map = new Map<string, LinkedWalletRow>();
    for (const row of canvasRows) map.set(row.address.toLowerCase(), row);
    for (const row of remote ?? []) {
      const key = row.address.toLowerCase();
      const prev = map.get(key);
      if (!prev) {
        map.set(key, row);
        continue;
      }
      map.set(key, {
        ...prev,
        label: prev.label || row.label,
        relation: prev.relation || row.relation,
        firstSeen: prev.firstSeen || row.firstSeen,
        onGraph: prev.onGraph || row.onGraph,
      });
    }
    return [...map.values()];
  }, [canvasRows, remote]);

  if (!open) return null;

  const titleCount = expectedCount && expectedCount > merged.length ? expectedCount : merged.length;

  return (
    <div
      className="fixed inset-0 z-[230] flex items-end justify-center p-3 sm:items-center sm:p-6"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        aria-label="Close linked wallets"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="linked-wallets-title"
        className={cn(
          'relative flex max-h-[min(88vh,640px)] w-full max-w-lg flex-col overflow-hidden',
          'border border-sic-border bg-sic-background shadow-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-sic-border px-4 py-3">
          <div className="min-w-0">
            <p
              id="linked-wallets-title"
              className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase"
            >
              Linked wallets
            </p>
            <p className="mt-0.5 truncate text-sm text-sic-foreground">
              Cluster around{' '}
              <span className="font-mono text-sic-primary">
                {fingerprintTag(seed.address)}
              </span>
              {titleCount > 0 ? (
                <span className="text-sic-muted"> · {titleCount}</span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-sic-border text-sic-muted hover:text-sic-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !merged.length ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sic-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading cluster…
            </div>
          ) : error && !merged.length ? (
            <p className="px-4 py-10 text-center text-sm text-sic-danger">{error}</p>
          ) : !merged.length ? (
            <p className="px-4 py-10 text-center text-sm text-sic-muted">
              No linked wallets returned for this address.
            </p>
          ) : (
            <ul className="divide-y divide-sic-border">
              {merged.map((row) => {
                const age = formatWalletAge(row.firstSeen ?? undefined);
                return (
                  <li key={row.id} className="flex items-start gap-3 px-4 py-3">
                    <WalletFingerprint address={row.address} kind="wallet" size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-sm font-semibold text-sic-foreground">
                          {shortAddress(row.address, 5)}
                        </span>
                        <CopyAddressButton address={row.address} size="sm" />
                        {row.onGraph ? (
                          <span className="border border-sic-primary/40 px-1.5 py-px font-mono text-[9px] tracking-wide text-sic-primary uppercase">
                            On graph
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-sic-muted">
                        {row.chain} · {row.address}
                      </p>
                      <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[12px]">
                        <span className="font-medium text-sic-primary">
                          {relationLabel(row.relation)}
                        </span>
                        {row.label ? (
                          <span className="text-sic-foreground/90">{row.label}</span>
                        ) : null}
                        {age ? <span className="text-sic-muted">Age · {age}</span> : null}
                      </p>
                      <Link
                        href={`/app/wallets/${encodeURIComponent(row.chain)}/${encodeURIComponent(row.address)}`}
                        className="mt-1.5 inline-block font-mono text-[10px] tracking-wide text-sic-primary hover:underline"
                        onClick={onClose}
                      >
                        Open wallet hub →
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {loading && merged.length ? (
            <p className="border-t border-sic-border px-4 py-2 font-mono text-[10px] text-sic-muted">
              Refreshing cluster…
            </p>
          ) : null}
          {error && merged.length ? (
            <p className="border-t border-sic-border px-4 py-2 text-[11px] text-sic-warning">{error}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
