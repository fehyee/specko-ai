'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Info, Search, Star } from 'lucide-react';

import { TokenChartAnchor } from '@/components/charts/TokenChartAnchor';
import { AiChatIcon } from '@/components/icons/product-icons';
import { LinkedWalletsPopup } from '@/components/graph/LinkedWalletsPopup';
import { WalletFingerprint } from '@/components/graph/WalletFingerprint';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { useFeatureFlag } from '@/lib/use-feature-flags';
import {
  fetchGraphWalletMeta,
  fingerprintTag,
  formatUsdCompact,
  formatWalletAge,
  graphNeighbors,
  graphNodeIdentity,
  walletCardStats,
  type GraphEdge,
  type GraphExpandMode,
  type GraphNode,
} from '@/lib/graph-desk';
import {
  loadWalletHoverTrades,
  type GraphHoverTrade,
} from '@/lib/graph-hover-trades';

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="font-mono text-[10px] tracking-[0.14em] text-sic-muted uppercase">{title}</p>
      <div className="mt-1.5 space-y-1 text-sm text-sic-foreground">{children}</div>
    </div>
  );
}

function Line({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <p className="flex gap-2 text-[13px] leading-snug">
      <span className="inline-flex shrink-0 items-center gap-1 text-sic-muted">
        {k}
        {hint ? (
          <span className="relative inline-flex">
            <button
              type="button"
              className="peer rounded-sm text-sic-muted/80 outline-none transition-colors hover:text-sic-foreground focus-visible:text-sic-foreground focus-visible:ring-1 focus-visible:ring-sic-primary/40"
              aria-label={hint}
            >
              <Info className="h-3 w-3" strokeWidth={1.75} aria-hidden />
            </button>
            <span
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 w-max max-w-[12rem] -translate-x-1/2 rounded border border-sic-border bg-sic-surface px-2 py-1.5 text-left font-mono text-[10px] leading-snug text-sic-muted shadow-lg invisible opacity-0 transition-opacity duration-100 peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100"
            >
              {hint}
            </span>
          </span>
        ) : null}
      </span>
      <span className="min-w-0 truncate">{v}</span>
    </p>
  );
}

type TradeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; trades: GraphHoverTrade[] }
  | { status: 'empty' }
  | { status: 'error'; message: string };

type AgeState =
  | { status: 'idle' | 'ready'; value: string | null }
  | { status: 'loading' }
  | { status: 'error' };

