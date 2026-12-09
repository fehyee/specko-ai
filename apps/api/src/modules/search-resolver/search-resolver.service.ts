import { Injectable, Logger } from '@nestjs/common';

import { CacheKeys, CacheService, CacheTtl } from '../cache/cache.service';
import {
  displayChainName,
  normalizeMoverChain,
  parseChainHint,
} from '../capabilities/capability.types';
import {
  classifyHeuristically,
  extractBitcoinAddress,
  extractEvmAddress,
  extractSolanaAddress,
  looksLikeEvmAddress,
  looksLikeSolanaAddress,
} from '../classify/classify.types';
import { CoingeckoService } from '../providers/coingecko/coingecko.service';
import { EnsService } from '../providers/ens/ens.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import type { ResolveCandidate, ResolveResult, ResolvedEntityType } from './search-resolver.types';

const CG_PLATFORM_TO_CHAIN: Record<string, { chainId: string; chain: string }> = {
  ethereum: { chainId: 'ethereum', chain: 'Ethereum' },
  'binance-smart-chain': { chainId: 'bsc', chain: 'BNB Chain' },
  'polygon-pos': { chainId: 'polygon', chain: 'Polygon' },
  'arbitrum-one': { chainId: 'arbitrum', chain: 'Arbitrum' },
  'optimistic-ethereum': { chainId: 'optimism', chain: 'Optimism' },
  base: { chainId: 'base', chain: 'Base' },
  avalanche: { chainId: 'avalanche', chain: 'Avalanche' },
  solana: { chainId: 'solana', chain: 'Solana' },
};

const DEX_CHAIN_NAME: Record<string, string> = {
  ethereum: 'Ethereum',
  bsc: 'BNB Chain',
  polygon: 'Polygon',
  arbitrum: 'Arbitrum',
  optimism: 'Optimism',
  base: 'Base',
  avalanche: 'Avalanche',
  solana: 'Solana',
  robinhood: 'Robinhood',
};

const CHAIN_PRIORITY: Record<string, number> = {
  ethereum: 100,
  solana: 90,
  base: 80,
  bsc: 70,
  arbitrum: 60,
  polygon: 50,
  optimism: 40,
  avalanche: 30,
  // Only used when a Robinhood candidate already exists — never outranks eth default
  robinhood: 85,
};

/** Chains offered when an unmarked 0x address needs the user to pick. */
const EVM_CHAIN_CHOICES = [
  'ethereum',
  'base',
  'arbitrum',
  'bsc',
  'polygon',
  'optimism',
  'robinhood',
] as const;

const EVM_PROBE_RPC: Array<{ chainId: string; goPlusId: string; rpc: string }> = [
  { chainId: 'ethereum', goPlusId: '1', rpc: 'https://ethereum.publicnode.com' },
  { chainId: 'base', goPlusId: '8453', rpc: 'https://base.publicnode.com' },
  { chainId: 'arbitrum', goPlusId: '42161', rpc: 'https://arbitrum-one.publicnode.com' },
  { chainId: 'bsc', goPlusId: '56', rpc: 'https://bsc.publicnode.com' },
  { chainId: 'optimism', goPlusId: '10', rpc: 'https://optimism.publicnode.com' },
  { chainId: 'polygon', goPlusId: '137', rpc: 'https://polygon-bor.publicnode.com' },
  // Robinhood Chain mainnet (chain id 4663)
  {
    chainId: 'robinhood',
    goPlusId: '4663',
    rpc: 'https://rpc.mainnet.chain.robinhood.com',
  },
];

type DexPair = {
  chainId?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  marketCap?: number;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
};

@Injectable()
export class SearchResolverService {
  private readonly logger = new Logger(SearchResolverService.name);

  constructor(
    private readonly coingecko: CoingeckoService,
    private readonly ens: EnsService,
    private readonly cache: CacheService,
    private readonly goPlus: GoPlusService,
  ) {}

