import { Injectable, Logger } from '@nestjs/common';

import { parseChainHint } from '../capabilities/capability.types';
import { BitcoinService } from '../providers/bitcoin/bitcoin.service';
import { BitqueryService } from '../providers/bitquery/bitquery.service';
import { BreadcrumbsService } from '../providers/breadcrumbs/breadcrumbs.service';
import { EnsService } from '../providers/ens/ens.service';
import { EthplorerService } from '../providers/ethplorer/ethplorer.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { HeliusService } from '../providers/helius/helius.service';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { GmgnService } from '../providers/gmgn/gmgn.service';
import {
  classifyHeuristically,
  modeFromKind,
  TargetClassification,
  TargetKind,
  type ChainCandidate,
} from './classify.types';
import {
  buildBitcoinPreview,
  buildContractPreview,
  buildQuestionPreview,
  buildTokenPreview,
  buildWalletPreview,
  type DexMarket,
  type DexToolsAuditSnapshot,
  type GoPlusAddressSnapshot,
  type GoPlusSnapshot,
  type WalletAttributionSnapshot,
} from './preview.util';

type EvmChain = {
  chainId: string;
  goPlusId: string;
  chainName: string;
  rpc: string;
};

const EVM_CHAINS: EvmChain[] = [
  {
    chainId: 'ethereum',
    goPlusId: '1',
    chainName: 'Ethereum',
    rpc: 'https://ethereum.publicnode.com',
  },
  { chainId: 'base', goPlusId: '8453', chainName: 'Base', rpc: 'https://base.publicnode.com' },
  {
    chainId: 'arbitrum',
    goPlusId: '42161',
    chainName: 'Arbitrum',
    rpc: 'https://arbitrum-one.publicnode.com',
  },
  { chainId: 'bsc', goPlusId: '56', chainName: 'BNB Chain', rpc: 'https://bsc.publicnode.com' },
  {
    chainId: 'optimism',
    goPlusId: '10',
    chainName: 'Optimism',
    rpc: 'https://optimism.publicnode.com',
  },
  {
    chainId: 'polygon',
    goPlusId: '137',
    chainName: 'Polygon',
    rpc: 'https://polygon-bor.publicnode.com',
  },
];

/** Prefer major L1/L2s over DexScreener long-tail chains (e.g. pulsechain). */
const CHAIN_RANK: Record<string, number> = {
  ethereum: 100,
  solana: 90,
  robinhood: 85,
  base: 80,
  arbitrum: 75,
  bsc: 70,
  optimism: 65,
  polygon: 60,
};

@Injectable()
export class ClassifyService {
  private readonly logger = new Logger(ClassifyService.name);

  constructor(
    private readonly helius: HeliusService,
    private readonly goplus: GoPlusService,
    private readonly dextools: DexToolsService,
    private readonly breadcrumbs: BreadcrumbsService,
    private readonly bitquery: BitqueryService,
    private readonly bitcoin: BitcoinService,
    private readonly ens: EnsService,
    private readonly ethplorer: EthplorerService,
    private readonly gmgn: GmgnService,
  ) {}

  async classify(query: string): Promise<TargetClassification> {
    const heuristic = classifyHeuristically(query);
    const reasons = [`heuristic:${heuristic.family}`];

    if (heuristic.family === 'question') {
      return {
        query: heuristic.query,
        family: 'question',
        kind: 'question',
        mode: 'auto',
        confidence: heuristic.confidence,
        label: heuristic.label,
        ambiguous: false,
        candidates: [],
        reasons,
        preview: buildQuestionPreview(heuristic.query, heuristic.confidence),
      };
    }

    if (heuristic.family === 'bitcoin' && heuristic.extracted) {
      return this.classifyBitcoin(heuristic.query, heuristic.extracted, reasons);
    }

    if (heuristic.family === 'evm' && heuristic.extracted) {
      const chainHint = parseChainHint(query);
      if (chainHint?.chainId === 'robinhood') {
        reasons.push('chain_hint:robinhood');
        return this.classifyRobinhoodToken(heuristic.query, heuristic.extracted, reasons);
      }
      // Named chain (ethereum, base, …) → classify on that chain preference
      if (chainHint) {
        return this.classifyEvm(heuristic.query, heuristic.extracted, reasons, chainHint.chainId);
      }
      // Unmarked 0x → ask which chain (do not default to ethereum)
      reasons.push('evm:ambiguous_chain');
      const chainChoices = [
        'ethereum',
        'base',
        'arbitrum',
        'bsc',
        'polygon',
        'optimism',
        'robinhood',
      ] as const;
      return {
        query: heuristic.query,
        extracted: heuristic.extracted,
        family: 'evm',
        kind: 'unknown',
        mode: 'auto',
        confidence: 0.5,
        label: 'EVM address — pick a chain',
        ambiguous: true,
        candidates: chainChoices.map((chainId) => ({
          chainId,
          chainName: formatChainName(chainId),
          source: 'user_choice',
        })),
        reasons,
        preview: buildWalletPreview({
          address: heuristic.extracted,
          confidence: 0.5,
          sources: ['ambiguous_chain'],
        }),
      };
    }

    if (heuristic.family === 'solana' && heuristic.extracted) {
      return this.classifySolana(heuristic.query, heuristic.extracted, reasons);
    }

    return {
      query: heuristic.query,
      extracted: heuristic.extracted,
      family: heuristic.family,
      kind: heuristic.kindHint,
      mode: modeFromKind(heuristic.kindHint),
      confidence: heuristic.confidence,
      label: heuristic.label,
      ambiguous: true,
      candidates: [],
      reasons,
    };
  }