export function GraphNodeSidebar({
  selected,
  nodes,
  edges,
  seed,
  expandModes,
  busy,
  onExpand,
  onExpandAll,
  onInvestigate,
  onWatch,
  onPathFrom,
  onPathTo,
  onWalletMeta,
}: {
  selected: GraphNode | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  seed: GraphNode | null;
  expandModes: Array<{ id: GraphExpandMode; label: string }>;
  busy: string | null;
  onExpand: (modes: GraphExpandMode[]) => void;
  onExpandAll: () => void;
  onInvestigate: (node: GraphNode) => void;
  onWatch: (node: GraphNode) => void;
  onPathFrom: () => void;
  onPathTo: () => void;
  onWalletMeta?: (nodeId: string, patch: {
    firstSeen?: string;
    label?: string;
    smartMoneyScore?: number;
    rugRisk?: 'low' | 'medium' | 'high';
    riskFlags?: string[];
    clusterSize?: number;
  }) => void;
}) {
  const { enabled: tradeEnabled } = useFeatureFlag('trade_execution');
  const [tradeState, setTradeState] = useState<TradeState>({ status: 'idle' });
  const [ageState, setAgeState] = useState<AgeState>({ status: 'idle', value: null });
  const [clusterOpen, setClusterOpen] = useState(false);
  const enrichedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!selected || selected.kind !== 'wallet') {
      setAgeState({ status: 'idle', value: null });
      return;
    }

    const knownAge = formatWalletAge(selected.firstSeen);
    if (knownAge) setAgeState({ status: 'ready', value: knownAge });

    if (enrichedRef.current.has(selected.id)) {
      if (!knownAge) setAgeState({ status: 'ready', value: knownAge });
      return;
    }

    let cancelled = false;
    if (!knownAge) setAgeState({ status: 'loading' });
    enrichedRef.current.add(selected.id);

    void fetchGraphWalletMeta({ chain: selected.chain, address: selected.address })
      .then((meta) => {
        if (cancelled) return;
        onWalletMeta?.(selected.id, {
          firstSeen: meta.firstSeen || undefined,
          label: meta.label || undefined,
          smartMoneyScore: meta.smartMoneyScore ?? undefined,
          rugRisk:
            meta.rugRisk === 'low' || meta.rugRisk === 'medium' || meta.rugRisk === 'high'
              ? meta.rugRisk
              : undefined,
          riskFlags: meta.riskFlags?.length ? meta.riskFlags : undefined,
          clusterSize: meta.clusterSize ?? undefined,
        });
        if (meta.firstSeen) {
          setAgeState({ status: 'ready', value: formatWalletAge(meta.firstSeen) });
        } else if (!knownAge) {
          setAgeState({ status: 'ready', value: null });
        }
      })
      .catch(() => {
        enrichedRef.current.delete(selected.id);
        if (!cancelled && !knownAge) setAgeState({ status: 'error' });
      });

    return () => {
      cancelled = true;
    };
  }, [
    selected?.id,
    selected?.kind,
    selected?.chain,
    selected?.address,
    selected?.firstSeen,
    onWalletMeta,
  ]);

  useEffect(() => {
    setClusterOpen(false);
  }, [selected?.id]);

  useEffect(() => {
    if (!selected || selected.kind !== 'wallet') {
      setTradeState({ status: 'idle' });
      return;
    }

    let cancelled = false;
    setTradeState({ status: 'loading' });
    const timer = window.setTimeout(() => {
      void loadWalletHoverTrades(selected.chain, selected.address).then((result) => {
        if (cancelled) return;
        if (result.status === 'ok') setTradeState({ status: 'ok', trades: result.trades });
        else if (result.status === 'empty') setTradeState({ status: 'empty' });
        else setTradeState({ status: 'error', message: result.message });
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selected?.id, selected?.kind, selected?.chain, selected?.address]);

  if (!selected) {
    return (
      <section className="border border-sic-border bg-sic-surface/30 p-3">
        <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Selected node</p>
        <p className="mt-2 text-sm text-sic-muted">Click a node on the canvas.</p>
      </section>
    );
  }

  const card = walletCardStats(selected, edges, seed, nodes);
  const neighbors = graphNeighbors(selected, nodes, edges);
  const ageLabel =
    ageState.status === 'ready'
      ? ageState.value
      : ageState.status === 'loading'
        ? 'Loading…'
        : ageState.status === 'error'
          ? 'Unavailable'
          : formatWalletAge(selected.firstSeen);
  const tokenNeighbors = neighbors.filter((n) => n.node.kind === 'token');
  const bought = neighbors.filter((n) => n.edge.kind === 'bought').length;
  const sold = neighbors.filter((n) => n.edge.kind === 'sold').length;
  const cps = neighbors.filter((n) => n.edge.kind === 'counterparty' || n.edge.kind === 'related').length;
  const holderCount = neighbors.filter((n) => n.edge.kind === 'holder').length;
  const flowCount = neighbors.filter((n) => n.edge.kind === 'exposure').length;
  const activityBits: Array<{ label: string; className: string }> = [
    bought ? { label: `${bought} bought`, className: 'text-sic-success' } : null,
    sold ? { label: `${sold} sold`, className: 'text-sic-danger' } : null,
    cps ? { label: `${cps} linked wallets`, className: 'text-sic-foreground' } : null,
    holderCount ? { label: `${holderCount} holders`, className: 'text-sic-foreground' } : null,
    flowCount ? { label: `${flowCount} flow links`, className: 'text-sic-foreground' } : null,
  ].filter((bit): bit is { label: string; className: string } => Boolean(bit));

  const behaviourLabel =
    card.behaviour === 'HOLD'
      ? 'Holder'
      : card.behaviour === 'ACCUM'
        ? 'Accumulator'
        : card.behaviour === 'FLIP'
          ? 'Flipper'
          : card.behaviour === 'SELL'
            ? 'Seller'
            : null;

  return (
    <>
    <section className="border border-sic-border bg-sic-surface/30 p-3">
      <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">Selected node</p>

      <div className="mt-2 flex items-start gap-2.5">
        <WalletFingerprint address={selected.address} kind={selected.kind} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-medium text-sic-foreground">{card.identity}</p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <p className="font-mono text-[12px] tracking-wide text-sic-primary">{card.tag}</p>
            <CopyAddressButton address={selected.address} size="sm" />
          </div>
          {selected.kind === 'wallet' && ageLabel ? (
            <p className="mt-1 font-mono text-[11px] text-sic-muted">Age · {ageLabel}</p>
          ) : null}
          {card.badges.length ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {card.badges.map((badge) => (
                <span
                  key={badge.id}
                  className={
                    badge.tone === 'danger'
                      ? 'border border-sic-danger/50 px-1.5 py-px font-mono text-[9px] uppercase text-sic-danger'
                      : badge.tone === 'warning'
                        ? 'border border-sic-warning/50 px-1.5 py-px font-mono text-[9px] uppercase text-sic-warning'
                        : badge.tone === 'primary'
                          ? 'border border-sic-primary/50 px-1.5 py-px font-mono text-[9px] uppercase text-sic-primary'
                          : 'border border-sic-border px-1.5 py-px font-mono text-[9px] uppercase text-sic-muted'
                  }
                >
                  {badge.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <Section title={selected.kind === 'wallet' ? 'Wallet overview' : 'Token overview'}>
          <Line k="Identity" v={graphNodeIdentity(selected)} />
          <div className="flex items-start gap-1.5">
            <p className="min-w-0 flex-1 break-all font-mono text-[11px] text-sic-muted">
              {selected.chain} · {selected.address}
            </p>
            <CopyAddressButton address={selected.address} size="sm" className="mt-0.5" />
          </div>
          {selected.kind === 'wallet' ? (
            <>
              <Line k="Age" v={ageLabel || 'Unknown'} />
              {card.smr != null ? <Line k="SMR" v={`${card.smr}%`} /> : null}
              {card.rugRisk ? (
                <Line k="Rug risk" v={card.rugRisk} hint="Lower is better" />
              ) : null}
              {card.cluster && card.cluster.count > 0 ? (
                <p className="flex items-baseline gap-2 text-[13px] leading-snug">
                  <span className="shrink-0 text-sic-muted">Cluster</span>
                  <button
                    type="button"
                    onClick={() => setClusterOpen(true)}
                    className="min-w-0 text-left font-semibold text-sic-primary underline decoration-sic-primary/40 underline-offset-2 transition-colors hover:text-sic-primary/90 hover:decoration-sic-primary"
                    title="View linked wallets"
                  >
                    {card.cluster.ownershipPct != null
                      ? `${card.cluster.count} linked · ${
                          card.cluster.ownershipPct >= 10
                            ? card.cluster.ownershipPct.toFixed(0)
                            : card.cluster.ownershipPct.toFixed(1)
                        }% total`
                      : `${card.cluster.count} linked wallets`}
                  </button>
                </p>
              ) : null}
            </>
          ) : null}
        </Section>

        {selected.kind === 'wallet' ? (
          <Section title="Trade history · 30d">
            {tradeState.status === 'loading' || tradeState.status === 'idle' ? (
              <p className="text-[12px] text-sic-muted">Loading DEX swaps…</p>
            ) : null}
            {tradeState.status === 'error' ? (
              <p className="text-[12px] text-sic-warning">{tradeState.message}</p>
            ) : null}
            {tradeState.status === 'empty' ? (
              <p className="text-[12px] text-sic-muted">No DEX trades in this window.</p>
            ) : null}
            {tradeState.status === 'ok' ? (
              <ul className="space-y-1.5">
                {tradeState.trades.map((trade) => (
                  <li key={trade.id} className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-mono text-[12px]">
                      <span className="text-sic-danger">{trade.sold}</span>
                      <span className="text-sic-muted"> → </span>
                      <span className="text-sic-success">{trade.bought}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-sic-muted">
                      {trade.usdLabel}
                      <span className="text-sic-muted/70"> · {trade.whenLabel}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link
              href={`/app/wallets/${encodeURIComponent(selected.chain)}/${encodeURIComponent(selected.address)}`}
              className="inline-block font-mono text-[10px] tracking-wide text-sic-primary hover:underline"
            >
              Open full wallet hub →
            </Link>
          </Section>
        ) : null}

        {card.valueUsd != null ? (
          <Section title="Position">
            <Line k="Value" v={formatUsdCompact(card.valueUsd) || '—'} />
            {seed?.kind === 'token' ? (
              <Line k="Vs" v={graphNodeIdentity(seed)} />
            ) : null}
          </Section>
        ) : null}

        {activityBits.length ? (
          <Section title="Activity">
            <p className="text-[13px]">
              {activityBits.map((bit, index) => (
                <span key={bit.label}>
                  {index > 0 ? <span className="text-sic-muted"> · </span> : null}
                  <span className={bit.className}>{bit.label}</span>
                </span>
              ))}
            </p>
          </Section>
        ) : null}

        {behaviourLabel ? (
          <Section title="Behaviour">
            <p
              className={
                card.behaviour === 'ACCUM'
                  ? 'font-mono text-[12px] tracking-wide text-sic-success uppercase'
                  : card.behaviour === 'SELL'
                    ? 'font-mono text-[12px] tracking-wide text-sic-danger uppercase'
                    : 'font-mono text-[12px] tracking-wide text-sic-foreground uppercase'
              }
            >
              {behaviourLabel}
            </p>
            <p className="text-[12px] text-sic-muted">
              From links to the seeded token on this canvas.
            </p>
          </Section>
        ) : null}

        {card.smScore != null ? (
          <Section title="Smart Money Rate">
            <div className="flex items-center gap-2">
              <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-sic-border/80">
                <div
                  className="h-full rounded-full bg-sic-primary"
                  style={{ width: `${Math.max(4, Math.min(100, card.smScore))}%` }}
                />
              </div>
              <span className="font-mono text-[12px] text-sic-primary">{card.smScore}%</span>
            </div>
            <p className="text-[11px] text-sic-muted">Win-rate style smart money rank for this wallet.</p>
          </Section>
        ) : null}

        {selected.riskLevel && selected.riskLevel !== 'unknown' ? (
          <Section title="Risk">
            <Line k="Level" v={selected.riskLevel} />
            {selected.riskFlags?.length ? (
              <p className="text-[12px] text-sic-warning">{selected.riskFlags.join(' · ')}</p>
            ) : (
              <p className="text-[12px] text-sic-muted">No security flags on this address.</p>
            )}
          </Section>
        ) : null}

        {card.positions.length ? (
          <Section title="On this graph">
            {card.positions.slice(0, 8).map((row) => (
              <p key={`${row.kind}:${row.token}`} className="truncate font-mono text-[12px] text-sic-muted">
                <span
                  className={
                    row.kind === 'bought'
                      ? 'text-sic-success uppercase'
                      : row.kind === 'sold'
                        ? 'text-sic-danger uppercase'
                        : 'text-sic-foreground uppercase'
                  }
                >
                  {row.kind}
                </span>
                {' · '}
                {row.token}
                {row.valueUsd != null ? ` · ${formatUsdCompact(row.valueUsd)}` : ''}
              </p>
            ))}
          </Section>
        ) : null}

        {tokenNeighbors.length && !card.positions.length ? (
          <Section title="Token links">
            {tokenNeighbors.slice(0, 6).map(({ node, edge }) => (
              <p key={node.id} className="truncate font-mono text-[12px] text-sic-muted">
                <span className="text-sic-foreground">{graphNodeIdentity(node)}</span>
                {' · '}
                <span
                  className={
                    edge.kind === 'bought'
                      ? 'text-sic-success'
                      : edge.kind === 'sold'
                        ? 'text-sic-danger'
                        : undefined
                  }
                >
                  {edge.kind}
                </span>
                {edge.valueUsd != null ? ` · ${formatUsdCompact(edge.valueUsd)}` : ''}
              </p>
            ))}
          </Section>
        ) : null}

        {neighbors.length ? (
          <Section title="Relationships">
            {neighbors.slice(0, 8).map(({ node, edge }) => (
              <p key={`${edge.id}:${node.id}`} className="truncate font-mono text-[12px] text-sic-muted">
                <span className="text-sic-primary">{fingerprintTag(node.address)}</span>
                {' · '}
                <span
                  className={
                    edge.kind === 'bought'
                      ? 'text-sic-success'
                      : edge.kind === 'sold'
                        ? 'text-sic-danger'
                        : undefined
                  }
                >
                  {edge.kind}
                </span>
                {' · '}
                {graphNodeIdentity(node)}
              </p>
            ))}
          </Section>
        ) : null}

        <div className="flex flex-wrap gap-1">
          {expandModes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              disabled={!!busy}
              onClick={() => onExpand([mode.id])}
              className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
            >
              {mode.label}
            </button>
          ))}
          <button
            type="button"
            disabled={!!busy}
            onClick={onExpandAll}
            className="border border-sic-primary/40 bg-sic-primary-muted px-2 py-1 font-mono text-[9px] uppercase text-sic-primary disabled:opacity-50"
          >
            Expand all
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {selected.kind === 'token' ? (
            <TokenChartAnchor
              token={{
                chain: selected.chain,
                address: selected.address,
                symbol: selected.label,
              }}
            >
              <span className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground">
                Chart
              </span>
            </TokenChartAnchor>
          ) : null}
          <Link
            href={
              selected.kind === 'token'
                ? `/app/tokens/${encodeURIComponent(selected.chain)}/${encodeURIComponent(selected.address)}`
                : `/app/wallets/${encodeURIComponent(selected.chain)}/${encodeURIComponent(selected.address)}`
            }
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
          >
            Hub
          </Link>
          {tradeEnabled ? (
            <Link
              href={
                selected.kind === 'token'
                  ? `/app/trade?chain=${encodeURIComponent(selected.chain)}&token=${encodeURIComponent(selected.address)}&side=buy`
                  : `/app/trade?chain=${encodeURIComponent(selected.chain)}&wallet=${encodeURIComponent(selected.address)}&action=copy`
              }
              className="inline-flex items-center gap-1 border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
              title="Specko Trade"
            >
              <ArrowLeftRight className="inline h-3 w-3" strokeWidth={1.7} />
              Trade
            </Link>
          ) : null}
          <Link
            href={`/app/ask?q=${encodeURIComponent(
              `Map relationships for ${selected.label} (${selected.address}) on ${selected.chain}`,
            )}`}
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
            title="Ask Specko AI"
          >
            <AiChatIcon className="inline h-3 w-3" />
          </Link>
          <button
            type="button"
            disabled={busy === 'investigate'}
            onClick={() => onInvestigate(selected)}
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
          >
            <Search className="inline h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={busy === 'watch'}
            onClick={() => onWatch(selected)}
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground disabled:opacity-50"
          >
            <Star className="inline h-3 w-3" />
          </button>
          <button
            type="button"
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
            onClick={onPathFrom}
          >
            Path from
          </button>
          <button
            type="button"
            className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted hover:text-sic-foreground"
            onClick={onPathTo}
          >
            Path to
          </button>
        </div>
      </div>
    </section>

    {selected.kind === 'wallet' && card.cluster && card.cluster.count > 0 ? (
      <LinkedWalletsPopup
        open={clusterOpen}
        onClose={() => setClusterOpen(false)}
        seed={selected}
        nodes={nodes}
        edges={edges}
        expectedCount={card.cluster.count}
      />
    ) : null}
    </>
  );
}
