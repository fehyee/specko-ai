import { Injectable, Logger } from '@nestjs/common';

import { publicIntelError } from '../../common/provider-privacy';
import { CapabilityRouterService } from '../capabilities/capability-router.service';
import { BreadcrumbsService } from '../providers/breadcrumbs/breadcrumbs.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { NansenGatewayService } from '../providers/nansen/nansen-gateway.service';

export type GraphNodeKind = 'wallet' | 'token';
export type GraphEdgeKind =
  | 'counterparty'
  | 'related'
  | 'holder'
  | 'bought'
  | 'sold'
  | 'exposure'
  | 'path'
  | 'shared_funding';

export type GraphRiskLevel = 'low' | 'medium' | 'high' | 'unknown';

export type GraphNode = {
  id: string;
  kind: GraphNodeKind;
  chain: string;
  address: string;
  label: string;
  subtitle?: string;
  firstSeen?: string;
  riskLevel?: GraphRiskLevel;
  riskFlags?: string[];
  meta?: Record<string, unknown>;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  kind: GraphEdgeKind;
  label: string;
  valueUsd?: number | null;
};

export type GraphExpandMode =
  | 'counterparties'
  | 'related'
  | 'holders'
  | 'bought'
  | 'sold'
  | 'breadcrumbs_in'
  | 'breadcrumbs_out';

const GOPLUS_CHAIN: Record<string, string> = {
  ethereum: '1',
  eth: '1',
  bsc: '56',
  binance: '56',
  polygon: '137',
  arbitrum: '42161',
  optimism: '10',
  base: '8453',
  avalanche: '43114',
  robinhood: '4663',
  hood: '4663',
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value.replace(/[$,%\s,]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Normalize ISO / unix-sec / unix-ms timestamps to ISO strings. */
function coerceIsoDate(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const t = value.trim();
    if (/^\d{10,13}$/.test(t)) {
      const n = Number(t);
      const ms = t.length <= 10 ? n * 1000 : n;
      const d = new Date(ms);
      return Number.isFinite(d.getTime()) ? d.toISOString() : null;
    }
    const parsed = Date.parse(t);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return null;
}

function pickFirstSeen(row: Record<string, unknown> | null | undefined): string | undefined {
  if (!row) return undefined;
  const candidates = [
    row.first_transaction,
    row.firstTransaction,
    row.first_seen,
    row.firstSeen,
    row.first_tx,
    row.created_at,
    row.block_timestamp,
    row.blockTimestamp,
    row.timestamp,
  ];
  for (const candidate of candidates) {
    const value = coerceIsoDate(candidate);
    if (value) return value;
  }
  const ageDays = num(row.wallet_age_days);
  if (ageDays != null && ageDays >= 0) {
    return new Date(Date.now() - ageDays * 86_400_000).toISOString();
  }
  return undefined;
}

/** Prefer First Funder block time as wallet birth proxy when attribution age is missing. */
function pickFirstFunderSeen(rows: Record<string, unknown>[]): string | null {
  let earliest: string | null = null;
  let earliestMs = Infinity;
  for (const row of rows) {
    const relation = (
      str(row.relation) ||
      str(row.Relationship) ||
      str(row.relationship) ||
      str(row.type) ||
      ''
    ).toLowerCase();
    if (!relation.includes('first funder') && !relation.includes('first_funder')) continue;
    const ts = pickFirstSeen(row);
    if (!ts) continue;
    const ms = Date.parse(ts);
    if (Number.isFinite(ms) && ms < earliestMs) {
      earliestMs = ms;
      earliest = ts;
    }
  }
  return earliest;
}

function extractRows(data: unknown): Record<string, unknown>[] {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }
  const obj = asRecord(data);
  if (!obj) return [];
  for (const key of ['data', 'items', 'results', 'holders', 'trades', 'counterparties']) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested.filter(
        (row): row is Record<string, unknown> => !!row && typeof row === 'object',
      );
    }
  }
  return [];
}