  async resolve(input: {
    query: string;
    selectedAddress?: string;
    selectedChain?: string;
    selectedType?: string;
  }): Promise<ResolveResult> {
    // User picks are never cached under the raw query key.
    if (input.selectedAddress?.trim()) {
      return this.resolveFresh(input);
    }

    const query = input.query.trim();
    if (!query) return this.resolveFresh(input);

    // Unmarked EVM addresses: always probe live (Dex/RPC). Stale cache was
    // serving a single "Ethereum wallet" and hiding Robinhood token hits.
    if (looksLikeEvmAddress(query) || extractEvmAddress(query)) {
      return this.resolveFresh(input);
    }

    return this.cache.getOrSet(CacheKeys.resolve(query), CacheTtl.resolve, () =>
      this.resolveFresh(input),
    );
  }

  private async resolveFresh(input: {
    query: string;
    selectedAddress?: string;
    selectedChain?: string;
    selectedType?: string;
  }): Promise<ResolveResult> {
    const query = input.query.trim();
    const reasons: string[] = [];

    if (!query) {
      return {
        query,
        intent: 'unknown',
        resolved: null,
        candidates: [],
        requiresUserSelection: false,
        reasons: ['empty'],
      };
    }

    // Explicit user pick from a prior candidate list
    if (input.selectedAddress?.trim()) {
      const picked = await this.resolveSelected(
        query,
        input.selectedAddress.trim(),
        input.selectedChain?.trim(),
        reasons,
        input.selectedType?.trim(),
      );
      return picked;
    }

    const heuristic = classifyHeuristically(query);
    reasons.push(`heuristic:${heuristic.family}`);
    const chainHint = parseChainHint(query);
    if (chainHint) {
      reasons.push(`chain_hint:${chainHint.chainId}`);
    }

    // ENS name
    if (/\.eth$/i.test(query) && !looksLikeEvmAddress(query)) {
      return this.resolveEnsName(query, reasons);
    }

    // Raw addresses
    const evm = extractEvmAddress(query);
    if (evm) {
      return this.resolveEvmAddress(query, evm, reasons, chainHint?.chainId);
    }

    const btc = extractBitcoinAddress(query);
    if (btc) {
      return {
        query,
        intent: 'address',
        resolved: {
          type: 'wallet',
          chain: 'Bitcoin',
          chainId: 'bitcoin',
          address: btc,
          confidence: 0.9,
          source: 'heuristic',
          reason: 'Bitcoin address shape',
        },
        candidates: [],
        requiresUserSelection: false,
        reasons: [...reasons, 'bitcoin:address'],
      };
    }

    const sol = extractSolanaAddress(query);
    if (sol && looksLikeSolanaAddress(sol)) {
      return this.resolveSolanaAddress(query, sol, reasons);
    }

    // Multi-word NL without a clear ticker → question (don't fake a token)
    if (heuristic.family === 'question') {
      return {
        query,
        intent: 'question',
        resolved: null,
        candidates: [],
        requiresUserSelection: false,
        reasons: [...reasons, 'question:skip-token-search'],
      };
    }

    // Token / ticker / project name
    return this.resolveTokenName(query, reasons, chainHint?.chainId);
  }

  private async resolveSelected(
    query: string,
    address: string,
    chainHint: string | undefined,
    reasons: string[],
    selectedType?: string,
  ): Promise<ResolveResult> {
    reasons.push('user:selected');
    const hinted = chainHint ? normalizeMoverChain(chainHint) : null;

    // EVM selection without an explicit chain is still ambiguous — never invent ethereum
    if (!hinted && looksLikeEvmAddress(address)) {
      return this.resolveEvmAddress(query, address, reasons, undefined);
    }

    const chainId = (hinted || this.guessChainId(address, hinted)).toLowerCase();
    const chain = DEX_CHAIN_NAME[chainId] || displayChainName(chainId) || chainId;
    const typeRaw = (selectedType || '').toLowerCase();
    const type: ResolvedEntityType =
      typeRaw === 'wallet' || typeRaw === 'ens'
        ? 'wallet'
        : typeRaw === 'contract'
          ? 'contract'
          : typeRaw === 'token' || typeRaw === 'transaction'
            ? (typeRaw as ResolvedEntityType)
            : looksLikeSolanaAddress(address)
              ? 'token'
              : 'wallet';

    const resolved: ResolveCandidate = {
      type,
      chain,
      chainId,
      address,
      confidence: 1,
      source: 'user',
      reason: 'User-selected entity',
    };

    return {
      query,
      intent: 'token_name',
      resolved,
      candidates: [resolved],
      requiresUserSelection: false,
      reasons,
    };
  }