  private async classifyRobinhoodToken(
    query: string,
    address: string,
    reasons: string[],
  ): Promise<TargetClassification> {
    const ranked = await this.gmgn.findTokenRank('robinhood', address).catch(() => null);
    const rankHasMarket = Boolean(
      ranked?.priceUsd || ranked?.marketCapUsd || ranked?.liquidityUsd || ranked?.volumeUsd,
    );
    const emptyEnrich = {
      sources: [] as string[],
      market: undefined,
      audit: undefined,
    };
    const [infoResult, securityResult, enriched] = rankHasMarket
      ? [null, null, emptyEnrich]
      : await Promise.all([
          this.gmgn.getTokenInfo('robinhood', address).catch(() => null),
          this.gmgn.getTokenSecurity('robinhood', address).catch(() => null),
          this.enrichTokenMarket('robinhood', address).catch(() => emptyEnrich),
        ]);

    const info = flattenRecord(infoResult && infoResult.ok ? infoResult.data : null);
    const securityRow = flattenRecord(
      securityResult && securityResult.ok ? securityResult.data : null,
    );
    const infoLive = Boolean(readText(info, ['symbol', 'name', 'logo']));
    const securityLive = Boolean(readText(securityRow, ['address']));
    const dex = enriched.market;

    const priceUsd = firstFinite(
      infoLive ? positive(readNum(info, ['price', 'price_usd', 'priceUsd'])) : undefined,
      positive(ranked?.priceUsd),
      saneUsd(dex?.priceUsd),
    );
    const change24h = firstFinite(
      infoLive
        ? readNum(info, [
            'price_change_percent24h',
            'price_change_percent_24h',
            'price_change_24h',
            'change24h',
          ])
        : undefined,
      saneChange(ranked?.changePct24h ?? undefined),
      saneChange(ranked?.changePct ?? undefined),
      saneChange(dex?.change24h),
    );
    const marketCap = firstFinite(
      infoLive ? positive(readNum(info, ['market_cap', 'marketcap', 'market_cap_usd', 'fdv'])) : undefined,
      positive(ranked?.marketCapUsd),
      saneUsd(dex?.marketCap),
    );
    const liquidityUsd = firstFinite(
      infoLive ? positive(readNum(info, ['liquidity', 'liquidity_usd', 'liquidityUsd'])) : undefined,
      positive(ranked?.liquidityUsd),
      saneUsd(dex?.liquidityUsd),
    );
    const volume24h = firstFinite(
      infoLive
        ? positive(readNum(info, ['volume_24h', 'volume24h', 'volume_24h_usd', 'vol_24h', 'volume']))
        : undefined,
      positive(ranked?.volumeUsd),
      saneUsd(dex?.volume24h),
    );
    const holders = firstFinite(
      infoLive ? positive(readNum(info, ['holder_count', 'holders', 'holders_count'])) : undefined,
      positive(ranked?.holdersCount),
      dex?.holders && dex.holders > 0 ? dex.holders : undefined,
    );
    const symbol = readText(info, ['symbol', 'ticker']) || ranked?.symbol || dex?.tokenSymbol;
    const name = readText(info, ['name']) || ranked?.name || dex?.tokenName;
    const imageUrl =
      readText(info, ['logo', 'logo_url', 'image']) || ranked?.logoUrl || dex?.imageUrl;

    const honeypot =
      (securityLive ? readFlag(securityRow, ['is_honeypot']) : null) ??
      (infoLive ? readFlag(info, ['is_honeypot']) : null) ??
      ranked?.isHoneypot ??
      (enriched.audit?.isHoneypot === 'yes'
        ? true
        : enriched.audit?.isHoneypot === 'no'
          ? false
          : null);
    const buyTax = readTax(securityRow, ['buy_tax', 'buyTax']) ?? enriched.audit?.buyTaxMax;
    const sellTax = readTax(securityRow, ['sell_tax', 'sellTax']) ?? enriched.audit?.sellTaxMax;
    const goplus: GoPlusSnapshot | undefined =
      honeypot != null ||
      buyTax != null ||
      sellTax != null ||
      enriched.audit?.isBlacklisted != null ||
      enriched.audit?.isMintable != null
        ? {
            tokenName: name,
            tokenSymbol: symbol,
            holderCount: holders != null ? String(holders) : undefined,
            isHoneypot: honeypot == null ? undefined : honeypot ? '1' : '0',
            buyTax: buyTax != null ? String(buyTax) : undefined,
            sellTax: sellTax != null ? String(sellTax) : undefined,
            isBlacklisted: flagToBit(
              readFlag(securityRow, ['is_blacklisted', 'blacklist']) ??
                (enriched.audit?.isBlacklisted === 'yes'
                  ? true
                  : enriched.audit?.isBlacklisted === 'no'
                    ? false
                    : null),
            ),
            isMintable: flagToBit(
              readFlag(securityRow, ['is_mintable', 'mintable']) ??
                (enriched.audit?.isMintable === 'yes'
                  ? true
                  : enriched.audit?.isMintable === 'no'
                    ? false
                    : null),
            ),
            isOpenSource: flagToBit(
              readFlag(securityRow, ['is_open_source', 'open_source']) ??
                (enriched.audit?.isOpenSource === 'yes'
                  ? true
                  : enriched.audit?.isOpenSource === 'no'
                    ? false
                    : null),
            ),
            isProxy: flagToBit(
              readFlag(securityRow, ['is_proxy']) ??
                (enriched.audit?.isProxy === 'yes'
                  ? true
                  : enriched.audit?.isProxy === 'no'
                    ? false
                    : null),
            ),
          }
        : undefined;

    if (infoResult?.ok) reasons.push('market:token');
    if (securityResult?.ok || enriched.audit) reasons.push('market:security');
    if (enriched.sources.length) reasons.push(...enriched.sources.map((source) => `${source}:preview`));

    const market: DexMarket = {
      chainId: 'robinhood',
      priceUsd,
      change24h,
      marketCap,
      liquidityUsd,
      volume24h,
      holders,
      imageUrl,
      tokenName: name,
      tokenSymbol: symbol,
      dextScore: dex?.dextScore,
    };

    return {
      query,
      extracted: address,
      family: 'evm',
      kind: 'token',
      mode: 'token',
      chainId: 'robinhood',
      chainName: 'Robinhood',
      confidence: 0.9,
      label: symbol ? `${symbol} · Robinhood` : 'Robinhood · token',
      ambiguous: false,
      candidates: [
        {
          chainId: 'robinhood',
          chainName: 'Robinhood',
          isToken: true,
          tokenName: name,
          tokenSymbol: symbol,
          source: 'user_hint',
        },
      ],
      reasons,
      preview: (() => {
        const preview = buildTokenPreview({
          address,
          chainId: 'robinhood',
          chainName: 'Robinhood',
          confidence: 0.9,
          market,
          goplus,
          dextoolsAudit: enriched.audit,
          symbol,
          name,
          sources: reasons,
        });
        if (enriched.audit?.isPotentiallyScam === 'yes' && preview.security?.tone !== 'bad') {
          return {
            ...preview,
            security: {
              label: 'Scam risk',
              tone: 'bad' as const,
              detail: 'Risk indicators detected',
            },
          };
        }
        return preview;
      })(),
    };
  }

