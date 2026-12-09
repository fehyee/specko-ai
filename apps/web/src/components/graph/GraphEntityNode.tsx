'use client';

import { memo, useEffect, useState } from 'react';
import Link from 'next/link';
import { Handle, Position, type NodeProps } from '@xyflow/react';

import { cn } from '@sic-ai/ui';

import { WalletFingerprint } from '@/components/graph/WalletFingerprint';
import {
  formatUsdCompact,
  type GraphBadge,
  type GraphBehaviour,
  type GraphCardStats,
  type GraphNode,
  type GraphRiskLevel,
  type GraphTokenPosition,
} from '@/lib/graph-desk';
import {
  loadWalletHoverTrades,
  type GraphHoverTrade,
} from '@/lib/graph-hover-trades';

export type GraphFlowNodeData = GraphNode & {
  card: GraphCardStats;
  focus?: 'self' | 'other' | 'none';
  /** Seed node drawn in the middle of the map. */
  center?: boolean;
};

type TradeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; trades: GraphHoverTrade[] }
  | { status: 'empty' }
  | { status: 'error'; message: string };

function riskDot(level?: GraphRiskLevel) {
  if (level === 'high') return 'bg-sic-danger';
  if (level === 'medium') return 'bg-sic-warning';
  if (level === 'low') return 'bg-sic-success';
  return 'bg-sic-muted';
}

function badgeClass(tone: GraphBadge['tone']) {
  if (tone === 'danger') return 'border-sic-danger/50 text-sic-danger';
  if (tone === 'warning') return 'border-sic-warning/50 text-sic-warning';
  if (tone === 'primary') return 'border-sic-primary/50 text-sic-primary';
  if (tone === 'success') return 'border-sic-success/50 text-sic-success';
  return 'border-sic-border text-sic-muted';
}

function rugTone(level?: GraphRiskLevel) {
  if (level === 'low') return 'text-sic-success';
  if (level === 'medium') return 'text-sic-warning';
  if (level === 'high') return 'text-sic-danger';
  return 'text-sic-muted';
}

function formatCluster(cluster?: GraphCardStats['cluster']) {
  if (!cluster || cluster.count <= 0) return null;
  if (cluster.ownershipPct != null && Number.isFinite(cluster.ownershipPct)) {
    const pct =
      cluster.ownershipPct >= 10
        ? cluster.ownershipPct.toFixed(0)
        : cluster.ownershipPct.toFixed(1);
    return `${cluster.count} = ${pct}% total`;
  }
  return `${cluster.count} linked`;
}

function positionTone(kind: GraphTokenPosition['kind']) {
  if (kind === 'bought') return 'text-sic-success';
  if (kind === 'sold') return 'text-sic-danger';
  return 'text-sic-muted';
}

function behaviourTone(behaviour?: GraphBehaviour) {
  if (behaviour === 'ACCUM') return 'text-sic-success';
  if (behaviour === 'SELL') return 'text-sic-danger';
  if (behaviour === 'FLIP') return 'text-sic-warning';
  return 'text-sic-muted';
}

function positionLine(row: GraphTokenPosition) {
  const verb = row.kind === 'hold' ? 'HOLD' : row.kind === 'bought' ? 'BOUGHT' : 'SOLD';
  const usd = formatUsdCompact(row.valueUsd);
  return usd ? `${verb} ${row.token} · ${usd}` : `${verb} ${row.token}`;
}