function shortAddr(address: string) {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function preferTokenLabel(
  current: string,
  address: string,
  symbol?: string | null,
  name?: string | null,
) {
  const nice = (symbol || name || '').trim();
  if (!nice) return current;
  const cur = current.trim();
  if (
    !cur ||
    cur === shortAddr(address) ||
    cur === address ||
    /^0x[a-fA-F0-9]{3,}…[a-fA-F0-9]{3,}$/i.test(cur) ||
    cur.toLowerCase() === 'token' ||
    cur.toLowerCase() === 'wallet'
  ) {
    return nice;
  }
  return cur;
}

function looksSmartMoney(label?: string | null) {
  return /smart\s*money|\bsmart money\b|\bsm wallet\b/i.test(label ?? '');
}

function looksWhale(label?: string | null) {
  return /\bwhale\b/i.test(label ?? '');
}

function mergeMeta(
  existing: Record<string, unknown> | undefined,
  next?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!existing && !next) return undefined;
  return { ...existing, ...next };
}

function nodeId(chain: string, address: string) {
  return `${chain.toLowerCase()}:${address}`;
}

/** User-facing graph notice — never leak vendor names or billing/credits. */
function graphUserWarning(raw: string | undefined | null): string | null {
  if (!raw?.trim()) return null;
  const text = raw.trim();
  if (
    /credits|quota|exhausted|billing|API[_-]?KEY|not configured|402\b/i.test(text)
  ) {
    return null;
  }
  const scrubbed = publicIntelError(text, '');
  if (!scrubbed) return null;
  if (
    /nansen|breadcrumbs|goplus|dextools|bitquery|helius|openai/i.test(scrubbed)
  ) {
    return null;
  }
  return scrubbed;
}

function noteWarning(warnings: string[], raw: string | undefined | null) {
  const next = graphUserWarning(raw);
  if (next && !warnings.includes(next)) warnings.push(next);
}

function isoDaysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class GraphService {
  private readonly logger = new Logger(GraphService.name);

  constructor(
    private readonly nansen: NansenGatewayService,
    private readonly breadcrumbs: BreadcrumbsService,
    private readonly goPlus: GoPlusService,
    private readonly capabilities: CapabilityRouterService,
  ) {}

  async expand(input: {
    kind: GraphNodeKind;
    chain: string;
    address: string;
    label?: string;
    modes?: GraphExpandMode[];
    limit?: number;
  }) {
    const chain = input.chain.trim().toLowerCase();
    const address = input.address.trim();
    const limit = Math.min(Math.max(input.limit ?? 16, 1), 25);
    let seedKind = input.kind;
    let seedLabel = input.label?.trim() || shortAddr(address);

    const goPlusChain = GOPLUS_CHAIN[chain];
    let tokenSec: Awaited<ReturnType<GoPlusService['getTokenSecurity']>>['normalized'] | null =
      null;
    if (goPlusChain) {
      try {
        const sec = await this.goPlus.getTokenSecurity(goPlusChain, address);
        tokenSec = sec.normalized;
        if (
          seedKind === 'wallet' &&
          (tokenSec.tokenSymbol || tokenSec.tokenName || (tokenSec.topHolders?.length ?? 0) > 1)
        ) {
          seedKind = 'token';
        }
        if (seedKind === 'token') {
          seedLabel = preferTokenLabel(
            seedLabel,
            address,
            tokenSec.tokenSymbol,
            tokenSec.tokenName,
          );
        }
      } catch {
        /* stay wallet */
      }
    }

    const defaultModes: GraphExpandMode[] =
      seedKind === 'wallet'
        ? ['counterparties', 'related', 'breadcrumbs_out', 'breadcrumbs_in']
        : ['holders', 'bought', 'sold', 'breadcrumbs_out', 'breadcrumbs_in'];
    const modes = input.modes?.length ? input.modes : defaultModes;

    const seed: GraphNode = {
      id: nodeId(chain, address),
      kind: seedKind,
      chain,
      address,
      label: seedLabel,
      subtitle:
        seedKind === 'token'
          ? tokenSec?.tokenSymbol || tokenSec?.tokenName || chain
          : seedKind,
    };

    if (tokenSec && seedKind === 'token') {
      const flags: string[] = [];
      if (tokenSec.isHoneypot === '1') flags.push('honeypot');
      if (tokenSec.isBlacklisted === '1') flags.push('blacklisted');
      if (Number(tokenSec.honeypotWithSameCreator) > 0) flags.push('same-creator-honeypot');
      if (tokenSec.hiddenOwner === '1') flags.push('hidden-owner');
      if (tokenSec.canTakeBackOwnership === '1') flags.push('take-back-ownership');
      seed.riskFlags = flags;
      if (flags.includes('honeypot') || flags.includes('blacklisted')) seed.riskLevel = 'high';
      else if (flags.length) seed.riskLevel = 'medium';
      seed.meta = {
        honeypot: tokenSec.isHoneypot === '1',
        buyTax: num(tokenSec.buyTax),
        sellTax: num(tokenSec.sellTax),
        tokenSymbol: tokenSec.tokenSymbol || null,
        tokenName: tokenSec.tokenName || null,
      };
      if (tokenSec.tokenSymbol || tokenSec.tokenName) {
        seed.label = preferTokenLabel(
          seed.label,
          address,
          tokenSec.tokenSymbol,
          tokenSec.tokenName,
        );
        seed.subtitle = tokenSec.tokenSymbol || tokenSec.tokenName || chain;
      }
    }

    const nodes = new Map<string, GraphNode>([[seed.id, seed]]);
    const edges: GraphEdge[] = [];
    const warnings: string[] = [];

    const addWallet = (
      addr: string,
      label?: string | null,
      subtitle?: string,
      meta?: Record<string, unknown>,
    ) => {
      const id = nodeId(chain, addr);
      const existing = nodes.get(id);
      const named = label?.trim();
      const sm =
        Boolean(existing?.meta?.smartMoney) ||
        Boolean(meta?.smartMoney) ||
        looksSmartMoney(named) ||
        looksSmartMoney(subtitle);
      const whale =
        Boolean(existing?.meta?.whale) || Boolean(meta?.whale) || looksWhale(named);
      const firstSeen =
        existing?.firstSeen ||
        (typeof meta?.firstSeen === 'string' ? meta.firstSeen : undefined);
      const restMeta = { ...(meta ?? {}) };
      delete restMeta.firstSeen;
      const nextMeta = mergeMeta(existing?.meta, {
        ...restMeta,
        ...(sm ? { smartMoney: true } : {}),
        ...(whale ? { whale: true } : {}),
      });
      if (!existing) {
        nodes.set(id, {
          id,
          kind: 'wallet',
          chain,
          address: addr,
          label: named || shortAddr(addr),
          subtitle: subtitle || 'wallet',
          firstSeen,
          meta: nextMeta,
        });
      } else {
        const keepLabel =
          named && existing.label === shortAddr(addr) ? named : existing.label;
        nodes.set(id, {
          ...existing,
          label: keepLabel,
          subtitle: existing.subtitle === 'wallet' ? subtitle || existing.subtitle : existing.subtitle,
          firstSeen: existing.firstSeen || firstSeen,
          meta: nextMeta,
        });
      }
      return id;
    };

    const addToken = (addr: string, label?: string | null) => {
      const id = nodeId(chain, addr);
      if (!nodes.has(id)) {
        nodes.set(id, {
          id,
          kind: 'token',
          chain,
          address: addr,
          label: label?.trim() || shortAddr(addr),
          subtitle: 'token',
        });
      }
      return id;
    };

    const addEdge = (
      source: string,
      target: string,
      kind: GraphEdgeKind,
      label: string,
      valueUsd?: number | null,
    ) => {
      const id = `${kind}:${source}->${target}:${label}`;
      if (edges.some((e) => e.id === id)) return;
      edges.push({ id, source, target, kind, label, valueUsd: valueUsd ?? null });
    };

    const ingestHolders = async () => {
      const cap = await this.capabilities.tokenHolders({ chain, address, limit });
      const payload = cap.data as { holders?: Array<Record<string, unknown>> } | null;
      const rows = payload?.holders ?? [];
      let added = 0;
      for (const row of rows.slice(0, limit)) {
        const holder = str(row.address);
        if (!holder || holder.toLowerCase() === address.toLowerCase()) continue;
        const holderLabel = str(row.label);
        const ownership = num(row.ownershipPct);
        const target = addWallet(holder, holderLabel, 'holder', {
          ownershipPct: ownership,
          smartMoney: looksSmartMoney(holderLabel),
          whale: looksWhale(holderLabel),
          firstSeen: pickFirstSeen(row),
        });
        addEdge(target, seed.id, 'holder', 'holds', num(row.balanceUsd ?? row.value_usd));
        added += 1;
      }
      if (added === 0 && goPlusChain) {
        try {
          const sec = await this.goPlus.getTokenSecurity(goPlusChain, address);
          if (sec.normalized.tokenSymbol || sec.normalized.tokenName) {
            seed.label = preferTokenLabel(
              seed.label,
              address,
              sec.normalized.tokenSymbol,
              sec.normalized.tokenName,
            );
            seed.kind = 'token';
            seed.subtitle =
              sec.normalized.tokenSymbol || sec.normalized.tokenName || chain;
            seed.meta = {
              ...(seed.meta ?? {}),
              tokenSymbol: sec.normalized.tokenSymbol || null,
              tokenName: sec.normalized.tokenName || null,
            };
            nodes.set(seed.id, seed);
          }
          for (const h of (sec.normalized.topHolders ?? []).slice(0, limit)) {
            if (!h.address || h.address.toLowerCase() === address.toLowerCase()) continue;
            const target = addWallet(h.address, h.tag, 'holder');
            const pct = num(h.percent);
            addEdge(target, seed.id, 'holder', 'holds', pct);
            added += 1;
          }
        } catch {
          /* ignore */
        }
      }
      if (added === 0) {
        this.logger.warn(`Graph holders empty: ${cap.error || 'no rows'}`);
      }

      try {
        const sm = await this.nansen.call(
          'nansen_token_holders',
          { limit, labelType: 'smart_money' },
          { activeToken: { address, chain } },
          { clip: false },
        );
        if (sm.ok) {
          for (const row of extractRows(sm.data).slice(0, limit)) {
            const holder = str(row.address) || str(row.Address);
            if (!holder || holder.toLowerCase() === address.toLowerCase()) continue;
            const holderLabel = str(row.address_label) || str(row.label);
            addWallet(holder, holderLabel, 'holder', {
              smartMoney: true,
              firstSeen: pickFirstSeen(row),
            });
            addEdge(
              nodeId(chain, holder),
              seed.id,
              'holder',
              'holds',
              num(row.value_usd ?? row.balance_usd),
            );
          }
        }
      } catch {
        /* SM labels are optional */
      }

      return added;
    };

    const walletCtx = { activeWallet: { address, chain } };
    const tokenCtx = { activeToken: { address, chain } };
    const date30 = { dateFrom: isoDaysAgo(30), dateTo: todayIso() };
    const date1 = { dateFrom: isoDaysAgo(1), dateTo: todayIso() };

    await Promise.all(
      modes.map(async (mode) => {
        try {
          if (mode === 'counterparties' && seedKind === 'wallet') {
            const result = await this.nansen.call(
              'nansen_address_counterparties',
              { ...date30, limit },
              walletCtx,
              { clip: false },
            );
            if (!result.ok) {
              this.logger.warn(`Graph counterparties: ${result.error || result.status}`);
              noteWarning(warnings, String(result.error || result.status));
              return;
            }
            for (const row of extractRows(result.data).slice(0, limit)) {
              const cp =
                str(row.counterparty_address) ||
                str(row.address) ||
                str(row.counterparty) ||
                str(row.to_address);
              if (!cp) continue;
              const label =
                str(row.counterparty_address_label) ||
                str(row.address_label) ||
                str(row.label);
              const value = num(
                row.volume_usd ?? row.value_usd ?? row.interaction_volume_usd ?? row.amount_usd,
              );
              const target = addWallet(cp, label, 'counterparty');
              addEdge(seed.id, target, 'counterparty', 'counterparty', value);
            }
            return;
          }

          if (mode === 'related' && seedKind === 'wallet') {
            const result = await this.nansen.call(
              'nansen_address_related_wallets',
              {},
              walletCtx,
              { clip: false },
            );
            if (!result.ok) {
              this.logger.warn(`Graph related: ${result.error || result.status}`);
              noteWarning(warnings, String(result.error || result.status));
              return;
            }
            for (const row of extractRows(result.data).slice(0, limit)) {
              const rel =
                str(row.address) ||
                str(row.related_address) ||
                str(row.wallet_address) ||
                str(row.related_wallet);
              if (!rel) continue;
              const label = str(row.address_label) || str(row.label) || str(row.relation);
              const relation = str(row.relation) || str(row.relationship) || 'related';
              const target = addWallet(rel, label, relation);
              const kind: GraphEdgeKind =
                /fund|shared/i.test(relation) ? 'shared_funding' : 'related';
              addEdge(seed.id, target, kind, relation);
            }
            return;
          }

          if (mode === 'holders' && seedKind === 'token') {
            await ingestHolders();
            return;
          }

          if ((mode === 'bought' || mode === 'sold') && seedKind === 'token') {
            const side = mode === 'bought' ? 'BUY' : 'SELL';
            const result = await this.nansen.call(
              'nansen_token_who_bought_sold',
              {
                buyOrSell: side,
                limit,
                dateFrom: date1.dateFrom,
                dateTo: date1.dateTo,
              },
              tokenCtx,
              { clip: false },
            );
            if (!result.ok) {
              this.logger.warn(`Graph ${mode}: ${result.error || result.status}`);
              noteWarning(warnings, String(result.error || result.status));
              return;
            }
            for (const row of extractRows(result.data).slice(0, limit)) {
              const trader =
                str(row.address) ||
                str(row.trader_address) ||
                str(row.wallet_address) ||
                str(row.buyer_address) ||
                str(row.seller_address);
              if (!trader) continue;
              const label = str(row.address_label) || str(row.label);
              const value = num(
                row.bought_volume_usd ??
                  row.sold_volume_usd ??
                  row.volume_usd ??
                  row.value_usd,
              );
              const target = addWallet(trader, label, mode, {
                smartMoney: looksSmartMoney(label),
                whale: looksWhale(label),
                firstSeen: pickFirstSeen(row),
              });
              if (mode === 'bought') {
                addEdge(target, seed.id, 'bought', 'bought', value);
              } else {
                addEdge(seed.id, target, 'sold', 'sold', value);
              }
            }
            return;
          }

          if (mode === 'breadcrumbs_in' || mode === 'breadcrumbs_out') {
            const direction = mode === 'breadcrumbs_in' ? 'Incoming' : 'Outgoing';
            const result = await this.breadcrumbs.smartExpandRelationship(
              address,
              chain,
              direction,
            );
            if (!result.ok) {
              this.logger.warn(`Graph flow ${direction}: ${result.error}`);
              noteWarning(warnings, result.error);
              return;
            }
            const expanded = this.breadcrumbs.extractExpandEdges(
              result.data,
              address,
              chain,
              direction,
            );
            for (const item of expanded.slice(0, limit)) {
              const target = addWallet(item.address, item.label, `exposure ${direction}`);
              if (direction === 'Outgoing') {
                addEdge(seed.id, target, 'exposure', `out · ${direction}`, item.valueUsd);
              } else {
                addEdge(target, seed.id, 'exposure', `in · ${direction}`, item.valueUsd);
              }
            }
          }
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'expand failed';
          this.logger.warn(`Graph expand ${mode} failed: ${msg}`);
          noteWarning(warnings, msg);
        }
      }),
    );

    if (nodes.size <= 1) {
      if (seed.kind !== 'token') {
        seed.kind = 'token';
        seed.subtitle =
          (typeof seed.meta?.tokenSymbol === 'string' && seed.meta.tokenSymbol) ||
          (typeof seed.meta?.tokenName === 'string' && seed.meta.tokenName) ||
          chain;
        nodes.set(seed.id, seed);
      }
      await ingestHolders();
    }

    // Enrich seed via attribution when wallet
    if (seedKind === 'wallet') {
      try {
        const attr = await this.breadcrumbs.getAttribution(address, chain);
        const n = attr.normalized;
        if (n) {
          if (n.entityLabel && seed.label === shortAddr(address)) {
            seed.label = n.entityLabel;
          }
          if (n.entityTags.length) {
            seed.subtitle = n.entityTags.slice(0, 3).join(' · ') || seed.subtitle;
          }
          if (n.firstTransaction) seed.firstSeen = coerceIsoDate(n.firstTransaction) || n.firstTransaction;
          nodes.set(seed.id, seed);
        }
      } catch {
        /* ignore */
      }
    }

    if (this.breadcrumbs.isConfigured()) {
      const wallets = [...nodes.values()]
        .filter((n) => n.kind === 'wallet' && !n.firstSeen)
        .slice(0, 12);
      await Promise.all(
        wallets.map(async (wallet) => {
          try {
            const attr = await this.breadcrumbs.getAttribution(wallet.address, chain);
            const first = attr.normalized?.firstTransaction;
            if (!first) return;
            wallet.firstSeen = coerceIsoDate(first) || first;
            if (
              attr.normalized?.entityLabel &&
              wallet.label === shortAddr(wallet.address)
            ) {
              wallet.label = attr.normalized.entityLabel;
            }
            nodes.set(wallet.id, wallet);
          } catch {
            /* age is optional */
          }
        }),
      );
    }

    return {
      ok: true as const,
      seed,
      nodes: [...nodes.values()],
      edges,
      warnings,
      modes,
      fetchedAt: new Date().toISOString(),
    };
  }

  async findPath(input: {
    chain: string;
    from: string;
    to: string;
  }) {
    const chain = input.chain.trim().toLowerCase();
    const from = input.from.trim();
    const to = input.to.trim();
    const warnings: string[] = [];

    const bc = await this.breadcrumbs.findRelationships([from, to], chain);
    const nodes: GraphNode[] = [
      {
        id: nodeId(chain, from),
        kind: 'wallet',
        chain,
        address: from,
        label: shortAddr(from),
        subtitle: 'path from',
      },
      {
        id: nodeId(chain, to),
        kind: 'wallet',
        chain,
        address: to,
        label: shortAddr(to),
        subtitle: 'path to',
      },
    ];
    const edges: GraphEdge[] = [];

    if (!bc.ok) {
      this.logger.warn(`Graph path: ${bc.error}`);
      noteWarning(warnings, bc.error);
      return {
        ok: false as const,
        provider: 'breadcrumbs' as const,
        nodes,
        edges,
        raw: bc.data,
        warnings,
        hint: 'Path search unavailable. Use Session path on the canvas.',
        fetchedAt: new Date().toISOString(),
      };
    }

    const pathEdges = this.breadcrumbs.extractPathEdges(bc.data, chain);
    if (!pathEdges.length) {
      // Fallback: treat as direct relationship if payload is opaque but ok
      edges.push({
        id: `path:${nodeId(chain, from)}->${nodeId(chain, to)}`,
        source: nodeId(chain, from),
        target: nodeId(chain, to),
        kind: 'path',
        label: 'relationship',
        valueUsd: null,
      });
      warnings.push('Path payload had no hop list — showing direct relationship link.');
    } else {
      for (const edge of pathEdges) {
        const source = nodeId(chain, edge.from);
        const target = nodeId(chain, edge.to);
        if (!nodes.some((n) => n.id === source)) {
          nodes.push({
            id: source,
            kind: 'wallet',
            chain,
            address: edge.from,
            label: shortAddr(edge.from),
            subtitle: 'hop',
          });
        }
        if (!nodes.some((n) => n.id === target)) {
          nodes.push({
            id: target,
            kind: 'wallet',
            chain,
            address: edge.to,
            label: shortAddr(edge.to),
            subtitle: 'hop',
          });
        }
        edges.push({
          id: `path:${source}->${target}:${edge.label || 'hop'}`,
          source,
          target,
          kind: 'path',
          label: edge.label || 'path',
          valueUsd: edge.valueUsd ?? null,
        });
      }
    }

    return {
      ok: true as const,
      provider: 'breadcrumbs' as const,
      nodes,
      edges,
      raw: bc.data,
      warnings,
      fetchedAt: new Date().toISOString(),
    };
  }

  async scoreRisk(input: { chain: string; addresses: string[] }) {
    const chain = input.chain.trim().toLowerCase();
    const addresses = [...new Set(input.addresses.map((a) => a.trim()).filter(Boolean))].slice(
      0,
      40,
    );
    const goPlusChain = GOPLUS_CHAIN[chain];
    const results: Array<{
      address: string;
      riskLevel: GraphRiskLevel;
      riskFlags: string[];
      provider: 'goplus' | 'breadcrumbs' | 'none';
      detail?: string;
    }> = [];
    const warnings: string[] = [];

    await Promise.all(
      addresses.map(async (address) => {
        const flags: string[] = [];
        let riskLevel: GraphRiskLevel = 'unknown';
        let provider: 'goplus' | 'breadcrumbs' | 'none' = 'none';
        let detail: string | undefined;

        if (goPlusChain) {
          try {
            const sec = await this.goPlus.getAddressSecurity(address, goPlusChain);
            const n = sec.normalized;
            const checks: Array<[string | undefined, string]> = [
              [n.sanctioned, 'sanctioned'],
              [n.mixer, 'mixer'],
              [n.phishingActivities, 'phishing'],
              [n.stealingAttack, 'theft'],
              [n.blackmailActivities, 'blackmail'],
              [n.cybercrime, 'cybercrime'],
              [n.moneyLaundering, 'laundering'],
              [n.financialCrime, 'financial crime'],
              [n.darkwebTransactions, 'darkweb'],
              [n.honeypotRelatedAddress, 'honeypot-linked'],
              [n.blacklistDoubt, 'blacklist doubt'],
              [n.maliciousMiningActivities, 'malicious mining'],
              [n.gasAbuse, 'gas abuse'],
              [n.fakeKyc, 'fake KYC'],
            ];
            for (const [flag, label] of checks) {
              if (flag === '1' || flag === 'true') flags.push(label);
            }
            if (flags.length >= 3) riskLevel = 'high';
            else if (flags.length >= 1) riskLevel = 'medium';
            else riskLevel = 'low';
            provider = 'goplus';
          } catch (error) {
            this.logger.warn(
              `Graph risk ${shortAddr(address)}: ${error instanceof Error ? error.message : 'failed'}`,
            );
            noteWarning(warnings, error instanceof Error ? error.message : 'Risk scoring failed');
          }
        }

        // Optional Breadcrumbs risk overlay (may 403/402 on current plan)
        try {
          const bc = await this.breadcrumbs.getRiskAddress(address, chain);
          if (bc.ok && bc.data) {
            const obj = asRecord(bc.data);
            const score = num(obj?.risk_score ?? obj?.score ?? obj?.risk);
            if (score != null) {
              if (score >= 70 && riskLevel !== 'high') riskLevel = 'high';
              else if (score >= 40 && riskLevel === 'low') riskLevel = 'medium';
              detail = `Risk score ${score}`;
              if (provider === 'none') provider = 'breadcrumbs';
            }
          } else if (bc.error && !bc.error.includes('credits') && bc.status !== 403) {
            this.logger.warn(`Graph risk overlay ${shortAddr(address)}: ${bc.error}`);
            noteWarning(warnings, bc.error);
          }
        } catch {
          /* ignore */
        }

        results.push({ address, riskLevel, riskFlags: flags, provider, detail });
      }),
    );

    return {
      ok: true as const,
      chain,
      items: results,
      warnings,
      fetchedAt: new Date().toISOString(),
    };
  }

  /** Lightweight wallet enrichment for graph cards/sidebar (age, SMR, rug, cluster size). */
  async walletMeta(input: { chain: string; address: string }) {
    const chain = input.chain.trim().toLowerCase();
    const address = input.address.trim();
    const empty = {
      ok: false as const,
      chain,
      address,
      firstSeen: null as string | null,
      label: null as string | null,
      smartMoneyScore: null as number | null,
      rugRisk: 'unknown' as GraphRiskLevel,
      riskFlags: [] as string[],
      clusterSize: null as number | null,
      error: 'address is required' as string | null,
      fetchedAt: new Date().toISOString(),
    };
    if (!address) return empty;

    let firstSeen: string | null = null;
    let relatedFirstSeen: string | null = null;
    let label: string | null = null;
    let smartMoneyScore: number | null = null;
    let clusterSize: number | null = null;
    const riskBox: { level: GraphRiskLevel; flags: string[] } = {
      level: 'unknown',
      flags: [],
    };
    const errors: string[] = [];

    const goPlusChain = GOPLUS_CHAIN[chain];
    const walletCtx = { activeWallet: { address, chain } };
    const dateArgs = { dateFrom: isoDaysAgo(90), dateTo: todayIso() };

    await Promise.all([
      (async () => {
        if (!this.breadcrumbs.isConfigured()) return;
        try {
          const attr = await this.breadcrumbs.getAttribution(address, chain);
          const n = attr.normalized;
          firstSeen = coerceIsoDate(n?.firstTransaction) ?? null;
          label = n?.entityLabel?.trim() || null;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'attribution failed');
        }
      })(),
      (async () => {
        try {
          const pnl = await this.nansen.call(
            'nansen_wallet_pnl_summary',
            dateArgs,
            walletCtx,
            { clip: false },
          );
          if (!pnl.ok) return;
          const rows = extractRows(pnl.data);
          const root = asRecord(pnl.data) ?? rows[0] ?? null;
          const win = num(
            root?.win_rate ??
              root?.winrate ??
              root?.winRate ??
              root?.realized_win_rate ??
              root?.pnl_win_rate,
          );
          if (win == null) return;
          // Nansen may return 0–1 or 0–100
          smartMoneyScore = Math.round(Math.abs(win) <= 1 ? win * 100 : win);
          smartMoneyScore = Math.max(0, Math.min(100, smartMoneyScore));
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'pnl failed');
        }
      })(),
      (async () => {
        if (!goPlusChain) return;
        try {
          const sec = await this.goPlus.getAddressSecurity(address, goPlusChain);
          const n = sec.normalized;
          const checks: Array<[string | undefined, string]> = [
            [n.sanctioned, 'sanctioned'],
            [n.mixer, 'mixer'],
            [n.phishingActivities, 'phishing'],
            [n.stealingAttack, 'theft'],
            [n.blackmailActivities, 'blackmail'],
            [n.cybercrime, 'cybercrime'],
            [n.moneyLaundering, 'laundering'],
            [n.financialCrime, 'financial crime'],
            [n.darkwebTransactions, 'darkweb'],
            [n.honeypotRelatedAddress, 'honeypot-linked'],
            [n.blacklistDoubt, 'blacklist doubt'],
            [n.maliciousMiningActivities, 'malicious mining'],
            [n.gasAbuse, 'gas abuse'],
            [n.fakeKyc, 'fake KYC'],
          ];
          for (const [flag, name] of checks) {
            if (flag === '1' || flag === 'true') riskBox.flags.push(name);
          }
          if (riskBox.flags.length >= 3) riskBox.level = 'high';
          else if (riskBox.flags.length >= 1) riskBox.level = 'medium';
          else riskBox.level = 'low';
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'risk failed');
        }
      })(),
      (async () => {
        try {
          const related = await this.nansen.call(
            'nansen_address_related_wallets',
            {},
            walletCtx,
            { clip: false },
          );
          if (!related.ok) return;
          const rows = extractRows(related.data);
          clusterSize = rows.length;
          relatedFirstSeen = pickFirstFunderSeen(rows);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'related failed');
        }
      })(),
    ]);

    // Breadcrumbs numeric risk can bump rug when GoPlus was clean/unknown
    if (this.breadcrumbs.isConfigured() && riskBox.level !== 'high') {
      try {
        const bc = await this.breadcrumbs.getRiskAddress(address, chain);
        if (bc.ok && bc.data) {
          const obj = asRecord(bc.data);
          const score = num(obj?.risk_score ?? obj?.score ?? obj?.risk);
          if (score != null) {
            if (score >= 70) riskBox.level = 'high';
            else if (score >= 40 && riskBox.level === 'low') riskBox.level = 'medium';
            else if (score < 40 && riskBox.level === 'unknown') riskBox.level = 'low';
          }
        }
      } catch {
        /* optional */
      }
    }

    return {
      ok: true as const,
      chain,
      address,
      firstSeen: firstSeen || relatedFirstSeen,
      label,
      smartMoneyScore,
      rugRisk: riskBox.level,
      riskFlags: riskBox.flags,
      clusterSize,
      error: errors.length ? errors[0] : null,
      fetchedAt: new Date().toISOString(),
    };
  }
}