  private async classifyEvm(
    query: string,
    address: string,
    reasons: string[],
    chainHint?: string,
  ): Promise<TargetClassification> {
    const codeChecks = await Promise.all(
      EVM_CHAINS.map(async (chain) => {
        const hasCode = await this.evmHasCode(chain.rpc, address).catch(() => null);
        return { chain, hasCode };
      }),
    );

    const withPresence = codeChecks.filter((row) => row.hasCode !== null);
    const contracts = withPresence.filter((row) => row.hasCode === true);
    const eoas = withPresence.filter((row) => row.hasCode === false);

    reasons.push(`evm_rpc:checked=${withPresence.length}`);

    const dex = await this.dexScreenerLookup(address).catch(
      () => ({ candidates: [] as ChainCandidate[], markets: [] as DexMarket[] }),
    );
    if (dex.candidates.length) reasons.push('dexscreener:hit');

    const candidates: ChainCandidate[] = [];
    const goplusByChain = new Map<string, GoPlusSnapshot>();

    for (const row of contracts) {
      let tokenName: string | undefined;
      let tokenSymbol: string | undefined;
      let isToken = false;
      try {
        const security = await this.goplus.getTokenSecurity(row.chain.goPlusId, address);
        goplusByChain.set(row.chain.chainId, {
          tokenName: security.normalized.tokenName,
          tokenSymbol: security.normalized.tokenSymbol,
          holderCount: security.normalized.holderCount,
          isHoneypot: security.normalized.isHoneypot,
          buyTax: security.normalized.buyTax,
          sellTax: security.normalized.sellTax,
          isOpenSource: security.normalized.isOpenSource,
          listedOnCex: security.normalized.listedOnCex,
          isBlacklisted: security.normalized.isBlacklisted,
          isMintable: security.normalized.isMintable,
          isProxy: security.normalized.isProxy,
          transferPausable: security.normalized.transferPausable,
          trustList: security.normalized.trustList,
        });
        if (security.normalized.tokenName || security.normalized.tokenSymbol) {
          isToken = true;
          tokenName = security.normalized.tokenName;
          tokenSymbol = security.normalized.tokenSymbol;
          reasons.push(`goplus:${row.chain.chainId}:token`);
        } else {
          reasons.push(`goplus:${row.chain.chainId}:contract`);
        }
      } catch {
        reasons.push(`goplus:${row.chain.chainId}:miss`);
      }

      candidates.push({
        chainId: row.chain.chainId,
        chainName: row.chain.chainName,
        hasCode: true,
        isToken,
        tokenName,
        tokenSymbol,
        source: 'eth_getCode+goplus',
      });
    }

    for (const hit of dex.candidates) {
      if (!candidates.some((c) => c.chainId === hit.chainId)) {
        candidates.push(hit);
      } else {
        const existing = candidates.find((c) => c.chainId === hit.chainId)!;
        existing.isToken = existing.isToken || hit.isToken;
        existing.tokenName = existing.tokenName || hit.tokenName;
        existing.tokenSymbol = existing.tokenSymbol || hit.tokenSymbol;
      }
    }

    const ethProbe = withPresence.find((row) => row.chain.chainId === 'ethereum');
    const tokenHits = candidates.filter((c) => c.isToken);
    const ranked = [...candidates].sort((a, b) => scoreChainCandidate(b) - scoreChainCandidate(a));

    // Famous EOA pattern: empty code on Ethereum (or majority EOAs) and no token profile
    const treatAsWallet =
      tokenHits.length === 0 &&
      ((ethProbe?.hasCode === false && eoas.length > 0) ||
        (eoas.length > 0 && contracts.length === 0) ||
        (eoas.length >= contracts.length && eoas.length > 0 && !ranked[0]?.isToken));

    if (treatAsWallet && eoas.length > 0) {
      const primary =
        eoas.find((row) => row.chain.chainId === 'ethereum')?.chain ?? eoas[0]!.chain;
      const sideContracts = contracts.map((row) => row.chain.chainName);
      // Same EOA exists on every EVM chain — not ambiguous unless a side-chain has real code
      const ambiguous = sideContracts.length > 0;
      const confidence = ethProbe?.hasCode === false ? 0.86 : 0.72;
      const enrich = await this.enrichEvmWallet(address, primary);
      return {
        query,
        extracted: address,
        family: 'evm',
        kind: 'wallet',
        mode: 'wallet',
        chainId: primary.chainId,
        chainName: primary.chainName,
        confidence,
        label: enrich.attribution?.entityLabel
          ? `${enrich.attribution.entityLabel} · ${primary.chainName}`
          : `EVM wallet · ${primary.chainName} · ${short(address)}`,
        ambiguous,
        candidates: [
          ...eoas.map((row) => ({
            chainId: row.chain.chainId,
            chainName: row.chain.chainName,
            hasCode: false,
            source: 'eth_getCode',
          })),
          ...contracts.map((row) => ({
            chainId: row.chain.chainId,
            chainName: row.chain.chainName,
            hasCode: true,
            isToken: false,
            source: 'eth_getCode',
          })),
        ],
        reasons: [
          ...reasons,
          'evm:eoa',
          ...enrich.reasons,
          ...(sideContracts.length ? [`evm:side-contracts=${sideContracts.join(',')}`] : []),
        ],
        preview: buildWalletPreview({
          address,
          chainId: primary.chainId,
          chainName: primary.chainName,
          confidence,
          nativeBalance: enrich.nativeBalance,
          nativeSymbol: enrich.nativeSymbol,
          tokenCount: enrich.tokenCount,
          attribution: enrich.attribution,
          addressSecurity: enrich.addressSecurity,
          imageUrl: enrich.imageUrl,
          sources: enrich.sources,
        }),
      };
    }

    if (!ranked.length) {
      if (chainHint) {
        reasons.push(`chain_hint:${chainHint}:unresolved_probe`);
        return {
          query,
          extracted: address,
          family: 'evm',
          kind: 'unknown',
          mode: 'auto',
          chainId: chainHint,
          chainName: formatChainName(chainHint),
          confidence: 0.8,
          label: `${formatChainName(chainHint)} address · ${short(address)}`,
          ambiguous: false,
          candidates: [
            { chainId: chainHint, chainName: formatChainName(chainHint), source: 'user_hint' },
          ],
          reasons: [...reasons, 'evm:hint_only'],
          preview: buildWalletPreview({
            address,
            chainId: chainHint,
            chainName: formatChainName(chainHint),
            confidence: 0.8,
            sources: ['user_hint'],
          }),
        };
      }
      return {
        query,
        extracted: address,
        family: 'evm',
        kind: 'unknown',
        mode: 'auto',
        confidence: 0.45,
        label: `EVM address · chain unresolved · ${short(address)}`,
        ambiguous: true,
        candidates: [],
        reasons: [...reasons, 'evm:unresolved'],
      };
    }

    const hinted =
      chainHint && ranked.find((c) => c.chainId === chainHint)
        ? ranked.find((c) => c.chainId === chainHint)!
        : null;
    const primary = hinted ?? ranked[0]!;
    if (hinted) reasons.push(`chain_hint:${chainHint}:preferred`);
    const topScore = scoreChainCandidate(primary);
    const seriousRivals = ranked.filter(
      (c) =>
        c.chainId !== primary.chainId &&
        scoreChainCandidate(c) >= topScore - 25 &&
        (c.chainId in CHAIN_RANK || c.source.includes('goplus') || c.source.includes('eth_getCode')),
    );
    // Drop Dex long-tail noise from the chip when a major chain already won
    const visibleCandidates =
      primary.chainId in CHAIN_RANK
        ? ranked.filter(
            (c) => c.chainId in CHAIN_RANK || c.source.includes('goplus') || c.source.includes('eth_getCode'),
          )
        : ranked;
    const ambiguous = seriousRivals.length > 0;
    const kind: TargetKind = primary.isToken ? 'token' : 'contract';
    const symbol = primary.tokenSymbol ? ` · ${primary.tokenSymbol}` : '';
    const confidence = ambiguous ? 0.72 : 0.9;
    const goplus = goplusByChain.get(primary.chainId);
    const dexFallback =
      dex.markets.find((m) => m.chainId === primary.chainId) ??
      dex.markets.sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0];

