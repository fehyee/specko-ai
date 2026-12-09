import type {
  PreviewMetric,
  PreviewMetricTone,
  TargetPreview,
} from './classify.types';

export type DexMarket = {
  chainId: string;
  priceUsd?: number;
  change24h?: number;
  marketCap?: number;
  fdv?: number;
  liquidityUsd?: number;
  volume24h?: number;
  imageUrl?: string;
  tokenName?: string;
  tokenSymbol?: string;
  holders?: number;
  dextScore?: number;
  source?: 'dextools' | 'dexscreener';
};

export type GoPlusSnapshot = {
  tokenName?: string;
  tokenSymbol?: string;
  holderCount?: string;
  isHoneypot?: string;
  buyTax?: string;
  sellTax?: string;
  isOpenSource?: string;
  isBlacklisted?: string;
  isMintable?: string;
  isProxy?: string;
  transferPausable?: string;
  trustList?: string;
  listedOnCex?: string[];
};

export type GoPlusAddressSnapshot = {
  phishingActivities?: string;
  stealingAttack?: string;
  blackmailActivities?: string;
  cybercrime?: string;
  moneyLaundering?: string;
  financialCrime?: string;
  darkwebTransactions?: string;
  honeypotRelatedAddress?: string;
  blacklistDoubt?: string;
  sanctioned?: string;
  mixer?: string;
  maliciousMiningActivities?: string;
  gasAbuse?: string;
  fakeKyc?: string;
  numberOfMaliciousContractsCreated?: string;
};

export type WalletAttributionSnapshot = {
  entityLabel?: string;
  entityTags?: string[];
  ensOrDomain?: string;
  firstTransaction?: string;
  lastTransaction?: string;
  totalTxCount?: number;
};

export type DexToolsAuditSnapshot = {
  isOpenSource?: string;
  isHoneypot?: string;
  isMintable?: string;
  isProxy?: string;
  isBlacklisted?: string;
  isPotentiallyScam?: string;
  buyTaxMax?: number;
  sellTaxMax?: number;
};

export function formatUsd(value?: number) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.0001) return `$${value.toFixed(6)}`;
  return `$${value.toExponential(2)}`;
}

export function formatPrice(value?: number) {
  if (value == null || !Number.isFinite(value)) return undefined;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  if (value >= 0.000001) return `$${value.toFixed(8)}`;
  return `$${value.toExponential(2)}`;
}