  private async resolveEnsName(query: string, reasons: string[]): Promise<ResolveResult> {
    const hit = await this.ens.resolveName(query);
    if (!hit.normalized?.address) {
      return {
        query,
        intent: 'ens',
        resolved: null,
        candidates: [],
        requiresUserSelection: false,
        reasons: [...reasons, 'ens:miss'],
      };
    }

    const resolved: ResolveCandidate = {
      type: 'ens',
      chain: 'Ethereum',
      chainId: 'ethereum',
      address: hit.normalized.address,
      name: hit.normalized.displayName || hit.normalized.name || query,
      confidence: 0.97,
      source: 'ens',
      reason: 'ENS name resolved',
      imageUrl: hit.normalized.avatarUrl,
    };

    return {
      query,
      intent: 'ens',
      resolved,
      candidates: [resolved],
      requiresUserSelection: false,
      reasons: [...reasons, 'ens:hit'],
    };
  }

  private async resolveEvmAddress(
    query: string,
    address: string,
    reasons: string[],
    chainHint?: string,
  ): Promise<ResolveResult> {
    // Explicit chain in the query / selectedChain → prefer probed type on that chain
    if (chainHint) {
      const chainId = normalizeMoverChain(chainHint);
      const chain = DEX_CHAIN_NAME[chainId] || displayChainName(chainId) || chainId;
      const probed = await this.probeEvmPossibilities(address, reasons);
      const onHint = probed.filter((c) => normalizeMoverChain(c.chainId) === chainId);
      if (onHint.length === 1) {
        const hit = onHint[0]!;
        return {
          query,
          intent: 'address',
          resolved: { ...hit, confidence: Math.max(hit.confidence, 0.92) },
          candidates: [{ ...hit, confidence: Math.max(hit.confidence, 0.92) }],
          requiresUserSelection: false,
          reasons: [...reasons, `evm:address:${chainId}:${hit.type}`],
        };
      }
      if (onHint.length > 1) {
        return {
          query,
          intent: 'address',
          resolved: null,
          candidates: onHint,
          requiresUserSelection: true,
          reasons: [...reasons, `evm:address:${chainId}:typed_ambiguous`],
        };
      }
      const resolved: ResolveCandidate = {
        type: 'wallet',
        chain,
        chainId,
        address,
        confidence: 0.92,
        source: 'heuristic',
        reason: `EVM address on ${chain} (from user chain hint)`,
      };
      return {
        query,
        intent: 'address',
        resolved,
        candidates: [resolved],
        requiresUserSelection: false,
        reasons: [...reasons, `evm:address:${chainId}`],
      };
    }

    const probed = await this.probeEvmPossibilities(address, reasons);
    const tokensOrContracts = probed.filter(
      (c) => c.type === 'token' || c.type === 'contract',
    );
    const multiChain = new Set(probed.map((c) => c.chainId)).size > 1;
    const hasTypedMix =
      tokensOrContracts.some((c) => c.type === 'token') &&
      probed.some((c) => c.type === 'wallet' || c.type === 'contract');
    // Rich probe: real token/contract hits and/or multiple chains — show those.
    // Thin probe (single wallet only): expand to the full chain list so we never
    // offer a one-option "pick a chain" joke when Dex/RPC missed siblings.
    const rich = tokensOrContracts.length > 0 || multiChain;

    if (rich) {
      return {
        query,
        intent: 'address',
        resolved: null,
        candidates: probed,
        requiresUserSelection: true,
        reasons: [
          ...reasons,
          'evm:address:probed_possibilities',
          hasTypedMix ? 'evm:address:mixed_wallet_token' : 'evm:address:multi_hit',
          multiChain ? 'evm:address:multi_chain' : 'evm:address:single_chain_typed',
        ],
      };
    }

    // Thin / empty probe — full chain picker (boost any probed wallet confidence)
    const probedWalletByChain = new Map(
      probed.filter((c) => c.type === 'wallet').map((c) => [c.chainId, c]),
    );
    const candidates: ResolveCandidate[] = EVM_CHAIN_CHOICES.map((chainId) => {
      const hit = probedWalletByChain.get(chainId);
      if (hit) return { ...hit, confidence: Math.max(hit.confidence, 0.72) };
      return {
        type: 'wallet' as const,
        chain: DEX_CHAIN_NAME[chainId] || displayChainName(chainId) || chainId,
        chainId,
        address,
        confidence: chainId === 'ethereum' ? 0.55 : 0.5,
        source: 'heuristic',
        reason: `Same 0x address may exist on ${DEX_CHAIN_NAME[chainId] || chainId} — confirm chain`,
      };
    });

    return {
      query,
      intent: 'address',
      resolved: null,
      candidates,
      requiresUserSelection: true,
      reasons: [
        ...reasons,
        probed.length
          ? 'evm:address:thin_probe_expanded'
          : 'evm:address:ambiguous_chain',
      ],
    };
  }