    let market = dexFallback;
    let dextoolsAudit: DexToolsAuditSnapshot | undefined;
    const sources = ['eth_getCode', 'goplus'];

    if (primary.isToken) {
      const enriched = await this.enrichTokenMarket(primary.chainId, address, dexFallback);
      if (enriched.market) market = enriched.market;
      dextoolsAudit = enriched.audit;
      sources.push(...enriched.sources);
    } else if (dexFallback) {
      sources.push('dexscreener');
    }

    const primaryChain =
      EVM_CHAINS.find((c) => c.chainId === primary.chainId) ??
      EVM_CHAINS.find((c) => c.chainId === 'ethereum')!;

    const contractExtras = !primary.isToken
      ? await Promise.all([
          this.evmGetCodeBytes(primaryChain.rpc, address).catch(() => null),
          this.goplus.getAddressSecurity(address, primaryChain.goPlusId).catch(() => null),
        ])
      : [null, null] as const;

    const bytecodeBytes = contractExtras[0] ?? undefined;
    const addressSecurityHit = contractExtras[1];

    return {
      query,
      extracted: address,
      family: 'evm',
      kind,
      mode: modeFromKind(kind),
      chainId: primary.chainId,
      chainName: primary.chainName,
      confidence,
      label: primary.isToken
        ? `${primary.chainName} · token${symbol}`
        : `${primary.chainName} · contract`,
      ambiguous,
      candidates: visibleCandidates.length ? visibleCandidates : ranked,
      reasons,
      preview: primary.isToken
        ? buildTokenPreview({
            address,
            chainId: primary.chainId,
            chainName: primary.chainName,
            confidence,
            market,
            goplus,
            dextoolsAudit,
            symbol: primary.tokenSymbol ?? market?.tokenSymbol,
            name: primary.tokenName ?? market?.tokenName,
            sources,
          })
        : buildContractPreview({
            address,
            chainId: primary.chainId,
            chainName: primary.chainName,
            confidence,
            goplus,
            bytecodeBytes: bytecodeBytes ?? undefined,
            addressSecurity: addressSecurityHit?.normalized
              ? {
                  phishingActivities: addressSecurityHit.normalized.phishingActivities,
                  stealingAttack: addressSecurityHit.normalized.stealingAttack,
                  blackmailActivities: addressSecurityHit.normalized.blackmailActivities,
                  cybercrime: addressSecurityHit.normalized.cybercrime,
                  moneyLaundering: addressSecurityHit.normalized.moneyLaundering,
                  financialCrime: addressSecurityHit.normalized.financialCrime,
                  darkwebTransactions: addressSecurityHit.normalized.darkwebTransactions,
                  honeypotRelatedAddress: addressSecurityHit.normalized.honeypotRelatedAddress,
                  blacklistDoubt: addressSecurityHit.normalized.blacklistDoubt,
                  sanctioned: addressSecurityHit.normalized.sanctioned,
                  mixer: addressSecurityHit.normalized.mixer,
                  maliciousMiningActivities:
                    addressSecurityHit.normalized.maliciousMiningActivities,
                  gasAbuse: addressSecurityHit.normalized.gasAbuse,
                  fakeKyc: addressSecurityHit.normalized.fakeKyc,
                  numberOfMaliciousContractsCreated:
                    addressSecurityHit.normalized.numberOfMaliciousContractsCreated,
                }
              : undefined,
            name: primary.tokenName ?? goplus?.tokenName,
            sources: ['eth_getCode', 'goplus'],
          }),
    };
  }

  private async classifySolana(
    query: string,
    address: string,
    reasons: string[],
  ): Promise<TargetClassification> {
    const [mintInfo, balance] = await Promise.all([
      this.helius.getMintInfo(address).catch((error: unknown) => {
        this.logger.warn(error instanceof Error ? error.message : 'mint info failed');
        return null;
      }),
      this.helius.getWalletBalances(address).catch(() => null),
    ]);

    const dex = await this.dexScreenerLookup(address).catch(
      () => ({ candidates: [] as ChainCandidate[], markets: [] as DexMarket[] }),
    );
    if (dex.candidates.length) reasons.push('dexscreener:hit');

    if (mintInfo?.isMint || dex.candidates.some((d) => d.chainId === 'solana' && d.isToken)) {
      const symbol = mintInfo?.symbol || dex.candidates[0]?.tokenSymbol;
      const name = mintInfo?.name || dex.candidates[0]?.tokenName;
      const dexFallback = dex.markets.find((m) => m.chainId === 'solana') ?? dex.markets[0];
      const enriched = await this.enrichTokenMarket('solana', address, dexFallback);
      return {
        query,
        extracted: address,
        family: 'solana',
        kind: 'token',
        mode: 'token',
        chainId: 'solana',
        chainName: 'Solana',
        confidence: 0.9,
        label: `Solana · token${symbol ? ` · ${symbol}` : name ? ` · ${name}` : ''}`,
        ambiguous: false,
        candidates: [
          {
            chainId: 'solana',
            chainName: 'Solana',
            isToken: true,
            tokenName: name ?? enriched.market?.tokenName,
            tokenSymbol: symbol ?? enriched.market?.tokenSymbol,
            source: mintInfo?.isMint ? 'helius-mint' : 'dexscreener',
          },
        ],
        reasons: [
          ...reasons,
          mintInfo?.isMint ? 'helius:mint' : 'dex:token',
          ...enriched.sources.map((s) => `${s}:preview`),
        ],
        preview: buildTokenPreview({
          address,
          chainId: 'solana',
          chainName: 'Solana',
          confidence: 0.9,
          market: enriched.market,
          dextoolsAudit: enriched.audit,
          symbol: symbol ?? enriched.market?.tokenSymbol,
          name: name ?? enriched.market?.tokenName,
          sources: [
            mintInfo?.isMint ? 'helius' : 'dexscreener',
            ...enriched.sources,
          ],
        }),
      };
    }

    if (balance) {
      const [tokenAccounts, attributionHit, bitqueryHit] = await Promise.all([
        this.helius.getTokenAccountCount(address).catch(() => null),
        this.breadcrumbs.getAttribution(address, 'solana').catch(() => null),
        this.bitquery.getSolanaSignerProfile(address).catch(() => null),
      ]);

      const attribution = mergeAttribution(
        attributionFromBreadcrumbs(attributionHit?.normalized),
        bitqueryHit?.normalized
          ? {
              lastTransaction: bitqueryHit.normalized.lastActive,
              totalTxCount: bitqueryHit.normalized.txCount,
            }
          : undefined,
      );

      const nativeFromAttr =
        attributionHit?.normalized?.balanceRaw != null &&
        attributionHit.normalized.decimals != null
          ? Number(attributionHit.normalized.balanceRaw) /
            10 ** attributionHit.normalized.decimals
          : undefined;

      const enrichReasons = [
        'helius:wallet',
        tokenAccounts ? 'helius:token-accounts' : null,
        attributionHit?.normalized ? 'attribution:hit' : null,
        bitqueryHit?.normalized ? 'activity:hit' : null,
      ].filter(Boolean) as string[];

      return {
        query,
        extracted: address,
        family: 'solana',
        kind: 'wallet',
        mode: 'wallet',
        chainId: 'solana',
        chainName: 'Solana',
        confidence: 0.82,
        label: attribution?.entityLabel
          ? `${attribution.entityLabel} · Solana`
          : `Solana · wallet · ${balance.normalized.nativeBalance.toFixed(4)} SOL`,
        ambiguous: false,
        candidates: [
          {
            chainId: 'solana',
            chainName: 'Solana',
            hasCode: false,
            source: 'helius-balance',
          },
        ],
        reasons: [...reasons, ...enrichReasons],
        preview: buildWalletPreview({
          address,
          chainId: 'solana',
          chainName: 'Solana',
          confidence: 0.82,
          nativeBalance: balance.normalized.nativeBalance ?? nativeFromAttr,
          nativeSymbol: 'SOL',
          tokenCount: tokenAccounts?.count,
          attribution,
          sources: enrichReasons,
        }),
      };
    }

    return {
      query,
      extracted: address,
      family: 'solana',
      kind: 'unknown',
      mode: 'auto',
      chainId: 'solana',
      chainName: 'Solana',
      confidence: 0.5,
      label: `Solana address · type unresolved · ${short(address)}`,
      ambiguous: true,
      candidates: [],
      reasons: [...reasons, 'solana:unresolved'],
    };
  }

  private async classifyBitcoin(
    query: string,
    address: string,
    reasons: string[],
  ): Promise<TargetClassification> {
    const [chainSnap, attributionHit] = await Promise.all([
      this.bitcoin.getAddress(address).catch(() => null),
      this.breadcrumbs.getAttribution(address, 'bitcoin').catch(() => null),
    ]);

    const attribution = attributionFromBreadcrumbs(attributionHit?.normalized);
    const balanceFromAttr =
      attributionHit?.normalized?.balanceRaw != null &&
      attributionHit.normalized.decimals != null
        ? Number(attributionHit.normalized.balanceRaw) /
          10 ** attributionHit.normalized.decimals
        : undefined;

    const enrichReasons = [
      'shape:bitcoin',
      chainSnap?.normalized ? 'btc:balance' : null,
      attributionHit?.normalized ? 'attribution:hit' : null,
    ].filter(Boolean) as string[];

    return {
      query,
      extracted: address,
      family: 'bitcoin',
      kind: 'wallet',
      mode: 'wallet',
      chainId: 'bitcoin',
      chainName: 'Bitcoin',
      confidence: 0.85,
      label: attribution?.entityLabel
        ? `${attribution.entityLabel} · Bitcoin`
        : `Bitcoin wallet · ${short(address)}`,
      ambiguous: false,
      candidates: [
        {
          chainId: 'bitcoin',
          chainName: 'Bitcoin',
          hasCode: false,
          source: 'shape',
        },
      ],
      reasons: [...reasons, ...enrichReasons],
      preview: buildBitcoinPreview({
        address,
        confidence: 0.85,
        balanceBtc: chainSnap?.normalized?.balanceBtc ?? balanceFromAttr,
        txCount: chainSnap?.normalized?.txCount ?? attribution?.totalTxCount,
        attribution,
      }),
    };
  }

  private async enrichEvmWallet(
    address: string,
    chain: EvmChain,
  ): Promise<{
    nativeBalance?: number;
    nativeSymbol: string;
    tokenCount?: number;
    attribution?: WalletAttributionSnapshot;
    addressSecurity?: GoPlusAddressSnapshot;
    imageUrl?: string;
    sources: string[];
    reasons: string[];
  }> {
    const [balanceHex, txCountHex, attributionHit, securityHit, ensHit, holdingsHit] =
      await Promise.all([
        this.evmGetBalance(chain.rpc, address).catch(() => null),
        this.evmGetTransactionCount(chain.rpc, address).catch(() => null),
        this.breadcrumbs.getAttribution(address, chain.chainId).catch(() => null),
        this.goplus.getAddressSecurity(address, chain.goPlusId).catch(() => null),
        chain.chainId === 'ethereum'
          ? this.ens.resolveAddress(address).catch(() => null)
          : Promise.resolve(null),
        chain.chainId === 'ethereum'
          ? this.ethplorer.getTokenHoldingCount(address).catch(() => null)
          : Promise.resolve(null),
      ]);

    let attribution = attributionFromBreadcrumbs(attributionHit?.normalized);
    const ensName = ensHit?.normalized?.displayName || ensHit?.normalized?.name;
    if (ensName) {
      attribution = mergeAttribution(attribution, {
        ensOrDomain: ensName,
        entityLabel: attribution?.entityLabel,
        entityTags: attribution?.entityTags,
      });
      if (!attribution?.entityLabel) {
        attribution = {
          ...attribution,
          entityLabel: ensName,
          ensOrDomain: ensName,
        };
      }
    }

    if (attribution?.totalTxCount == null && txCountHex != null) {
      const outbound = Number(BigInt(txCountHex));
      if (Number.isFinite(outbound)) {
        attribution = {
          ...(attribution ?? {}),
          totalTxCount: outbound,
        };
      }
    }

    const balanceFromAttr =
      attributionHit?.normalized?.balanceRaw != null &&
      attributionHit.normalized.decimals != null
        ? Number(attributionHit.normalized.balanceRaw) /
          10 ** attributionHit.normalized.decimals
        : undefined;

    const nativeSymbol =
      chain.chainId === 'bsc'
        ? 'BNB'
        : chain.chainId === 'polygon'
          ? 'MATIC'
          : 'ETH';

    const nativeBalance =
      balanceHex != null ? Number(BigInt(balanceHex)) / 1e18 : balanceFromAttr;

    const reasons = [
      balanceHex != null ? 'evm:balance' : null,
      txCountHex != null ? 'evm:nonce' : null,
      attributionHit?.normalized ? 'attribution:hit' : null,
      securityHit?.normalized ? 'address-security:hit' : null,
      ensName ? 'ens:hit' : null,
      holdingsHit?.count != null ? 'holdings:hit' : null,
    ].filter(Boolean) as string[];

    return {
      nativeBalance,
      nativeSymbol,
      tokenCount: holdingsHit?.count ?? undefined,
      attribution,
      imageUrl: ensHit?.normalized?.avatarUrl,
      addressSecurity: securityHit?.normalized
        ? {
            phishingActivities: securityHit.normalized.phishingActivities,
            stealingAttack: securityHit.normalized.stealingAttack,
            blackmailActivities: securityHit.normalized.blackmailActivities,
            cybercrime: securityHit.normalized.cybercrime,
            moneyLaundering: securityHit.normalized.moneyLaundering,
            financialCrime: securityHit.normalized.financialCrime,
            darkwebTransactions: securityHit.normalized.darkwebTransactions,
            honeypotRelatedAddress: securityHit.normalized.honeypotRelatedAddress,
            blacklistDoubt: securityHit.normalized.blacklistDoubt,
            sanctioned: securityHit.normalized.sanctioned,
            mixer: securityHit.normalized.mixer,
            maliciousMiningActivities: securityHit.normalized.maliciousMiningActivities,
            gasAbuse: securityHit.normalized.gasAbuse,
            fakeKyc: securityHit.normalized.fakeKyc,
            numberOfMaliciousContractsCreated:
              securityHit.normalized.numberOfMaliciousContractsCreated,
          }
        : undefined,
      sources: reasons,
      reasons,
    };
  }

  private async evmGetBalance(rpc: string, address: string): Promise<string> {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [address, 'latest'],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as { result?: string; error?: { message: string } };
    if (json.error) throw new Error(json.error.message);
    if (!json.result) throw new Error('Missing balance');
    return json.result;
  }

  private async evmGetTransactionCount(rpc: string, address: string): Promise<string> {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getTransactionCount',
        params: [address, 'latest'],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as { result?: string; error?: { message: string } };
    if (json.error) throw new Error(json.error.message);
    if (!json.result) throw new Error('Missing nonce');
    return json.result;
  }

  private async evmGetCodeBytes(rpc: string, address: string): Promise<number> {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getCode',
        params: [address, 'latest'],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as { result?: string; error?: { message: string } };
    if (json.error) throw new Error(json.error.message);
    const code = (json.result ?? '0x').toLowerCase();
    if (code === '0x' || code === '0x0' || code.length <= 2) return 0;
    // hex string without 0x → bytes = (len-2)/2
    return Math.floor((code.length - 2) / 2);
  }

  private async evmHasCode(rpc: string, address: string): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getCode',
          params: [address, 'latest'],
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = (await response.json()) as { result?: string; error?: { message: string } };
      if (json.error) throw new Error(json.error.message);
      const code = (json.result ?? '0x').toLowerCase();
      // Empty code, or EIP-7702 delegation designator (still an EOA wallet)
      if (code === '0x' || code === '0x0' || code.length <= 2) return false;
      if (code.startsWith('0xef0100')) return false;
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  private async enrichTokenMarket(
    chainId: string,
    address: string,
    fallback?: DexMarket,
  ): Promise<{
    market?: DexMarket;
    audit?: DexToolsAuditSnapshot;
    sources: string[];
  }> {
    if (this.dextools.isConfigured()) {
      try {
        const snap = await this.dextools.getTokenSnapshot(chainId, address);
        return {
          market: {
            chainId,
            priceUsd: snap.priceUsd,
            change24h: snap.change24h,
            marketCap: snap.marketCap,
            liquidityUsd: snap.liquidityUsd,
            imageUrl: snap.logo,
            tokenName: snap.name,
            tokenSymbol: snap.symbol,
            holders: snap.holders,
            dextScore: snap.dextScore,
            source: 'dextools',
          },
          audit: snap.audit,
          sources: ['dextools'],
        };
      } catch (error) {
        this.logger.warn(
          `DexTools preview fallback: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }

    if (fallback) {
      return {
        market: { ...fallback, source: 'dexscreener' },
        sources: ['dexscreener'],
      };
    }

    return { sources: [] };
  }

  private async dexScreenerLookup(address: string): Promise<{
    candidates: ChainCandidate[];
    markets: DexMarket[];
  }> {
    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { candidates: [], markets: [] };
    const json = (await response.json()) as {
      pairs?: Array<{
        chainId?: string;
        priceUsd?: string;
        priceChange?: { h24?: number };
        marketCap?: number;
        fdv?: number;
        liquidity?: { usd?: number };
        volume?: { h24?: number };
        info?: { imageUrl?: string };
        baseToken?: { address?: string; name?: string; symbol?: string };
      }> | null;
    };
    const pairs = json.pairs ?? [];
    const byChain = new Map<string, ChainCandidate & { liq: number }>();
    const marketsByChain = new Map<string, DexMarket & { liq: number }>();

    for (const pair of pairs) {
      const chainId = pair.chainId;
      const tokenAddr = pair.baseToken?.address;
      if (!chainId || !tokenAddr) continue;

      const matches =
        chainId === 'solana'
          ? tokenAddr === address
          : tokenAddr.toLowerCase() === address.toLowerCase();
      if (!matches) continue;

      const liq = pair.liquidity?.usd ?? 0;
      const prev = byChain.get(chainId);
      if (!prev || prev.liq < liq) {
        byChain.set(chainId, {
          chainId,
          chainName: formatChainName(chainId),
          isToken: true,
          tokenName: pair.baseToken?.name,
          tokenSymbol: pair.baseToken?.symbol,
          source: 'dexscreener',
          liq,
        });
      }

      const prevMarket = marketsByChain.get(chainId);
      if (!prevMarket || prevMarket.liq < liq) {
        marketsByChain.set(chainId, {
          chainId,
          priceUsd: pair.priceUsd ? Number(pair.priceUsd) : undefined,
          change24h: pair.priceChange?.h24,
          marketCap: pair.marketCap,
          fdv: pair.fdv,
          liquidityUsd: pair.liquidity?.usd,
          volume24h: pair.volume?.h24,
          imageUrl: pair.info?.imageUrl,
          tokenName: pair.baseToken?.name,
          tokenSymbol: pair.baseToken?.symbol,
          liq,
        });
      }
    }

    return {
      candidates: [...byChain.values()].map(({ liq: _liq, ...rest }) => rest),
      markets: [...marketsByChain.values()].map(({ liq: _liq, ...rest }) => rest),
    };
  }
}

function short(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function scoreChainCandidate(candidate: ChainCandidate) {
  let score = CHAIN_RANK[candidate.chainId] ?? 8;
  if (candidate.isToken) score += 55;
  else if (candidate.hasCode) score += 12;
  // Prefer RPC/GoPlus over Dex-only long-tail hits
  if (candidate.source.includes('goplus') || candidate.source.includes('eth_getCode')) {
    score += 18;
  }
  if (candidate.source === 'dexscreener' && !(candidate.chainId in CHAIN_RANK)) {
    score -= 20;
  }
  return score;
}

function formatChainName(chainId: string) {
  const map: Record<string, string> = {
    ethereum: 'Ethereum',
    robinhood: 'Robinhood',
    base: 'Base',
    arbitrum: 'Arbitrum',
    bsc: 'BNB Chain',
    optimism: 'Optimism',
    polygon: 'Polygon',
    solana: 'Solana',
  };
  return map[chainId] ?? chainId;
}

function attributionFromBreadcrumbs(
  snap:
    | {
        entityLabel?: string;
        entityTags?: string[];
        ensOrDomain?: string;
        firstTransaction?: string;
        lastTransaction?: string;
        totalTxCount?: number;
      }
    | null
    | undefined,
): WalletAttributionSnapshot | undefined {
  if (!snap) return undefined;
  const hasSignal =
    Boolean(snap.entityLabel?.trim()) ||
    Boolean(snap.ensOrDomain?.trim()) ||
    Boolean(snap.firstTransaction) ||
    Boolean(snap.lastTransaction) ||
    snap.totalTxCount != null ||
    Boolean(snap.entityTags?.length);
  if (!hasSignal) return undefined;
  return {
    entityLabel: snap.entityLabel?.trim() || undefined,
    entityTags: snap.entityTags,
    ensOrDomain: snap.ensOrDomain?.trim() || undefined,
    firstTransaction: snap.firstTransaction,
    lastTransaction: snap.lastTransaction,
    totalTxCount: snap.totalTxCount,
  };
}

function flattenRecord(data: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 4) return;
    const record = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (out[key] == null && (value == null || typeof value !== 'object')) out[key] = value;
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) visit(value, depth + 1);
    }
  };
  visit(data, 0);
  return out;
}

function readNum(row: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = row[key];
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function readText(row: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function readFlag(row: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = row[key];
    if (value === true || value === 1 || value === '1' || value === 'yes' || value === 'true') {
      return true;
    }
    if (value === false || value === 0 || value === '0' || value === 'no' || value === 'false') {
      return false;
    }
  }
  return null;
}

function readTax(row: Record<string, unknown>, keys: string[]): number | undefined {
  const n = readNum(row, keys);
  if (n == null) return undefined;
  const pct = n > 0 && n < 1 ? n * 100 : n;
  return Math.round(pct * 100) / 100;
}

function flagToBit(value: boolean | null): '1' | '0' | undefined {
  if (value == null) return undefined;
  return value ? '1' : '0';
}

function firstFinite(...values: Array<number | undefined>): number | undefined {
  return values.find((value) => value != null && Number.isFinite(value));
}

function positive(value?: number | null): number | undefined {
  if (value == null || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

function saneUsd(value?: number): number | undefined {
  if (value == null || !Number.isFinite(value) || value < 0 || value > 1e15) return undefined;
  return value;
}

function saneChange(value?: number): number | undefined {
  if (value == null || !Number.isFinite(value) || Math.abs(value) > 100_000) return undefined;
  return value;
}

function mergeAttribution(
  primary?: WalletAttributionSnapshot,
  secondary?: WalletAttributionSnapshot,
): WalletAttributionSnapshot | undefined {
  if (!primary && !secondary) return undefined;
  return {
    entityLabel: primary?.entityLabel ?? secondary?.entityLabel,
    entityTags: primary?.entityTags?.length ? primary.entityTags : secondary?.entityTags,
    ensOrDomain: primary?.ensOrDomain ?? secondary?.ensOrDomain,
    firstTransaction: primary?.firstTransaction ?? secondary?.firstTransaction,
    lastTransaction: primary?.lastTransaction ?? secondary?.lastTransaction,
    totalTxCount: primary?.totalTxCount ?? secondary?.totalTxCount,
  };
}
