import { apiFetch } from '@/lib/api';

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
export type GraphExpandMode =
  | 'counterparties'
  | 'related'
  | 'holders'
  | 'bought'
  | 'sold'
  | 'breadcrumbs_in'
  | 'breadcrumbs_out';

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

export type GraphBehaviour = 'HOLD' | 'ACCUM' | 'FLIP' | 'SELL';

export type GraphBadge = {
  id: 'sm' | 'smr' | 'rug' | 'danger' | 'hold' | 'whale' | 'tax' | 'cluster';
  label: string;
  tone: 'primary' | 'danger' | 'warning' | 'muted' | 'success';
};

export type GraphTokenPosition = {
  token: string;
  kind: 'hold' | 'bought' | 'sold';
  valueUsd?: number | null;
};

export type GraphClusterStats = {
  count: number;
  ownershipPct: number | null;
};

export type GraphCardStats = {
  identity: string;
  tag: string;
  valueUsd?: number;
  behaviour?: GraphBehaviour;
  smScore?: number;
  smr?: number;
  rugRisk?: GraphRiskLevel;
  cluster?: GraphClusterStats;
  badges: GraphBadge[];
  positions: GraphTokenPosition[];
  age?: string;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  kind: GraphEdgeKind;
  label: string;
  valueUsd?: number | null;
};

export type GraphExpandResult = {
  ok: boolean;
  seed: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  warnings: string[];
  modes: GraphExpandMode[];
  fetchedAt: string;
};

export type GraphPathResult = {
  ok: boolean;
  provider: 'breadcrumbs';
  nodes: GraphNode[];
  edges: GraphEdge[];
  warnings: string[];
  hint?: string;
  fetchedAt: string;
};

export type GraphRiskItem = {
  address: string;
  riskLevel: GraphRiskLevel;
  riskFlags: string[];
  provider: 'goplus' | 'breadcrumbs' | 'none';
  detail?: string;
};

export type GraphSnapshot = {
  version: 1;
  chain: string;
  seed?: GraphNode | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  savedAt: string;
};

const SNAPSHOT_KEY = 'sic.graph.snapshot.v1';

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    message?: string;
  } | null;
  if (!response.ok || json?.data === undefined) {
    throw new Error(json?.message || `${fallback} (${response.status})`);
  }
  return json.data as T;
}