  /**
   * Discover real possibilities for an unmarked 0x:
   * e.g. wallet on Ethereum + token on Robinhood.
   */
  private async probeEvmPossibilities(
    address: string,
    reasons: string[],
  ): Promise<ResolveCandidate[]> {
    const out: ResolveCandidate[] = [];
    const seen = new Set<string>();
    const add = (c: ResolveCandidate) => {
      const key = `${c.type}:${c.chainId}:${c.address.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(c);
    };

    const [codeRows, dexTokens] = await Promise.all([
      Promise.all(
        EVM_PROBE_RPC.map(async (chain) => {
          const hasCode = await this.evmHasCode(chain.rpc, address).catch(() => null);
          return { ...chain, hasCode };
        }),
      ),
      this.dexScreenerTokenHits(address),
    ]);

    reasons.push(
      `evm_probe:rpc=${codeRows.filter((r) => r.hasCode !== null).length}`,
      `evm_probe:dex_tokens=${dexTokens.length}`,
    );

    for (const hit of dexTokens) {
      add({
        type: 'token',
        chain: hit.chain,
        chainId: hit.chainId,
        address,
        symbol: hit.symbol,
        name: hit.name,
        confidence: 0.9,
        liquidityUsd: hit.liquidityUsd,
        volume24hUsd: hit.volume24hUsd,
        marketCapUsd: hit.marketCapUsd,
        source: 'dexscreener',
        reason: `Token ${hit.symbol || hit.name || 'contract'} on ${hit.chain}`,
      });
    }

    for (const row of codeRows) {
      if (row.hasCode === true) {
        // Already covered as a DEX token on this chain?
        if (out.some((c) => c.type === 'token' && c.chainId === row.chainId)) continue;

        let isToken = false;
        let tokenName: string | undefined;
        let tokenSymbol: string | undefined;
        if (this.goPlus.isConfigured()) {
          try {
            const sec = await this.goPlus.getTokenSecurity(row.goPlusId, address);
            if (sec.normalized.tokenName || sec.normalized.tokenSymbol) {
              isToken = true;
              tokenName = sec.normalized.tokenName;
              tokenSymbol = sec.normalized.tokenSymbol;
            }
          } catch {
            // ignore — still surface as contract
          }
        }

        const chain = DEX_CHAIN_NAME[row.chainId] || displayChainName(row.chainId) || row.chainId;
        if (isToken) {
          add({
            type: 'token',
            chain,
            chainId: row.chainId,
            address,
            symbol: tokenSymbol,
            name: tokenName,
            confidence: 0.82,
            source: 'eth_getCode+goplus',
            reason: `Token ${tokenSymbol || tokenName || ''} on ${chain}`.trim(),
          });
        } else {
          add({
            type: 'contract',
            chain,
            chainId: row.chainId,
            address,
            confidence: 0.7,
            source: 'eth_getCode',
            reason: `Contract on ${chain}`,
          });
        }
      }
    }

    // Wallet possibilities: every probed chain where this address is an EOA.
    // Keep all siblings (e.g. token on eth + wallet on base + wallet on robinhood)
    // — do not collapse to ethereum-only.
    const eoas = codeRows.filter((r) => r.hasCode === false);
    for (const row of eoas) {
      // Skip wallet row if we already have a token/contract on this chain
      if (out.some((c) => (c.type === 'token' || c.type === 'contract') && c.chainId === row.chainId)) {
        continue;
      }
      const chain = DEX_CHAIN_NAME[row.chainId] || displayChainName(row.chainId) || row.chainId;
      add({
        type: 'wallet',
        chain,
        chainId: row.chainId,
        address,
        confidence: row.chainId === 'ethereum' ? 0.88 : 0.72,
        source: 'eth_getCode',
        reason: `Wallet (EOA) on ${chain}`,
      });
    }

    // Sort: tokens first, then wallets, then contracts; higher confidence within type
    const typeRank = (t: ResolvedEntityType) =>
      t === 'token' ? 3 : t === 'wallet' ? 2 : t === 'contract' ? 1 : 0;
    out.sort((a, b) => {
      const tr = typeRank(b.type) - typeRank(a.type);
      if (tr !== 0) return tr;
      const pr = (CHAIN_PRIORITY[b.chainId] ?? 0) - (CHAIN_PRIORITY[a.chainId] ?? 0);
      if (pr !== 0) return pr;
      return b.confidence - a.confidence;
    });

    return out.slice(0, 16);
  }

  private async evmHasCode(rpc: string, address: string): Promise<boolean> {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getCode',
        params: [address, 'latest'],
      }),
      signal: AbortSignal.timeout(4500),
    });
    const json = (await response.json()) as { result?: string };
    const code = (json.result ?? '0x').toLowerCase();
    return code !== '0x' && code !== '0x0' && code.length > 2;
  }

  private async dexScreenerTokenHits(address: string): Promise<
    Array<{
      chainId: string;
      chain: string;
      symbol?: string;
      name?: string;
      liquidityUsd?: number;
      volume24hUsd?: number;
      marketCapUsd?: number;
    }>
  > {
    try {
      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return [];
      const json = (await response.json()) as { pairs?: DexPair[] | null };
      const pairs = json.pairs ?? [];
      const byChain = new Map<
        string,
        {
          chainId: string;
          chain: string;
          symbol?: string;
          name?: string;
          liquidityUsd?: number;
          volume24hUsd?: number;
          marketCapUsd?: number;
          liq: number;
        }
      >();

      for (const pair of pairs) {
        const chainId = pair.chainId;
        const tokenAddr = pair.baseToken?.address;
        if (!chainId || !tokenAddr) continue;
        if (tokenAddr.toLowerCase() !== address.toLowerCase()) continue;
        const liq = pair.liquidity?.usd ?? 0;
        const prev = byChain.get(chainId);
        if (prev && prev.liq >= liq) continue;
        byChain.set(chainId, {
          chainId,
          chain: DEX_CHAIN_NAME[chainId] || displayChainName(chainId) || chainId,
          symbol: pair.baseToken?.symbol,
          name: pair.baseToken?.name,
          liquidityUsd: pair.liquidity?.usd,
          volume24hUsd: pair.volume?.h24,
          marketCapUsd: pair.marketCap,
          liq,
        });
      }

      return [...byChain.values()].map(({ liq: _liq, ...rest }) => rest);
    } catch (error) {
      this.logger.warn(
        `DexScreener probe failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }

  private resolveSolanaAddress(query: string, address: string, reasons: string[]): ResolveResult {
    const resolved: ResolveCandidate = {
      type: 'wallet',
      chain: 'Solana',
      chainId: 'solana',
      address,
      confidence: 0.85,
      source: 'heuristic',
      reason: 'Solana address — mint vs wallet refined during collection',
    };
    return {
      query,
      intent: 'address',
      resolved,
      candidates: [resolved],
      requiresUserSelection: false,
      reasons: [...reasons, 'solana:address'],
    };
  }

  private async resolveTokenName(
    query: string,
    reasons: string[],
    chainHint?: string,
  ): Promise<ResolveResult> {
    const needle = this.extractTicker(query);
    reasons.push(`token_search:${needle}`);
    const preferredChain = chainHint ? normalizeMoverChain(chainHint) : null;

    const [dexCandidates, cgCandidates] = await Promise.all([
      this.searchDexScreener(needle, reasons),
      this.searchCoinGecko(needle, reasons),
    ]);

    let merged = this.mergeCandidates([...cgCandidates, ...dexCandidates], needle);
    if (preferredChain) {
      const onHint = merged.filter((c) => normalizeMoverChain(c.chainId) === preferredChain);
      if (onHint.length) {
        merged = onHint;
        reasons.push(`token:filter_chain:${preferredChain}`);
      } else {
        // Boost preferred chain when present; keep others so user can still pick
        merged = merged.map((c) =>
          normalizeMoverChain(c.chainId) === preferredChain
            ? { ...c, confidence: Math.min(0.99, c.confidence + 0.12) }
            : c,
        );
        reasons.push(`token:prefer_chain:${preferredChain}:no_hits`);
      }
    }
    const ranked = merged.sort((a, b) => this.score(b) - this.score(a)).slice(0, 8);

    if (ranked.length === 0) {
      return {
        query,
        intent: 'token_name',
        resolved: null,
        candidates: [],
        requiresUserSelection: false,
        reasons: [...reasons, 'token:no-hits'],
      };
    }

    const top = ranked[0]!;
    const second = ranked[1];
    const gap = second ? this.score(top) / Math.max(this.score(second), 1) : Infinity;
    const exactSymbol = (top.symbol || '').toUpperCase() === needle.toUpperCase();
    const exactOnChains = new Set(
      ranked
        .filter((c) => (c.symbol || '').toUpperCase() === needle.toUpperCase())
        .map((c) => c.chainId),
    );

    // Never auto-pick when the same ticker exists on multiple chains (bible: PEPE)
    if (exactOnChains.size > 1) {
      return {
        query,
        intent: 'token_name',
        resolved: null,
        candidates: ranked,
        requiresUserSelection: true,
        reasons: [...reasons, 'token:multi-chain'],
      };
    }

    // High confidence auto-pick (bible 95–100)
    const auto =
      top.confidence >= 0.95 ||
      (exactSymbol && gap >= 3 && top.confidence >= 0.85) ||
      (exactSymbol && !second && top.confidence >= 0.8);

    if (auto) {
      return {
        query,
        intent: 'token_name',
        resolved: { ...top, confidence: Math.max(top.confidence, 0.95) },
        candidates: ranked,
        requiresUserSelection: false,
        reasons: [...reasons, 'token:auto'],
      };
    }

    // Medium/low: require confirmation when rivals exist
    const requiresUserSelection = ranked.length > 1 || top.confidence < 0.95;

    return {
      query,
      intent: 'token_name',
      resolved: requiresUserSelection ? null : top,
      candidates: ranked,
      requiresUserSelection,
      reasons: [...reasons, requiresUserSelection ? 'token:ambiguous' : 'token:single'],
    };
  }

  private async searchDexScreener(query: string, reasons: string[]): Promise<ResolveCandidate[]> {
    try {
      const response = await fetch(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(12_000) },
      );
      if (!response.ok) {
        reasons.push(`dexscreener:${response.status}`);
        return [];
      }
      const raw = (await response.json()) as { pairs?: DexPair[] };
      reasons.push('dexscreener:hit');

      const byAddress = new Map<string, ResolveCandidate>();
      for (const pair of raw.pairs ?? []) {
        const chainId = (pair.chainId || '').toLowerCase();
        const address = pair.baseToken?.address;
        const symbol = pair.baseToken?.symbol;
        if (!chainId || !address || !symbol) continue;
        if (!(chainId in DEX_CHAIN_NAME) && chainId !== 'sui' && !chainId.includes('eth')) {
          // keep known + common; skip obscure noise unless liquidity is huge
          if ((pair.liquidity?.usd ?? 0) < 50_000) continue;
        }

        const key = `${chainId}:${address.toLowerCase()}`;
        const liquidityUsd = pair.liquidity?.usd ?? 0;
        const volume24hUsd = pair.volume?.h24 ?? 0;
        const existing = byAddress.get(key);
        if (existing && (existing.liquidityUsd ?? 0) >= liquidityUsd) continue;

        const exact = symbol.toUpperCase() === query.toUpperCase();
        const confidence = Math.min(
          0.93,
          0.45 +
            (exact ? 0.25 : 0.05) +
            Math.min(0.2, Math.log10(Math.max(liquidityUsd, 1)) / 20) +
            Math.min(0.1, Math.log10(Math.max(volume24hUsd, 1)) / 25),
        );

        byAddress.set(key, {
          type: 'token',
          chain: DEX_CHAIN_NAME[chainId] || chainId,
          chainId,
          address,
          symbol: symbol.toUpperCase(),
          name: pair.baseToken?.name,
          confidence,
          liquidityUsd,
          volume24hUsd,
          source: 'dexscreener',
          reason: exact ? 'Exact ticker match on DEX' : 'DEX search match',
        });
      }

      return [...byAddress.values()];
    } catch (error) {
      this.logger.warn(
        `DexScreener search failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      reasons.push('dexscreener:error');
      return [];
    }
  }

  private async searchCoinGecko(query: string, reasons: string[]): Promise<ResolveCandidate[]> {
    const search = await this.coingecko.searchCoins(query);
    if (!search.normalized.length) {
      reasons.push('coingecko:empty');
      return [];
    }
    reasons.push('coingecko:hit');

    // Prefer exact symbol, then name; detail only top few to save credits
    const ordered = [...search.normalized].sort((a, b) => {
      const aExact = a.symbol.toUpperCase() === query.toUpperCase() ? 1 : 0;
      const bExact = b.symbol.toUpperCase() === query.toUpperCase() ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const ar = a.marketCapRank ?? 99999;
      const br = b.marketCapRank ?? 99999;
      return ar - br;
    });

    const top = ordered.slice(0, 3);
    const details = await Promise.all(top.map((coin) => this.coingecko.getCoinDetail(coin.id)));
    const candidates: ResolveCandidate[] = [];

    for (const detail of details) {
      const coin = detail.normalized;
      if (!coin) continue;
      const platforms = Object.entries(coin.platforms);
      if (!platforms.length) continue;

      for (const [platform, address] of platforms) {
        const mapped = CG_PLATFORM_TO_CHAIN[platform];
        if (!mapped) continue;
        const exact = coin.symbol.toUpperCase() === query.toUpperCase();
        const rankBoost =
          coin.marketCapRank != null && coin.marketCapRank > 0
            ? Math.max(0, 0.2 - coin.marketCapRank / 1000)
            : 0;
        const confidence = Math.min(0.98, 0.55 + (exact ? 0.3 : 0.1) + rankBoost);

        candidates.push({
          type: 'token',
          chain: mapped.chain,
          chainId: mapped.chainId,
          address,
          symbol: coin.symbol,
          name: coin.name,
          confidence,
          marketCapUsd: coin.marketCapUsd,
          marketCapRank: coin.marketCapRank,
          imageUrl: coin.image,
          source: 'coingecko',
          reason:
            mapped.chainId === 'ethereum' && exact
              ? 'CoinGecko primary listing'
              : 'CoinGecko platform contract',
        });
      }
    }

    return candidates;
  }

  private mergeCandidates(items: ResolveCandidate[], needle: string): ResolveCandidate[] {
    const map = new Map<string, ResolveCandidate>();
    for (const item of items) {
      const key = `${item.chainId}:${item.address.toLowerCase()}`;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, item);
        continue;
      }
      // Merge metrics / keep better confidence
      map.set(key, {
        ...prev,
        ...item,
        confidence: Math.max(prev.confidence, item.confidence),
        liquidityUsd: Math.max(prev.liquidityUsd ?? 0, item.liquidityUsd ?? 0) || prev.liquidityUsd,
        volume24hUsd: Math.max(prev.volume24hUsd ?? 0, item.volume24hUsd ?? 0) || prev.volume24hUsd,
        marketCapUsd: item.marketCapUsd ?? prev.marketCapUsd,
        marketCapRank: item.marketCapRank ?? prev.marketCapRank,
        imageUrl: item.imageUrl ?? prev.imageUrl,
        source: prev.source === item.source ? prev.source : `${prev.source}+${item.source}`,
        reason: item.reason || prev.reason,
        symbol: item.symbol || prev.symbol,
        name: item.name || prev.name,
      });
    }

    // Boost exact ticker after merge
    for (const item of map.values()) {
      if ((item.symbol || '').toUpperCase() === needle.toUpperCase()) {
        item.confidence = Math.min(0.99, item.confidence + 0.03);
      }
    }

    return [...map.values()];
  }

  private score(c: ResolveCandidate) {
    const liq = Math.log10(Math.max(c.liquidityUsd ?? 0, 1));
    const vol = Math.log10(Math.max(c.volume24hUsd ?? 0, 1));
    const mcap = Math.log10(Math.max(c.marketCapUsd ?? 0, 1));
    const rank =
      c.marketCapRank != null && c.marketCapRank > 0 ? Math.max(0, 40 - c.marketCapRank / 5) : 0;
    const chainBoost = CHAIN_PRIORITY[c.chainId] ?? 10;
    return c.confidence * 100 + liq * 8 + vol * 4 + mcap * 6 + rank + chainBoost * 0.15;
  }

  private extractTicker(query: string) {
    // "Analyze PEPE" / "top holders of pepe on robinhood" → pepe
    const cleaned = query
      .replace(/[?!.,]/g, ' ')
      .replace(
        /\b(analyze|investigate|check|look\s*up|show|find|token|coin|contract|holders?|of|the|is|are|safe|what|who|top|on|for|chain)\b/gi,
        ' ',
      )
      .replace(
        /\b(robinhood|robin\s*hood|ethereum|ether|eth|solana|sol|base|bsc|bnb|arbitrum|arb|polygon|matic|optimism|avalanche|avax)\b/gi,
        ' ',
      )
      .trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0]!;
    // Prefer last ALLCAPS / ticker-like token
    const ticker = [...parts].reverse().find((p) => /^[A-Za-z0-9]{2,12}$/.test(p));
    return ticker || parts[0] || query;
  }

  private guessChainId(address: string, hint?: string | null) {
    if (hint) return normalizeMoverChain(hint);
    if (looksLikeSolanaAddress(address)) return 'solana';
    // Never invent ethereum for unmarked 0x — callers must require selectedChain
    if (looksLikeEvmAddress(address)) return 'unknown';
    return 'unknown';
  }
}