export function formatCount(value?: string | number) {
  if (value == null || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function shortAddress(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function securityFromGoPlus(snap?: GoPlusSnapshot): TargetPreview['security'] {
  if (!snap) {
    return { label: 'Unchecked', tone: 'neutral', detail: 'Security scan pending investigation' };
  }
  if (snap.isHoneypot === '1') {
    return { label: 'Honeypot risk', tone: 'bad', detail: 'Honeypot indicators detected' };
  }

  const buy = Number(snap.buyTax ?? 0);
  const sell = Number(snap.sellTax ?? 0);
  if (buy > 10 || sell > 10) {
    return {
      label: 'High tax',
      tone: 'warn',
      detail: `Buy ${snap.buyTax ?? '?'}% · Sell ${snap.sellTax ?? '?'}%`,
    };
  }

  const notes: string[] = [];
  if (snap.isBlacklisted === '1') notes.push('can blacklist');
  if (snap.isMintable === '1') notes.push('mintable');
  if (snap.transferPausable === '1') notes.push('pausable');
  if (snap.isProxy === '1') notes.push('proxy');
  if (snap.trustList === '1') notes.push('trusted listing');
  if (snap.listedOnCex?.length) notes.push(`listed on ${snap.listedOnCex.slice(0, 2).join(', ')}`);

  if (notes.some((n) => n === 'can blacklist' || n === 'mintable' || n === 'pausable')) {
    return {
      label: 'Privileged controls',
      tone: 'warn',
      detail: notes.join(' · '),
    };
  }

  return {
    label: 'No major flags',
    tone: 'ok',
    detail: notes.length ? notes.join(' · ') : 'No honeypot flag',
  };
}

const ADDRESS_RISK_FLAGS: Array<{
  key: keyof GoPlusAddressSnapshot;
  label: string;
  severity: 'bad' | 'warn';
}> = [
  { key: 'sanctioned', label: 'sanctioned', severity: 'bad' },
  { key: 'phishingActivities', label: 'phishing', severity: 'bad' },
  { key: 'stealingAttack', label: 'theft linked', severity: 'bad' },
  { key: 'blackmailActivities', label: 'blackmail', severity: 'bad' },
  { key: 'cybercrime', label: 'cybercrime', severity: 'bad' },
  { key: 'moneyLaundering', label: 'laundering', severity: 'bad' },
  { key: 'financialCrime', label: 'financial crime', severity: 'bad' },
  { key: 'darkwebTransactions', label: 'darkweb', severity: 'bad' },
  { key: 'mixer', label: 'mixer', severity: 'warn' },
  { key: 'honeypotRelatedAddress', label: 'honeypot-linked', severity: 'warn' },
  { key: 'blacklistDoubt', label: 'blacklist doubt', severity: 'warn' },
  { key: 'maliciousMiningActivities', label: 'malicious mining', severity: 'warn' },
  { key: 'gasAbuse', label: 'gas abuse', severity: 'warn' },
  { key: 'fakeKyc', label: 'fake KYC', severity: 'warn' },
];

export function securityFromAddressGoPlus(
  snap?: GoPlusAddressSnapshot,
): TargetPreview['security'] {
  if (!snap) {
    return {
      label: 'Not scored',
      tone: 'neutral',
      detail: 'Address risk pending',
    };
  }

  const hits = ADDRESS_RISK_FLAGS.filter((flag) => snap[flag.key] === '1');
  if (hits.length) {
    const bad = hits.some((h) => h.severity === 'bad');
    return {
      label: bad ? 'Elevated risk' : 'Caution flags',
      tone: bad ? 'bad' : 'warn',
      detail: hits.map((h) => h.label).slice(0, 4).join(' · '),
    };
  }

  const maliciousContracts = Number(snap.numberOfMaliciousContractsCreated ?? 0);
  if (maliciousContracts > 0) {
    return {
      label: 'Malicious contracts',
      tone: 'warn',
      detail: `Created ${maliciousContracts} flagged contract(s)`,
    };
  }

  return {
    label: 'No major flags',
    tone: 'ok',
    detail: 'No known address risk flags',
  };
}

function formatRelativeDay(iso?: string) {
  if (!iso) return undefined;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return undefined;
  const days = Math.max(0, Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000)));
  if (days === 0) return 'Today';
  if (days === 1) return '1d ago';
  if (days < 45) return `${days}d ago`;
  if (days < 800) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}

function formatNativeBalance(balance?: number, symbol?: string) {
  if (balance == null || !Number.isFinite(balance)) return '—';
  const body =
    balance >= 1000
      ? balance.toLocaleString(undefined, { maximumFractionDigits: 2 })
      : balance >= 1
        ? balance.toFixed(4)
        : balance >= 0.0001
          ? balance.toFixed(6)
          : balance.toExponential(2);
  return symbol ? `${body} ${symbol}` : body;
}

export function securityFromDexTools(audit?: DexToolsAuditSnapshot): TargetPreview['security'] | undefined {
  if (!audit) return undefined;
  if (audit.isHoneypot === 'yes' || audit.isPotentiallyScam === 'yes') {
    return {
      label: audit.isHoneypot === 'yes' ? 'Honeypot risk' : 'Scam risk',
      tone: 'bad',
      detail: 'Risk indicators detected',
    };
  }
  if ((audit.buyTaxMax ?? 0) > 10 || (audit.sellTaxMax ?? 0) > 10) {
    return {
      label: 'High tax',
      tone: 'warn',
      detail: `Buy ${audit.buyTaxMax ?? 0}% · Sell ${audit.sellTaxMax ?? 0}%`,
    };
  }
  if (audit.isBlacklisted === 'yes') {
    return {
      label: 'Blacklist flag',
      tone: 'warn',
      detail: 'Contract can blacklist addresses',
    };
  }
  return {
    label: 'No major flags',
    tone: 'ok',
    detail: 'No honeypot flag',
  };
}

export function buildTokenPreview(input: {
  address: string;
  chainId?: string;
  chainName?: string;
  confidence: number;
  market?: DexMarket;
  goplus?: GoPlusSnapshot;
  dextoolsAudit?: DexToolsAuditSnapshot;
  symbol?: string;
  name?: string;
  sources: string[];
}): TargetPreview {
  const symbol =
    input.symbol || input.goplus?.tokenSymbol || input.market?.tokenSymbol || 'Token';
  const name = input.name || input.goplus?.tokenName || input.market?.tokenName;
  const security = securityFromGoPlus(input.goplus);
  const change = input.market?.change24h;

  const holdersValue =
    input.market?.holders != null
      ? formatCount(input.market.holders)
      : formatCount(input.goplus?.holderCount);

  const metrics: PreviewMetric[] = [
    {
      key: 'mcap',
      label: 'Market Cap',
      value: formatUsd(input.market?.marketCap ?? input.market?.fdv),
    },
    {
      key: 'liq',
      label: 'Liquidity',
      value: formatUsd(input.market?.liquidityUsd),
      tone: (input.market?.liquidityUsd ?? 0) > 50_000 ? 'ok' : 'warn',
    },
    input.market?.volume24h != null
      ? {
          key: 'vol',
          label: '24h Volume',
          value: formatUsd(input.market.volume24h),
        }
      : {
          key: 'score',
          label: 'Safety score',
          value: input.market?.dextScore != null ? String(input.market.dextScore) : '—',
          tone:
            input.market?.dextScore != null && input.market.dextScore >= 80
              ? 'ok'
              : input.market?.dextScore != null && input.market.dextScore < 50
                ? 'warn'
                : 'neutral',
        },
    {
      key: 'holders',
      label: 'Holders',
      value: holdersValue,
    },
  ];

  return {
    kind: 'token',
    title: symbol,
    subtitle: name,
    address: input.address,
    chainId: input.chainId,
    chainName: input.chainName,
    imageUrl: input.market?.imageUrl,
    priceUsd: formatPrice(input.market?.priceUsd),
    change24h: change,
    confidence: input.confidence,
    security,
    metrics,
    sources: [],
  };
}

export function buildWalletPreview(input: {
  address: string;
  chainId?: string;
  chainName?: string;
  confidence: number;
  nativeBalance?: number;
  nativeSymbol?: string;
  tokenCount?: number;
  attribution?: WalletAttributionSnapshot;
  addressSecurity?: GoPlusAddressSnapshot;
  imageUrl?: string;
  sources: string[];
}): TargetPreview {
  const entity = input.attribution?.entityLabel?.trim();
  const domain = input.attribution?.ensOrDomain?.trim();
  const title = entity || domain || shortAddress(input.address);
  const subtitleParts = [
    input.chainName ? `${input.chainName} wallet` : 'Wallet',
    entity && domain && entity !== domain ? domain : !entity && domain ? domain : undefined,
  ].filter(Boolean);

  const lastActive = formatRelativeDay(input.attribution?.lastTransaction);
  const firstSeen = formatRelativeDay(input.attribution?.firstTransaction);
  const tags = input.attribution?.entityTags?.filter(Boolean).slice(0, 2) ?? [];

  const metrics: PreviewMetric[] = [
    {
      key: 'balance',
      label: 'Native bal.',
      value: formatNativeBalance(input.nativeBalance, input.nativeSymbol),
    },
    {
      key: 'tokens',
      label: 'Token accts',
      value: input.tokenCount != null ? formatCount(input.tokenCount) : '—',
      hint: input.tokenCount == null ? 'Full holdings on investigate' : undefined,
    },
    {
      key: 'activity',
      label: 'Activity',
      value:
        input.attribution?.totalTxCount != null
          ? formatCount(input.attribution.totalTxCount)
          : lastActive ?? '—',
      hint: [
        lastActive ? `Last ${lastActive}` : null,
        firstSeen ? `First ${firstSeen}` : null,
        input.attribution?.totalTxCount != null && !lastActive ? 'Outbound txs' : null,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
    },
    {
      key: 'label',
      label: 'Label',
      value: entity || (tags[0] ?? 'Unlabeled'),
      tone: entity || tags.length ? 'ok' : 'neutral',
      hint: tags.length ? tags.join(' · ') : undefined,
    },
  ];

  return {
    kind: 'wallet',
    title,
    subtitle: subtitleParts.join(' · '),
    address: input.address,
    chainId: input.chainId,
    chainName: input.chainName,
    imageUrl: input.imageUrl,
    confidence: input.confidence,
    security: securityFromAddressGoPlus(input.addressSecurity),
    metrics,
    sources: [],
  };
}

export function buildContractPreview(input: {
  address: string;
  chainId?: string;
  chainName?: string;
  confidence: number;
  goplus?: GoPlusSnapshot;
  addressSecurity?: GoPlusAddressSnapshot;
  bytecodeBytes?: number;
  name?: string;
  sources: string[];
}): TargetPreview {
  const open =
    input.goplus?.isOpenSource === '1'
      ? { value: 'Yes', tone: 'ok' as PreviewMetricTone }
      : input.goplus?.isOpenSource === '0'
        ? { value: 'No', tone: 'warn' as PreviewMetricTone }
        : { value: 'Unknown', tone: 'neutral' as PreviewMetricTone };

  const proxy =
    input.goplus?.isProxy === '1'
      ? { value: 'Yes', tone: 'warn' as PreviewMetricTone, hint: 'Upgradeable proxy pattern' }
      : input.goplus?.isProxy === '0'
        ? { value: 'No', tone: 'ok' as PreviewMetricTone }
        : { value: 'Unknown', tone: 'neutral' as PreviewMetricTone, hint: undefined };

  const controls: string[] = [];
  if (input.goplus?.isMintable === '1') controls.push('mintable');
  if (input.goplus?.transferPausable === '1') controls.push('pausable');
  if (input.goplus?.isBlacklisted === '1') controls.push('blacklist');

  const bytecodeValue =
    input.bytecodeBytes != null && input.bytecodeBytes > 0
      ? `${formatCount(input.bytecodeBytes)} B`
      : 'Present';

  const title =
    input.name?.trim() ||
    input.goplus?.tokenName?.trim() ||
    input.goplus?.tokenSymbol?.trim() ||
    shortAddress(input.address);

  const metrics: PreviewMetric[] = [
    {
      key: 'bytecode',
      label: 'Bytecode',
      value: bytecodeValue,
      tone: 'ok',
      hint: input.bytecodeBytes != null ? 'On-chain code size' : undefined,
    },
    {
      key: 'source',
      label: 'Open source',
      value: open.value,
      tone: open.tone,
    },
    {
      key: 'proxy',
      label: 'Proxy',
      value: proxy.value,
      tone: proxy.tone,
      hint: proxy.hint,
    },
    {
      key: 'controls',
      label: 'Controls',
      value: controls.length ? controls.slice(0, 2).join(' · ') : 'Standard',
      tone: controls.length ? 'warn' : 'ok',
      hint:
        input.goplus?.buyTax != null || input.goplus?.sellTax != null
          ? `Tax ${input.goplus?.buyTax ?? '—'}% / ${input.goplus?.sellTax ?? '—'}%`
          : undefined,
    },
  ];

  // Prefer contract security from token scan; fall back to address AML flags
  const security =
    input.goplus &&
    (input.goplus.isHoneypot != null ||
      input.goplus.isOpenSource != null ||
      input.goplus.isMintable != null)
      ? securityFromGoPlus(input.goplus)
      : securityFromAddressGoPlus(input.addressSecurity);

  return {
    kind: 'contract',
    title,
    subtitle: input.chainName ? `${input.chainName} contract` : 'Smart contract',
    address: input.address,
    chainId: input.chainId,
    chainName: input.chainName,
    confidence: input.confidence,
    security,
    metrics,
    sources: [],
  };
}

export function buildBitcoinPreview(input: {
  address: string;
  confidence: number;
  balanceBtc?: number;
  txCount?: number;
  attribution?: WalletAttributionSnapshot;
  addressSecurity?: GoPlusAddressSnapshot;
}): TargetPreview {
  const entity = input.attribution?.entityLabel?.trim();
  const domain = input.attribution?.ensOrDomain?.trim();
  const lastActive = formatRelativeDay(input.attribution?.lastTransaction);
  const firstSeen = formatRelativeDay(input.attribution?.firstTransaction);

  return {
    kind: 'bitcoin',
    title: entity || domain || shortAddress(input.address),
    subtitle: 'Bitcoin wallet',
    address: input.address,
    chainId: 'bitcoin',
    chainName: 'Bitcoin',
    confidence: input.confidence,
    metrics: [
      {
        key: 'balance',
        label: 'Balance',
        value: formatNativeBalance(input.balanceBtc, 'BTC'),
      },
      {
        key: 'activity',
        label: 'Tx count',
        value:
          input.txCount != null
            ? formatCount(input.txCount)
            : input.attribution?.totalTxCount != null
              ? formatCount(input.attribution.totalTxCount)
              : '—',
        hint: [lastActive ? `Last ${lastActive}` : null, firstSeen ? `First ${firstSeen}` : null]
          .filter(Boolean)
          .join(' · ') || undefined,
      },
      {
        key: 'type',
        label: 'Type',
        value: input.address.startsWith('bc1')
          ? 'Bech32'
          : input.address.startsWith('3')
            ? 'P2SH'
            : 'Legacy',
      },
      {
        key: 'label',
        label: 'Label',
        value: entity || 'Unlabeled',
        tone: entity ? 'ok' : 'neutral',
      },
    ],
    security: securityFromAddressGoPlus(input.addressSecurity),
    sources: [],
  };
}

export function buildQuestionPreview(query: string, confidence: number): TargetPreview {
  const q = query.trim();
  const lower = q.toLowerCase();
  const hasAddress = /\b(0x[a-f0-9]{40}|bc1[a-z0-9]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/i.test(
    q,
  );

  const intent = /honeypot|rug|scam|phish|risk|safe|malware/i.test(lower)
    ? 'Risk check'
    : /wallet|holder|whale|fund|treasury/i.test(lower)
      ? 'Wallet probe'
      : /token|coin|mint|liquidity|tax/i.test(lower)
        ? 'Token probe'
        : /contract|proxy|bytecode|verified/i.test(lower)
          ? 'Contract probe'
          : 'Open inquiry';

  const scope = hasAddress
    ? 'Address mentioned'
    : /solana|ethereum|bitcoin|base|bsc|arb/i.test(lower)
      ? 'Chain hinted'
      : 'Unresolved target';

  const next =
    intent === 'Risk check'
      ? 'Collect security evidence'
      : intent === 'Wallet probe'
        ? 'Map identity → activity'
        : intent === 'Token probe'
          ? 'Market + security scan'
          : 'Plan investigation path';

  return {
    kind: 'question',
    title: intent,
    subtitle: q.length > 88 ? `${q.slice(0, 88)}…` : q,
    confidence,
    security: {
      label: 'Evidence first',
      tone: 'neutral',
      detail: 'Answers only after on-chain collection',
    },
    metrics: [
      { key: 'mode', label: 'Mode', value: 'Natural language', tone: 'ok' },
      {
        key: 'scope',
        label: 'Scope',
        value: scope,
        tone: hasAddress ? 'ok' : 'neutral',
        hint: hasAddress ? 'Will bind to extracted address' : 'Paste an address to lock target',
      },
      { key: 'path', label: 'Next', value: next },
      {
        key: 'explain',
        label: 'Explain',
        value: 'After evidence',
        hint: 'No speculation without sources',
      },
    ],
    sources: [],
  };
}