export async function expandGraphNode(input: {
  kind: GraphNodeKind;
  chain: string;
  address: string;
  label?: string;
  modes?: GraphExpandMode[];
  limit?: number;
}): Promise<GraphExpandResult> {
  const response = await apiFetch('/graph/expand', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<GraphExpandResult>(response, 'Graph expand failed');
}

export type GraphWalletMeta = {
  ok: boolean;
  chain: string;
  address: string;
  firstSeen: string | null;
  label: string | null;
  smartMoneyScore: number | null;
  rugRisk: GraphRiskLevel;
  riskFlags: string[];
  clusterSize: number | null;
  error: string | null;
  fetchedAt: string;
};

export async function fetchGraphWalletMeta(input: {
  chain: string;
  address: string;
}): Promise<GraphWalletMeta> {
  const response = await apiFetch('/graph/wallet-meta', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<GraphWalletMeta>(response, 'Wallet meta failed');
}

export async function findGraphPath(input: {
  chain: string;
  from: string;
  to: string;
}): Promise<GraphPathResult> {
  const response = await apiFetch('/graph/path', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<GraphPathResult>(response, 'Graph path failed');
}

export async function scoreGraphRisk(input: {
  chain: string;
  addresses: string[];
}): Promise<{
  ok: boolean;
  chain: string;
  items: GraphRiskItem[];
  warnings: string[];
  fetchedAt: string;
}> {
  const response = await apiFetch('/graph/risk', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData(response, 'Graph risk failed');
}

export function mergeGraph(
  existing: { nodes: GraphNode[]; edges: GraphEdge[] },
  incoming: { nodes: GraphNode[]; edges: GraphEdge[] },
) {
  const nodes = new Map(existing.nodes.map((n) => [n.id, n]));
  for (const node of incoming.nodes) {
    const prev = nodes.get(node.id);
    nodes.set(node.id, prev
      ? {
          ...prev,
          ...node,
          label: node.label || prev.label,
          firstSeen: node.firstSeen || prev.firstSeen,
        }
      : node);
  }
  const edges = new Map(existing.edges.map((e) => [e.id, e]));
  for (const edge of incoming.edges) edges.set(edge.id, edge);
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** BFS path on the in-session undirected graph. */
export function findSessionPath(
  nodes: GraphNode[],
  edges: GraphEdge[],
  fromId: string,
  toId: string,
): GraphEdge[] | null {
  if (fromId === toId) return [];
  const adj = new Map<string, Array<{ edge: GraphEdge; next: string }>>();
  for (const edge of edges) {
    if (!adj.has(edge.source)) adj.set(edge.source, []);
    if (!adj.has(edge.target)) adj.set(edge.target, []);
    adj.get(edge.source)!.push({ edge, next: edge.target });
    adj.get(edge.target)!.push({ edge, next: edge.source });
  }
  const queue = [fromId];
  const prev = new Map<string, { from: string; edge: GraphEdge }>();
  const seen = new Set([fromId]);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const hop of adj.get(cur) ?? []) {
      if (seen.has(hop.next)) continue;
      seen.add(hop.next);
      prev.set(hop.next, { from: cur, edge: hop.edge });
      if (hop.next === toId) {
        const path: GraphEdge[] = [];
        let walk: string | undefined = toId;
        while (walk && walk !== fromId) {
          const step = prev.get(walk);
          if (!step) break;
          path.unshift(step.edge);
          walk = step.from;
        }
        return path;
      }
      queue.push(hop.next);
    }
  }
  void nodes;
  return null;
}

export function loadGraphSnapshot(): GraphSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GraphSnapshot;
    if (parsed?.version !== 1 || !Array.isArray(parsed.nodes)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveGraphSnapshot(snapshot: GraphSnapshot) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

export function downloadGraphSnapshot(snapshot: GraphSnapshot, filename?: string) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `sic-graph-${snapshot.chain}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function formatUsdCompact(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function riskTone(level?: GraphRiskLevel) {
  if (level === 'high') return 'border-sic-danger bg-sic-danger/20 text-sic-danger';
  if (level === 'medium') return 'border-sic-warning bg-sic-warning/15 text-sic-warning';
  if (level === 'low') return 'border-sic-success/50 bg-sic-success/10 text-sic-success';
  return 'border-sic-border bg-sic-surface text-sic-foreground';
}

/** Last 8 characters, no 0x — canvas “lemon-green” tag. */
export function fingerprintTag(address: string) {
  const raw = address.trim().replace(/^0x/i, '');
  if (raw.length <= 8) return raw;
  return raw.slice(-8);
}

function looksLikeTruncatedAddress(label: string, address: string) {
  const compact = label.replace(/[.…]/g, '').toLowerCase();
  const addr = address.replace(/^0x/i, '').toLowerCase();
  if (!compact || compact === addr) return true;
  if (compact.length <= 12 && addr.includes(compact.replace(/^0x/, ''))) return true;
  return /^0x[0-9a-f]{3,6}/i.test(label) || /…/.test(label);
}

export function graphNodeIdentity(node: GraphNode) {
  if (node.kind === 'token') {
    const sym =
      typeof node.meta?.tokenSymbol === 'string' ? node.meta.tokenSymbol.trim() : '';
    const name =
      typeof node.meta?.tokenName === 'string' ? node.meta.tokenName.trim() : '';
    if (sym) return sym;
    if (name) return name;
  }
  const label = node.label?.trim() || '';
  if (label && !looksLikeTruncatedAddress(label, node.address) && !isGenericKindLabel(label)) {
    return label;
  }
  const sub = node.subtitle?.trim();
  if (sub && !isGenericKindLabel(sub)) {
    return sub;
  }
  return node.kind === 'token' ? 'Token' : 'Wallet';
}

function isGenericKindLabel(value: string) {
  const v = value.trim().toLowerCase();
  return v === 'token' || v === 'wallet' || v === 'hop' || v === 'path from' || v === 'path to';
}

function edgesForNode(node: GraphNode, edges: GraphEdge[]) {
  return edges.filter((e) => e.source === node.id || e.target === node.id);
}

export function graphNeighbors(node: GraphNode, nodes: GraphNode[], edges: GraphEdge[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const out: Array<{ node: GraphNode; edge: GraphEdge }> = [];
  for (const edge of edgesForNode(node, edges)) {
    const otherId = edge.source === node.id ? edge.target : edge.source;
    if (otherId === node.id || seen.has(otherId)) continue;
    const other = byId.get(otherId);
    if (!other) continue;
    seen.add(otherId);
    out.push({ node: other, edge });
  }
  return out;
}

/** Only attach $ / HOLD / SM when the graph actually has that evidence. */
export function walletTokenPositions(
  node: GraphNode,
  nodes: GraphNode[],
  edges: GraphEdge[],
): GraphTokenPosition[] {
  if (node.kind !== 'wallet') return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: GraphTokenPosition[] = [];
  const seen = new Set<string>();
  for (const edge of edgesForNode(node, edges)) {
    if (edge.kind !== 'holder' && edge.kind !== 'bought' && edge.kind !== 'sold') continue;
    const otherId = edge.source === node.id ? edge.target : edge.source;
    const other = byId.get(otherId);
    if (!other || other.kind !== 'token') continue;
    const kind = edge.kind === 'holder' ? 'hold' : edge.kind;
    const key = `${kind}:${other.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      token: graphNodeIdentity(other),
      kind,
      valueUsd: edge.valueUsd,
    });
  }
  const order = { hold: 0, bought: 1, sold: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

export function graphNodeBadges(node: GraphNode): GraphBadge[] {
  const badges: GraphBadge[] = [];
  const meta = node.meta ?? {};
  const smScore = typeof meta.smartMoneyScore === 'number' ? Math.round(meta.smartMoneyScore) : null;
  if (smScore != null) {
    badges.push({
      id: 'smr',
      label: `SMR ${smScore}%`,
      tone: smScore >= 60 ? 'primary' : smScore >= 40 ? 'muted' : 'warning',
    });
  } else if (meta.smartMoney === true) {
    badges.push({ id: 'sm', label: 'SM', tone: 'primary' });
  }

  const rug =
    (typeof meta.rugRisk === 'string' ? meta.rugRisk : null) ||
    (node.riskLevel && node.riskLevel !== 'unknown' ? node.riskLevel : null);
  if (rug === 'low' || rug === 'medium' || rug === 'high') {
    badges.push({
      id: 'rug',
      label: `RUG ${rug.toUpperCase()}`,
      tone: rug === 'low' ? 'success' : rug === 'medium' ? 'warning' : 'danger',
    });
  }

  const clusterSize =
    typeof meta.clusterSize === 'number' && Number.isFinite(meta.clusterSize)
      ? Math.round(meta.clusterSize)
      : null;
  if (clusterSize != null && clusterSize > 0) {
    badges.push({
      id: 'cluster',
      label: `CL ${clusterSize}`,
      tone: 'muted',
    });
  }

  if (meta.whale === true) {
    badges.push({ id: 'whale', label: 'WHALE', tone: 'muted' });
  }
  const ownership = typeof meta.ownershipPct === 'number' ? meta.ownershipPct : null;
  if (ownership != null && Number.isFinite(ownership) && ownership > 0) {
    const pct = ownership <= 1 ? ownership * 100 : ownership;
    badges.push({
      id: 'hold',
      label: `HOLD ${pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`,
      tone: 'muted',
    });
  }
  const flags = node.riskFlags ?? [];
  const honeypot = meta.honeypot === true || flags.includes('honeypot');
  if (honeypot || flags.includes('same-creator-honeypot')) {
    if (!badges.some((b) => b.id === 'rug')) {
      badges.push({ id: 'rug', label: 'RUG HIGH', tone: 'danger' });
    }
  }
  if (node.riskLevel === 'high' || flags.some((f) => /sanction|theft|phishing|blacklist|launder/i.test(f))) {
    if (!badges.some((b) => b.id === 'danger' || b.id === 'rug')) {
      badges.push({ id: 'danger', label: 'DANGER', tone: 'danger' });
    }
  }
  const buyTax = typeof meta.buyTax === 'number' ? meta.buyTax : null;
  const sellTax = typeof meta.sellTax === 'number' ? meta.sellTax : null;
  const tax = Math.max(buyTax ?? 0, sellTax ?? 0);
  const taxPct = tax > 0 && tax <= 1 ? tax * 100 : tax;
  if (taxPct >= 5) {
    badges.push({
      id: 'tax',
      label: `TAX ${taxPct.toFixed(0)}%`,
      tone: taxPct >= 10 ? 'warning' : 'muted',
    });
  }
  return badges.slice(0, 4);
}

const CLUSTER_EDGE_KINDS = new Set<GraphEdgeKind>([
  'related',
  'shared_funding',
  'exposure',
  'counterparty',
]);

export function walletClusterStats(
  node: GraphNode,
  edges: GraphEdge[],
  nodes: GraphNode[],
  seed?: GraphNode | null,
): GraphClusterStats | undefined {
  if (node.kind !== 'wallet') return undefined;

  const metaCluster =
    typeof node.meta?.clusterSize === 'number' && Number.isFinite(node.meta.clusterSize)
      ? Math.max(0, Math.round(node.meta.clusterSize))
      : null;

  const relatedIds = new Set<string>();
  for (const edge of edgesForNode(node, edges)) {
    if (!CLUSTER_EDGE_KINDS.has(edge.kind)) continue;
    const otherId = edge.source === node.id ? edge.target : edge.source;
    if (otherId !== node.id) relatedIds.add(otherId);
  }

  const count = Math.max(metaCluster ?? 0, relatedIds.size);
  if (count <= 0) return undefined;

  let ownershipPct: number | null = null;
  if (seed?.kind === 'token') {
    let sum = 0;
    let hits = 0;
    const consider = [node.id, ...relatedIds];
    for (const id of consider) {
      const peer = nodes.find((n) => n.id === id);
      const raw = peer?.meta?.ownershipPct;
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
      sum += raw <= 1 ? raw * 100 : raw;
      hits += 1;
    }
    if (hits > 0) ownershipPct = sum;
  }

  return { count, ownershipPct };
}

export function walletCardStats(
  node: GraphNode,
  edges: GraphEdge[],
  seed?: GraphNode | null,
  nodes: GraphNode[] = [],
): GraphCardStats {
  const smRaw = node.meta?.smartMoneyScore;
  const smScore = typeof smRaw === 'number' && Number.isFinite(smRaw) ? Math.round(smRaw) : undefined;
  const rugMeta = node.meta?.rugRisk;
  const rugRisk: GraphRiskLevel | undefined =
    rugMeta === 'low' || rugMeta === 'medium' || rugMeta === 'high'
      ? rugMeta
      : node.riskLevel && node.riskLevel !== 'unknown'
        ? node.riskLevel
        : undefined;

  const identity = graphNodeIdentity(node);
  const tokenName =
    typeof node.meta?.tokenName === 'string' ? node.meta.tokenName.trim() : '';
  const stats: GraphCardStats = {
    identity,
    tag:
      node.kind === 'token'
        ? tokenName && tokenName.toLowerCase() !== identity.toLowerCase()
          ? tokenName
          : node.chain
        : fingerprintTag(node.address),
    smScore,
    smr: smScore,
    rugRisk,
    cluster: walletClusterStats(node, edges, nodes, seed),
    badges: graphNodeBadges(node),
    positions: walletTokenPositions(node, nodes, edges),
    age: node.kind === 'wallet' ? formatWalletAge(node.firstSeen) ?? undefined : undefined,
  };

  if (!seed || seed.id === node.id || node.kind !== 'wallet' || seed.kind !== 'token') {
    return stats;
  }

  const linked = edgesForNode(node, edges).filter(
    (e) => e.source === seed.id || e.target === seed.id,
  );
  const kinds = new Set(linked.map((e) => e.kind));
  const valued = linked.find((e) => e.valueUsd != null && Number.isFinite(e.valueUsd));
  if (valued?.valueUsd != null) stats.valueUsd = valued.valueUsd;

  const bought = kinds.has('bought');
  const sold = kinds.has('sold');
  const holds = kinds.has('holder');
  if (bought && sold) stats.behaviour = 'FLIP';
  else if (bought && !sold) stats.behaviour = 'ACCUM';
  else if (sold && !bought) stats.behaviour = 'SELL';
  else if (holds) stats.behaviour = 'HOLD';

  return stats;
}

export function sanitizeGraphWarnings(warnings: string[] | undefined | null): string[] {
  if (!warnings?.length) return [];
  const out: string[] = [];
  for (const raw of warnings) {
    if (
      /credits|quota|exhausted|billing|API[_-]?KEY|not configured|breadcrumbs|nansen|goplus|402\b/i.test(
        raw,
      )
    ) {
      continue;
    }
    // Provider gaps (e.g. Breadcrumbs on Robinhood) — never surface as user-facing noise.
    if (/unsupported\s+chain|chain\s+not\s+supported|does\s+not\s+support/i.test(raw)) {
      continue;
    }
    if (!out.includes(raw)) out.push(raw);
  }
  return out;
}

export function formatWalletAge(firstSeen?: string) {
  if (!firstSeen) return null;
  const trimmed = firstSeen.trim();
  let t = Date.parse(trimmed);
  if (!Number.isFinite(t) && /^\d{10,13}$/.test(trimmed)) {
    const n = Number(trimmed);
    t = trimmed.length <= 10 ? n * 1000 : n;
  }
  if (!Number.isFinite(t)) return firstSeen;
  const days = Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
  if (days < 1) return 'First seen today';
  if (days < 30) return `${days}d old`;
  if (days < 365) return `${Math.floor(days / 30)}mo old`;
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years}y old`;
}