function useWalletHoverTrades(enabled: boolean, chain: string, address: string) {
  const [state, setState] = useState<TradeState>({ status: 'idle' });

  useEffect(() => {
    if (!enabled || !chain || !address) {
      setState({ status: 'idle' });
      return;
    }

    let cancelled = false;
    setState({ status: 'loading' });
    const timer = window.setTimeout(() => {
      void loadWalletHoverTrades(chain, address).then((result) => {
        if (cancelled) return;
        if (result.status === 'ok') setState({ status: 'ok', trades: result.trades });
        else if (result.status === 'empty') setState({ status: 'empty' });
        else setState({ status: 'error', message: result.message });
      });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, chain, address]);

  return state;
}

function HoverTradePanel({
  chain,
  address,
  tradeState,
  positions,
}: {
  chain: string;
  address: string;
  tradeState: TradeState;
  positions: GraphTokenPosition[];
}) {
  return (
    <div className="absolute left-0 top-full z-30 mt-2 min-w-[340px] max-w-[440px] border border-sic-border bg-sic-surface px-4 py-3 shadow-xl">
      <p className="font-mono text-[11px] tracking-[0.16em] text-sic-muted uppercase">
        Trade history · 30d
      </p>

      {tradeState.status === 'loading' || tradeState.status === 'idle' ? (
        <p className="mt-2 font-mono text-sm text-sic-muted">Loading swaps…</p>
      ) : null}

      {tradeState.status === 'error' ? (
        <p className="mt-2 font-mono text-sm text-sic-warning">{tradeState.message}</p>
      ) : null}

      {tradeState.status === 'empty' ? (
        <p className="mt-2 font-mono text-sm text-sic-muted">No DEX trades in window</p>
      ) : null}

      {tradeState.status === 'ok' ? (
        <ul className="mt-2 space-y-2">
          {tradeState.trades.map((trade) => (
            <li key={trade.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-mono text-sm text-sic-foreground">
                <span className="text-sic-danger">{trade.sold}</span>
                <span className="text-sic-muted"> → </span>
                <span className="text-sic-success">{trade.bought}</span>
              </span>
              <span className="shrink-0 font-mono text-xs text-sic-muted">
                {trade.usdLabel}
                <span className="text-sic-muted/70"> · {trade.whenLabel}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {positions.length ? (
        <div className="mt-3 border-t border-sic-border/70 pt-3">
          <p className="font-mono text-[11px] tracking-[0.16em] text-sic-muted uppercase">
            On this graph
          </p>
          <ul className="mt-2 space-y-1.5">
            {positions.slice(0, 4).map((row) => (
              <li
                key={`${row.kind}:${row.token}`}
                className={cn(
                  'truncate font-mono text-sm uppercase tracking-wide',
                  positionTone(row.kind),
                )}
              >
                {positionLine(row)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Link
        href={`/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`}
        className="mt-3 block border-t border-sic-border/70 pt-2.5 font-mono text-xs tracking-wide text-sic-primary hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        Open wallet →
      </Link>
    </div>
  );
}

function metaString(meta: Record<string, unknown> | undefined, key: string) {
  const value = meta?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function metaNumber(meta: Record<string, unknown> | undefined, key: string) {
  const value = meta?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function TokenHoverPanel({ node, card }: { node: GraphFlowNodeData; card: GraphCardStats }) {
  const symbol = metaString(node.meta, 'tokenSymbol') || (card.identity !== 'Token' ? card.identity : null);
  const name = metaString(node.meta, 'tokenName');
  const buyTax = metaNumber(node.meta, 'buyTax');
  const sellTax = metaNumber(node.meta, 'sellTax');
  const flags = (node.riskFlags ?? []).slice(0, 4);
  const holderHint = card.positions.filter((p) => p.kind === 'hold').length;

  return (
    <div className="pointer-events-none absolute left-0 top-full z-30 mt-2 min-w-[340px] max-w-[440px] border border-sic-border bg-sic-surface px-4 py-3 shadow-xl">
      <p className="font-mono text-[11px] tracking-[0.16em] text-sic-muted uppercase">Token details</p>
      <p className="mt-2 truncate text-base font-medium text-sic-foreground">
        {name || symbol || card.identity}
      </p>
      {symbol && name && name.toLowerCase() !== symbol.toLowerCase() ? (
        <p className="truncate font-mono text-sm text-sic-primary">{symbol}</p>
      ) : null}
      <p className="mt-2 break-all font-mono text-xs leading-relaxed text-sic-muted">
        {node.chain}
        <span className="text-sic-muted/60"> · </span>
        {node.address}
      </p>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-sm">
        {card.rugRisk ? (
          <span>
            <span className="text-sic-muted">Risk </span>
            <span className={cn('uppercase', rugTone(card.rugRisk))}>{card.rugRisk}</span>
          </span>
        ) : null}
        {buyTax != null ? (
          <span>
            <span className="text-sic-muted">Buy tax </span>
            <span className="text-sic-foreground">{buyTax}%</span>
          </span>
        ) : null}
        {sellTax != null ? (
          <span>
            <span className="text-sic-muted">Sell tax </span>
            <span className="text-sic-foreground">{sellTax}%</span>
          </span>
        ) : null}
        {holderHint > 0 ? (
          <span>
            <span className="text-sic-muted">Linked </span>
            <span className="text-sic-foreground">{holderHint}</span>
          </span>
        ) : null}
      </div>

      {flags.length ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {flags.map((flag) => (
            <li
              key={flag}
              className="border border-sic-danger/40 px-2 py-0.5 font-mono text-xs tracking-wide text-sic-danger uppercase"
            >
              {flag}
            </li>
          ))}
        </ul>
      ) : null}

      {card.badges.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {card.badges.slice(0, 4).map((badge) => (
            <span
              key={badge.id}
              className={cn(
                'border px-2 py-0.5 font-mono text-xs tracking-wide uppercase',
                badgeClass(badge.tone),
              )}
            >
              {badge.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function GraphEntityNodeComponent({ data, selected }: NodeProps) {
  const node = data as GraphFlowNodeData;
  const card = node.card;
  const focus = node.focus ?? 'none';
  const expanded = focus === 'self' || selected;
  const valueLabel = formatUsdCompact(card.valueUsd);
  const showTrades = expanded && node.kind === 'wallet';
  const showTokenDetails = expanded && node.kind === 'token';
  const tradeState = useWalletHoverTrades(showTrades, node.chain, node.address);

  return (
    <div className="relative">
      <div
        className={cn(
          'origin-center transition-[transform,opacity] duration-150 ease-out will-change-transform',
          focus === 'self' ? 'scale-[1.12]' : focus === 'other' ? 'scale-[0.92] opacity-55' : 'scale-100',
        )}
      >
        <div
          className={cn(
            'min-w-[196px] max-w-[240px] border border-sic-border bg-sic-surface px-2.5 py-2 shadow-sm',
            node.kind === 'token' ? 'rounded-sm' : 'rounded-lg',
            selected || focus === 'self' ? 'ring-1 ring-sic-primary' : '',
          )}
        >
          <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-sic-border !bg-sic-primary" />
          <div className="flex items-start gap-2.5">
            {node.center ? null : (
              <WalletFingerprint address={node.address} kind={node.kind} size={36} />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    riskDot(card.rugRisk ?? node.riskLevel),
                  )}
                />
                <p className="truncate text-[12px] leading-tight font-medium text-sic-foreground">
                  {card.identity}
                </p>
              </div>
              <p className="mt-0.5 truncate font-mono text-[10px] leading-none tracking-wide text-sic-primary">
                {card.tag}
                {card.age ? <span className="text-sic-muted"> · {card.age}</span> : null}
              </p>

              {node.kind === 'wallet' ? (
                <div className="mt-1.5 space-y-1">
                  {card.smr != null ? (
                    <div className="flex items-center gap-1.5" title="Smart money rate (win rate)">
                      <span className="w-7 shrink-0 font-mono text-[8px] tracking-wide text-sic-muted uppercase">
                        SMR
                      </span>
                      <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-sic-border/80">
                        <div
                          className="h-full rounded-full bg-sic-primary"
                          style={{ width: `${Math.max(4, Math.min(100, card.smr))}%` }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[9px] text-sic-primary">{card.smr}%</span>
                    </div>
                  ) : null}
                  {card.rugRisk ? (
                    <div
                      className="flex items-center gap-1.5"
                      title="Rug risk — lower is better"
                    >
                      <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-sic-border font-mono text-[8px] text-sic-muted">
                        i
                      </span>
                      <span className="font-mono text-[8px] tracking-wide text-sic-muted uppercase">
                        Rug
                      </span>
                      <span className={cn('font-mono text-[9px] uppercase', rugTone(card.rugRisk))}>
                        {card.rugRisk}
                      </span>
                    </div>
                  ) : null}
                  {formatCluster(card.cluster) ? (
                    <p className="truncate font-mono text-[9px] text-sic-muted" title="Clustered wallets">
                      <span className="text-sic-foreground/80">Cluster</span>
                      {' · '}
                      {formatCluster(card.cluster)}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {card.badges.length ? (
                <div className="mt-1.5 flex flex-wrap gap-0.5">
                  {card.badges.slice(0, 3).map((badge) => (
                    <span
                      key={badge.id}
                      className={cn(
                        'border px-1 py-px font-mono text-[8px] tracking-wide uppercase',
                        badgeClass(badge.tone),
                      )}
                    >
                      {badge.label}
                    </span>
                  ))}
                </div>
              ) : null}
              {valueLabel || card.behaviour ? (
                <p className="mt-1 truncate font-mono text-[10px] leading-none">
                  {valueLabel ? <span className="text-sic-muted">{valueLabel}</span> : null}
                  {valueLabel && card.behaviour ? (
                    <span className="text-sic-muted"> · </span>
                  ) : null}
                  {card.behaviour ? (
                    <span className={behaviourTone(card.behaviour)}>{card.behaviour}</span>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>
          <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-sic-border !bg-sic-primary" />
        </div>
      </div>

      {showTrades ? (
        <HoverTradePanel
          chain={node.chain}
          address={node.address}
          tradeState={tradeState}
          positions={card.positions}
        />
      ) : null}

      {showTokenDetails ? <TokenHoverPanel node={node} card={card} /> : null}

      {!showTrades && !showTokenDetails && expanded && card.positions.length ? (
        <ul className="pointer-events-none absolute left-0 top-full z-30 mt-2 min-w-[340px] max-w-[440px] border border-sic-border bg-sic-surface px-4 py-3 shadow-xl">
          {card.positions.slice(0, 4).map((row) => (
            <li
              key={`${row.kind}:${row.token}`}
              className={cn(
                'truncate font-mono text-sm uppercase tracking-wide',
                positionTone(row.kind),
              )}
            >
              {positionLine(row)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export const GraphEntityNode = memo(GraphEntityNodeComponent);
