import { Injectable, Logger } from '@nestjs/common';

import { sanitizePayloadForModel, scrubVendorNames } from '../../common/provider-privacy';
import { CapabilityRouterService } from '../capabilities/capability-router.service';
import {
  EVM_USER_CHAIN_CHOICES,
  normalizeMoverChain,
  resolveRequiredChain,
} from '../capabilities/capability.types';
import { CoingeckoService } from '../providers/coingecko/coingecko.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { HeliusService } from '../providers/helius/helius.service';
import {
  NANSEN_BY_ID,
  nansenCatalogAsOpenAiTools,
  type NansenCallContext,
} from '../providers/nansen/nansen.catalog';
import { NansenGatewayService } from '../providers/nansen/nansen-gateway.service';
import {
  GMGN_BY_ID,
  gmgnCatalogAsOpenAiTools,
  type GmgnCallContext,
} from '../providers/gmgn/gmgn.catalog';
import { GmgnGatewayService } from '../providers/gmgn/gmgn-gateway.service';
import { SearchResolverService } from '../search-resolver/search-resolver.service';

export type AskToolDefinition = {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type AskThreadContext = {
  /** Latest user message — used to detect explicit chain hints (Robinhood, base, …). */
  lastUserText?: string;
  activeToken?: {
    address: string;
    chain: string;
    symbol?: string | null;
    name?: string | null;
  };
  activeWallet?: {
    address: string;
    chain: string;
  };
  activeTx?: {
    hash: string;
    chain: string;
  };
};

const NATIVE_ASK_TOOLS: AskToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'resolve_target',
      description:
        'Resolve a ticker, ENS name, or address to a blockchain entity (token, wallet, contract). Use when the user mentions a name or ambiguous target. If the result has requiresUserSelection=true, STOP — list the candidates (type + chain + symbol) and wait; never say it is an Ethereum wallet (or any chain/type) until the user picks. For unmarked 0x, same address can be a wallet on one chain and a token on another.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'User text: ticker, ENS, or address' },
          selectedAddress: {
            type: 'string',
            description: 'Exact address after the user chose a candidate',
          },
          selectedChain: {
            type: 'string',
            description:
              'Chain id after the user chose (ethereum, base, arbitrum, bsc, polygon, optimism, robinhood, solana, …). Required for unmarked 0x addresses.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'solana_wallet_overview',
      description:
        'Fetch Solana native SOL balance and SPL token account count for a wallet. Prefer this for raw Solana balances.',
      parameters: {
        type: 'object',
        properties: {
          address: { type: 'string', description: 'Solana wallet address' },
        },
        required: ['address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'token_security',
      description:
        'Token security scan (honeypot, taxes, mintable, etc.) for an EVM token. Use for scam/honeypot checks.',
      parameters: {
        type: 'object',
        properties: {
          chainId: {
            type: 'string',
            description: 'Numeric chain id, e.g. "1" ethereum, "56" bsc, "8453" base',
          },
          address: { type: 'string', description: 'Token contract address' },
        },
        required: ['chainId', 'address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'address_security',
      description: 'Address security / malicious activity flags for a wallet or contract.',
      parameters: {
        type: 'object',
        properties: {
          address: { type: 'string' },
          chainId: { type: 'string', description: 'Optional numeric chain id' },
        },
        required: ['address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'coin_market_lookup',
      description:
        'Look up a coin by name/ticker via CoinGecko and return a market snapshot. Always attribute CoinGecko in the answer.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Coin name or ticker, e.g. pepe or bitcoin' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'coingecko_solana_token_info',
      description:
        'Specko Long Tail: CoinGecko onchain token info for a Solana mint (name, GT score, holders, mint/freeze authority). Prefer for Solana mints. Attribute CoinGecko.',
      parameters: {
        type: 'object',
        properties: {
          address: { type: 'string', description: 'Solana token mint address' },
        },
        required: ['address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'coingecko_solana_trending_pools',
      description:
        'Specko Long Tail: live Solana trending pools from CoinGecko onchain. Attribute CoinGecko.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Max pools (default 10, max 25)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'coingecko_solana_megafilter',
      description:
        'Specko: screen Solana pools with CoinGecko megafilter (liquidity + volume + price change). Use for top gainers, trending screens, and long-tail discovery. Attribute CoinGecko.',
      parameters: {
        type: 'object',
        properties: {
          minReserveUsd: { type: 'number', description: 'Minimum pool reserve USD (default 5000)' },
          minVolumeUsd24h: { type: 'number', description: 'Minimum 24h volume USD (default 1000)' },
          sort: {
            type: 'string',
            description:
              'Sort key, e.g. h24_volume_usd_desc, h24_price_change_percentage_desc, pool_created_at_desc',
          },
          limit: { type: 'number', description: 'Max rows (default 15)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'coingecko_solana_token_price',
      description:
        'Specko Long Tail: CoinGecko onchain USD price + 24h change for a Solana mint. Attribute CoinGecko.',
      parameters: {
        type: 'object',
        properties: {
          address: { type: 'string', description: 'Solana token mint address' },
        },
        required: ['address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'token_top_holders',
      description:
        'Top holders board with automatic failover. For mean holding, top X% concentration, or mean buy, prefer sic_holder_analysis.',
      parameters: {
        type: 'object',
        properties: {
          tokenAddress: {
            type: 'string',
            description: 'Token contract address. Optional if thread has an activeToken.',
          },
          chain: {
            type: 'string',
            description:
              'Chain id: ethereum, base, bsc, solana, robinhood, … Default activeToken.chain or ethereum',
          },
          limit: {
            type: 'integer',
            description: 'Number of holders to return (1–50). Default 25.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_holder_analysis',
      description:
        'Holder analytics for a token: total holders, mean holding (tokens/USD/% of supply), top-N concentration, top X% of holders supply share, and mean/median buy USD over a lookback window. Use for "mean holding", "top 16% of holders", whale concentration. For average buy/sell, buy vs sell %, or custom-window volume prefer sic_token_window_stats. Prefer activeToken when set. Never invent stats — narrate returned fields only.',
      parameters: {
        type: 'object',
        properties: {
          tokenAddress: {
            type: 'string',
            description: 'Token contract. Optional if activeToken is set.',
          },
          chain: {
            type: 'string',
            description:
              'Chain id. Required for unmarked 0x unless activeToken.chain is set. Never invent ethereum.',
          },
          percentile: {
            type: 'number',
            description:
              'Optional holder percentile to highlight (e.g. 16 for "top 16% of holders").',
          },
          lookbackDays: {
            type: 'integer',
            description: 'Buy-flow window in days for mean/median buy. Default 7.',
          },
          limit: {
            type: 'integer',
            description: 'Max ranked holders to fetch (1–100). Default 50.',
          },
          includeBuyFlow: {
            type: 'boolean',
            description: 'Include mean/median buy stats. Default true.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_token_window_stats',
      description:
        'Windowed token trading stats computed by Specko: mean/median buy & sell USD, buy vs sell volume %, sampled volume, buyer/seller counts, plus provider spot volume for the nearest supported timeframe. Use for "average buy", "average sell", "% buy vs sell", "volume in last X hours/days", custom periods. Pass lookbackMinutes, lookbackHours, lookbackDays, or dateFrom/dateTo. Default recent = 7 days. Always narrate summary + window (requested vs effective) — never invent maths. Prefer activeToken when set.',
      parameters: {
        type: 'object',
        properties: {
          tokenAddress: {
            type: 'string',
            description: 'Token contract. Optional if activeToken is set.',
          },
          chain: {
            type: 'string',
            description:
              'Chain id. Required for unmarked 0x unless activeToken.chain is set. Never invent ethereum.',
          },
          lookbackMinutes: {
            type: 'integer',
            description: 'Custom lookback in minutes (mapped to provider-capable window).',
          },
          lookbackHours: {
            type: 'integer',
            description: 'Custom lookback in hours.',
          },
          lookbackDays: {
            type: 'integer',
            description: 'Lookback in days. Default 7 when no window is passed.',
          },
          dateFrom: {
            type: 'string',
            description: 'YYYY-MM-DD or ISO start (use with dateTo).',
          },
          dateTo: {
            type: 'string',
            description: 'YYYY-MM-DD or ISO end.',
          },
          limit: {
            type: 'integer',
            description: 'Max sampled board rows (1–50). Default 50.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_market_movers',
      description:
        'Top gainers/losers (pumping / dumping) for a chain. Supports robinhood, ethereum, solana, base, bsc, arbitrum, polygon, etc. Use for "what\'s pumping" / "top movers".',
      parameters: {
        type: 'object',
        properties: {
          chain: {
            type: 'string',
            description: 'Chain id, e.g. solana, ethereum, base, robinhood, bsc',
          },
          side: { type: 'string', enum: ['gainers', 'losers'] },
          limit: { type: 'number' },
        },
        required: ['chain'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_token_snapshot',
      description:
        'Token price/liquidity/audit snapshot for a contract. Use when token_info is thin or fails.',
      parameters: {
        type: 'object',
        properties: {
          chain: { type: 'string' },
          address: { type: 'string' },
        },
        required: ['chain', 'address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_token_dev_leads',
      description:
        'Investigative deployer / early-cluster leads for a token: contract creator when known, owner, scored candidate wallets with confidence and signals. Use for "who is the dev", "deployer", "dev wallet", "early cluster". Never treat results as a definitive developer identity — always present confidence and caveats. Prefer activeToken when set.',
      parameters: {
        type: 'object',
        properties: {
          tokenAddress: {
            type: 'string',
            description: 'Token contract. Optional if activeToken is set.',
          },
          chain: {
            type: 'string',
            description: 'Chain id. Default ethereum or activeToken.chain.',
          },
          limit: {
            type: 'integer',
            description: 'Max candidate wallets (3–12). Default 8.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_token_search',
      description:
        'Search tokens by name/ticker across Specko resolve feeds. Use when nansen_search returns nothing.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_market_overview',
      description:
        'Global crypto market overview (mcap, volume, BTC dominance, fear & greed).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_address_risk',
      description: 'Address risk and malicious-activity intel.',
      parameters: {
        type: 'object',
        properties: {
          chain: { type: 'string' },
          address: { type: 'string' },
        },
        required: ['chain', 'address'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_address_path',
      description: 'Find on-chain relationship path between 2+ addresses.',
      parameters: {
        type: 'object',
        properties: {
          chain: { type: 'string' },
          addresses: {
            type: 'array',
            items: { type: 'string' },
            description: 'At least two wallet/contract addresses',
          },
        },
        required: ['chain', 'addresses'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_social_buzz',
      description:
        'Social / InfoFi buzz for a topic or ticker (galaxy score, social volume, sentiment).',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string', description: 'Topic or ticker, e.g. bitcoin, solana, pepe' },
        },
        required: ['topic'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sic_open_chart',
      description:
        'Open the interactive token price chart in the Specko console UI. Use when the user asks to open, show, or view a chart for a token. Prefer activeToken when they say "this token" / "the chart".',
      parameters: {
        type: 'object',
        properties: {
          tokenAddress: {
            type: 'string',
            description: 'Token contract. Optional if activeToken is set.',
          },
          chain: {
            type: 'string',
            description: 'Chain id. Default ethereum or activeToken.chain.',
          },
          symbol: {
            type: 'string',
            description: 'Optional display symbol',
          },
        },
        required: [],
      },
    },
  },
];

/** Native Specko tools + full Nansen catalog + full GMGN market-data catalog */
export const ASK_TOOLS: AskToolDefinition[] = [
  ...NATIVE_ASK_TOOLS,
  ...(nansenCatalogAsOpenAiTools() as AskToolDefinition[]),
  ...(gmgnCatalogAsOpenAiTools() as AskToolDefinition[]),
];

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
};

const CHAIN_FROM_GOPLUS: Record<string, string> = {
  '1': 'ethereum',
  '56': 'bsc',
  '137': 'polygon',
  '42161': 'arbitrum',
  '10': 'optimism',
  '8453': 'base',
  '43114': 'avalanche',
};

function clipJson(value: unknown, max = 6000): string {
  const text = JSON.stringify(sanitizePayloadForModel(value));
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function chainRequiredResult(address?: string) {
  return {
    result: JSON.stringify({
      error: 'chain_required',
      requiresUserSelection: true,
      message:
        'This 0x address is chain-ambiguous. Ask which chain (ethereum, base, arbitrum, bsc, polygon, optimism, robinhood), then retry with chain set — or call resolve_target with selectedAddress + selectedChain. Never assume ethereum.',
      chainChoices: [...EVM_USER_CHAIN_CHOICES],
      address: address || undefined,
    }),
  };
}

/** Resolve chain for address-scoped tools; never invent ethereum for unmarked 0x. */
function pickChain(input: {
  args: Record<string, unknown>;
  address?: string | null;
  activeChain?: string | null;
  activeAddress?: string | null;
  userText?: string | null;
  trustChainArg?: boolean;
}): { ok: true; chain: string } | { ok: false; address?: string } {
  const resolved = resolveRequiredChain({
    chainArg: input.args.chain,
    chainIdArg: input.args.chainId ?? input.args.selectedChain,
    activeChain: input.activeChain,
    activeAddress: input.activeAddress,
    address: input.address,
    userText: input.userText,
    trustChainArg: input.trustChainArg,
  });
  if (!resolved.ok) return { ok: false, address: resolved.address };
  return { ok: true, chain: resolved.chain };
}

function toCallContext(thread?: AskThreadContext | null): NansenCallContext {
  return {
    activeToken: thread?.activeToken
      ? {
          address: thread.activeToken.address,
          chain: thread.activeToken.chain,
          symbol: thread.activeToken.symbol,
        }
      : undefined,
    activeWallet: thread?.activeWallet,
    activeTx: thread?.activeTx,
  };
}

function toGmgnCallContext(thread?: AskThreadContext | null): GmgnCallContext {
  return {
    activeToken: thread?.activeToken
      ? {
          address: thread.activeToken.address,
          chain: thread.activeToken.chain,
          symbol: thread.activeToken.symbol,
        }
      : undefined,
    activeWallet: thread?.activeWallet,
  };
}

@Injectable()
export class AskToolsService {
  private readonly logger = new Logger(AskToolsService.name);

  constructor(
    private readonly resolver: SearchResolverService,
    private readonly helius: HeliusService,
    private readonly goPlus: GoPlusService,
    private readonly coingecko: CoingeckoService,
    private readonly nansenGateway: NansenGatewayService,
    private readonly gmgnGateway: GmgnGatewayService,
    private readonly capabilities: CapabilityRouterService,
  ) {}

  async execute(
    name: string,
    argsJson: string,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    let args: Record<string, unknown> = {};
    try {
      args = argsJson?.trim() ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
    } catch {
      return { result: JSON.stringify({ error: 'Invalid tool arguments JSON' }) };
    }

    try {
      if (name.startsWith('nansen_') || NANSEN_BY_ID[name]) {
        return this.executeNansen(name, args, threadContext);
      }
      if (name.startsWith('gmgn_') || GMGN_BY_ID[name]) {
        return this.executeGmgn(name, args, threadContext);
      }

      switch (name) {
        case 'sic_open_chart': {
          const address = String(
            args.tokenAddress ?? args.token_address ?? threadContext?.activeToken?.address ?? '',
          ).trim();
          if (!address) {
            return {
              result: JSON.stringify({
                ok: false,
                error: 'tokenAddress required (or set activeToken first)',
              }),
            };
          }
          const picked = pickChain({
            args,
            address,
            activeChain: threadContext?.activeToken?.chain,
            activeAddress: threadContext?.activeToken?.address,
            userText: threadContext?.lastUserText,
          });
          if (!picked.ok) return chainRequiredResult(address);
          const chain = picked.chain;
          const symbol =
            (typeof args.symbol === 'string' && args.symbol.trim()
              ? args.symbol.trim()
              : threadContext?.activeToken?.symbol) ?? null;
          return {
            result: JSON.stringify({
              ok: true,
              action: 'open_chart',
              chain,
              address,
              symbol,
            }),
            contextPatch: {
              activeToken: {
                address,
                chain,
                symbol,
                name: threadContext?.activeToken?.name ?? null,
              },
            },
          };
        }
        case 'resolve_target': {
          const userText = threadContext?.lastUserText?.trim() ?? '';
          const query = String(args.query ?? '').trim() || userText;
          const selectedAddress = args.selectedAddress
            ? String(args.selectedAddress)
            : undefined;
          let selectedChain = args.selectedChain ? String(args.selectedChain) : undefined;
          if (!selectedChain) {
            const hinted = resolveRequiredChain({
              userText: `${userText} ${query}`.trim(),
              address: selectedAddress,
            });
            if (hinted.ok && hinted.source === 'hint') {
              selectedChain = hinted.chain;
            }
          }
          const resolution = await this.resolver.resolve({
            query,
            selectedAddress,
            selectedChain,
          });
          const entity = resolution.resolved;
          let contextPatch: AskThreadContext | undefined;
          if (entity?.address) {
            const chainId = normalizeMoverChain(entity.chainId || entity.chain || '');
            if (chainId && chainId !== 'unknown') {
              if (entity.type === 'token' || entity.type === 'contract') {
                contextPatch = {
                  activeToken: {
                    address: entity.address,
                    chain: chainId,
                    symbol: entity.symbol ?? null,
                    name: entity.name ?? null,
                  },
                };
              } else if (entity.type === 'wallet' || entity.type === 'ens') {
                contextPatch = {
                  activeWallet: {
                    address: entity.address,
                    chain: chainId,
                  },
                };
              } else if (entity.type === 'transaction') {
                contextPatch = {
                  activeTx: {
                    hash: entity.address,
                    chain: chainId,
                  },
                };
              }
            }
          }
          return { result: clipJson(resolution), contextPatch };
        }
        case 'solana_wallet_overview': {
          const address = String(args.address ?? '');
          const [balance, tokens] = await Promise.all([
            this.helius.getWalletBalances(address),
            this.helius.getTokenAccountCount(address).catch((error) => ({
              provider: 'helius' as const,
              count: -1,
              raw: { error: error instanceof Error ? error.message : 'token count failed' },
            })),
          ]);
          return {
            result: clipJson({
              balance: balance.normalized,
              tokenAccountCount: tokens.count,
            }),
            contextPatch: address
              ? { activeWallet: { address, chain: 'solana' } }
              : undefined,
          };
        }
        case 'token_security': {
          const chainRaw = String(args.chainId ?? '1');
          const chainId = GOPLUS_CHAIN[chainRaw.toLowerCase()] ?? chainRaw;
          const address = String(args.address ?? '');
          const result = await this.goPlus.getTokenSecurity(chainId, address);
          const chainName = CHAIN_FROM_GOPLUS[chainId] ?? chainRaw;
          return {
            result: clipJson({ provider: result.provider, normalized: result.normalized }),
            contextPatch: address
              ? {
                  activeToken: {
                    address,
                    chain: chainName,
                    symbol: result.normalized.tokenSymbol ?? null,
                    name: result.normalized.tokenName ?? null,
                  },
                }
              : undefined,
          };
        }
        case 'address_security': {
          const chainRaw = args.chainId ? String(args.chainId) : undefined;
          const chainId = chainRaw
            ? (GOPLUS_CHAIN[chainRaw.toLowerCase()] ?? chainRaw)
            : undefined;
          const result = await this.goPlus.getAddressSecurity(String(args.address ?? ''), chainId);
          const address = String(args.address ?? '');
          return {
            result: clipJson({ provider: result.provider, normalized: result.normalized }),
            contextPatch: address
              ? {
                  activeWallet: {
                    address,
                    chain: chainId ? (CHAIN_FROM_GOPLUS[chainId] ?? 'ethereum') : 'ethereum',
                  },
                }
              : undefined,
          };
        }
        case 'coin_market_lookup': {
          const query = String(args.query ?? '').trim();
          const search = await this.coingecko.searchCoins(query);
          const top = (search.normalized ?? []).slice(0, 5);
          const first = top[0];
          let detail: unknown = null;
          if (first?.id) {
            try {
              const full = await this.coingecko.getCoinDetail(first.id);
              detail = full.normalized ?? full.raw;
            } catch (error) {
              detail = { error: error instanceof Error ? error.message : 'detail failed' };
            }
          }
          return {
            result: clipJson({
              attribution: 'CoinGecko',
              matches: top,
              detail,
            }),
          };
        }
        case 'coingecko_solana_token_info': {
          const address = String(
            args.address ?? threadContext?.activeToken?.address ?? '',
          ).trim();
          if (!address) {
            return { result: JSON.stringify({ error: 'address required', attribution: 'CoinGecko' }) };
          }
          const info = await this.coingecko.getSolanaTokenInfo(address);
          const price = await this.coingecko.getSolanaTokenPrice(address);
          return {
            result: clipJson({
              attribution: 'CoinGecko',
              token: info.normalized,
              price: price.normalized,
              note: 'Data from CoinGecko onchain API',
            }),
            contextPatch:
              info.normalized?.address
                ? {
                    activeToken: {
                      address: info.normalized.address,
                      chain: 'solana',
                      symbol: info.normalized.symbol ?? null,
                      name: info.normalized.name ?? null,
                    },
                  }
                : undefined,
          };
        }
        case 'coingecko_solana_trending_pools': {
          const limit = typeof args.limit === 'number' ? args.limit : 10;
          const pools = await this.coingecko.getSolanaTrendingPools(limit);
          return {
            result: clipJson({
              attribution: 'CoinGecko',
              network: 'solana',
              pools: pools.normalized,
              note: 'Trending Solana pools from CoinGecko',
            }),
          };
        }
        case 'coingecko_solana_megafilter': {
          const pools = await this.coingecko.getSolanaMegafilter({
            minReserveUsd:
              typeof args.minReserveUsd === 'number' ? args.minReserveUsd : undefined,
            minVolumeUsd24h:
              typeof args.minVolumeUsd24h === 'number' ? args.minVolumeUsd24h : undefined,
            sort: typeof args.sort === 'string' ? args.sort : undefined,
            limit: typeof args.limit === 'number' ? args.limit : undefined,
          });
          return {
            result: clipJson({
              attribution: 'CoinGecko',
              network: 'solana',
              pools: pools.normalized,
              note: 'Solana megafilter (CoinGecko) — Specko screener',
            }),
          };
        }
        case 'coingecko_solana_token_price': {
          const address = String(
            args.address ?? threadContext?.activeToken?.address ?? '',
          ).trim();
          if (!address) {
            return { result: JSON.stringify({ error: 'address required', attribution: 'CoinGecko' }) };
          }
          const price = await this.coingecko.getSolanaTokenPrice(address);
          return {
            result: clipJson({
              attribution: 'CoinGecko',
              price: price.normalized,
            }),
          };
        }
        case 'token_top_holders':
          return this.tokenTopHolders(args, threadContext);
        case 'sic_holder_analysis':
          return this.holderAnalysis(args, threadContext);
        case 'sic_token_window_stats':
          return this.tokenWindowStats(args, threadContext);
        case 'sic_market_movers': {
          // Movers need a chain but are not address-scoped — default ethereum only when unset
          const moversHint = resolveRequiredChain({
            chainArg: args.chain,
            userText: threadContext?.lastUserText,
            trustChainArg: true,
          });
          const chain = moversHint.ok ? moversHint.chain : 'ethereum';
          const side = args.side === 'losers' ? 'losers' : 'gainers';
          const limit = typeof args.limit === 'number' ? args.limit : 15;

          // Solana movers: CoinGecko Pro megafilter is primary for Specko.
          if (
            this.coingecko.isConfigured() &&
            (chain === 'solana' || chain === 'sol')
          ) {
            const pools = await this.coingecko.getSolanaMegafilter({
              sort:
                side === 'losers'
                  ? 'h24_price_change_percentage_asc'
                  : 'h24_price_change_percentage_desc',
              limit,
            });
            return {
              result: clipJson({
                attribution: 'CoinGecko',
                chain: 'solana',
                side,
                items: pools.normalized.map((row) => ({
                  chain: 'solana',
                  address: row.baseTokenAddress,
                  symbol: row.baseTokenSymbol,
                  name: row.name,
                  priceUsd: row.priceUsd,
                  priceChangePct24h: row.priceChangePct24h,
                  volumeUsd24h: row.volumeUsd24h,
                  liquidityUsd: row.reserveUsd,
                })),
                note: 'Solana movers via CoinGecko megafilter',
              }),
            };
          }

          const result = await this.capabilities.tokenMovers({
            chain,
            side,
            limit,
          });
          return { result: clipJson(result, 12_000) };
        }
        case 'sic_token_snapshot': {
          const address = String(
            args.address ?? args.tokenAddress ?? threadContext?.activeToken?.address ?? '',
          ).trim();
          if (!address) {
            return { result: JSON.stringify({ error: 'address required' }) };
          }
          const picked = pickChain({
            args,
            address,
            activeChain: threadContext?.activeToken?.chain,
            activeAddress: threadContext?.activeToken?.address,
            userText: threadContext?.lastUserText,
          });
          if (!picked.ok) return chainRequiredResult(address);
          const chain = picked.chain;
          const result = await this.capabilities.tokenSnapshot({ chain, address });
          return {
            result: clipJson(result),
            contextPatch: result.ok
              ? {
                  activeToken: {
                    address,
                    chain,
                    symbol: threadContext?.activeToken?.symbol ?? null,
                    name: threadContext?.activeToken?.name ?? null,
                  },
                }
              : undefined,
          };
        }
        case 'sic_token_dev_leads': {
          const active = threadContext?.activeToken;
          const address = String(
            args.tokenAddress ?? args.address ?? active?.address ?? '',
          ).trim();
          if (!address) {
            return {
              result: JSON.stringify({
                error:
                  'tokenAddress is required (or set an active token via resolve_target first)',
              }),
            };
          }
          const picked = pickChain({
            args,
            address,
            activeChain: active?.chain,
            activeAddress: active?.address,
            userText: threadContext?.lastUserText,
          });
          if (!picked.ok) return chainRequiredResult(address);
          const chain = picked.chain;
          const result = await this.capabilities.tokenDevLeads({
            chain,
            address,
            limit: typeof args.limit === 'number' ? args.limit : undefined,
          });
          return {
            result: clipJson(result, 12_000),
            contextPatch: result.ok
              ? {
                  activeToken: {
                    address,
                    chain,
                    symbol: active?.symbol ?? null,
                    name: active?.name ?? null,
                  },
                }
              : undefined,
          };
        }
        case 'sic_token_search': {
          const result = await this.capabilities.tokenSearch({
            query: String(args.query ?? ''),
          });
          return { result: clipJson(result) };
        }
        case 'sic_market_overview': {
          const result = await this.capabilities.marketOverview();
          return { result: clipJson(result) };
        }
        case 'sic_address_risk': {
          const address = String(
            args.address ?? threadContext?.activeWallet?.address ?? '',
          ).trim();
          if (!address) {
            return { result: JSON.stringify({ error: 'address required' }) };
          }
          const picked = pickChain({
            args,
            address,
            activeChain: threadContext?.activeWallet?.chain,
            activeAddress: threadContext?.activeWallet?.address,
            userText: threadContext?.lastUserText,
          });
          if (!picked.ok) return chainRequiredResult(address);
          const chain = picked.chain;
          const result = await this.capabilities.addressRisk({ chain, address });
          return {
            result: clipJson(result),
            contextPatch: {
              activeWallet: { address, chain },
            },
          };
        }
        case 'sic_address_path': {
          const addresses = Array.isArray(args.addresses)
            ? args.addresses.map((a) => String(a))
            : [];
          const sample = addresses[0] ?? '';
          const picked = pickChain({
            args,
            address: sample,
            userText: threadContext?.lastUserText,
          });
          if (!picked.ok) return chainRequiredResult(sample || undefined);
          const result = await this.capabilities.addressPath({
            chain: picked.chain,
            addresses,
          });
          return { result: clipJson(result) };
        }
        case 'sic_social_buzz': {
          const result = await this.capabilities.socialBuzz({
            topic: String(args.topic ?? ''),
          });
          return { result: clipJson(result) };
        }
        default:
          return { result: JSON.stringify({ error: `Unknown tool: ${name}` }) };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Tool failed';
      this.logger.warn(`Tool ${name} failed: ${message}`);
      return { result: JSON.stringify({ error: message }) };
    }
  }

  private async executeNansen(
    name: string,
    args: Record<string, unknown>,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    const cap = NANSEN_BY_ID[name];
    if (!cap) {
      return { result: JSON.stringify({ error: `Unknown intel tool: ${name}` }) };
    }

    let callArgs = args;
    if (cap.memoryFromArgs === 'token' || cap.memoryFromArgs === 'wallet') {
      const address =
        cap.memoryFromArgs === 'token'
          ? String(
              args.tokenAddress ??
                args.token_address ??
                threadContext?.activeToken?.address ??
                '',
            ).trim()
          : String(
              args.walletAddress ?? args.address ?? threadContext?.activeWallet?.address ?? '',
            ).trim();
      const picked = pickChain({
        args,
        address,
        activeChain:
          cap.memoryFromArgs === 'token'
            ? threadContext?.activeToken?.chain
            : threadContext?.activeWallet?.chain,
        activeAddress:
          cap.memoryFromArgs === 'token'
            ? threadContext?.activeToken?.address
            : threadContext?.activeWallet?.address,
        userText: threadContext?.lastUserText,
      });
      if (!picked.ok) return chainRequiredResult(address || undefined);
      callArgs = { ...args, chain: picked.chain };
    }

    const result = await this.nansenGateway.call(name, callArgs, toCallContext(threadContext));
    const payload = {
      provider: 'sic',
      capability: name,
      ok: result.ok,
      status: result.status,
      error: result.error ? scrubVendorNames(result.error) : result.error,
      clipped: result.clipped,
      dateRange: result.dateRange,
      data: result.data,
    };

    if (!result.ok) {
      return { result: clipJson(payload, 8000) };
    }

    const contextPatch = this.memoryPatchFromNansen(
      cap.memoryFromArgs,
      callArgs,
      threadContext,
    );
    return { result: clipJson(payload, 12_000), contextPatch };
  }

  private async executeGmgn(
    name: string,
    args: Record<string, unknown>,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    const cap = GMGN_BY_ID[name];
    if (!cap) {
      return { result: JSON.stringify({ error: `Unknown market tool: ${name}` }) };
    }

    let callArgs = args;
    if (cap.memoryFromArgs === 'token' || cap.memoryFromArgs === 'wallet') {
      const address =
        cap.memoryFromArgs === 'token'
          ? String(
              args.tokenAddress ??
                args.token_address ??
                args.address ??
                threadContext?.activeToken?.address ??
                '',
            ).trim()
          : String(
              args.walletAddress ??
                args.wallet_address ??
                args.wallet ??
                args.address ??
                threadContext?.activeWallet?.address ??
                '',
            ).trim();
      const picked = pickChain({
        args,
        address,
        activeChain:
          cap.memoryFromArgs === 'token'
            ? threadContext?.activeToken?.chain
            : threadContext?.activeWallet?.chain,
        activeAddress:
          cap.memoryFromArgs === 'token'
            ? threadContext?.activeToken?.address
            : threadContext?.activeWallet?.address,
        userText: threadContext?.lastUserText,
      });
      if (!picked.ok) return chainRequiredResult(address || undefined);
      callArgs = { ...args, chain: picked.chain };
    }

    const result = await this.gmgnGateway.call(
      name,
      callArgs,
      toGmgnCallContext(threadContext),
    );
    const payload = {
      provider: 'sic',
      capability: name,
      ok: result.ok,
      status: result.status,
      error: result.error ? scrubVendorNames(result.error) : result.error,
      clipped: result.clipped,
      data: result.data,
    };

    if (!result.ok) {
      return { result: clipJson(payload, 8000) };
    }

    const contextPatch = this.memoryPatchFromNansen(
      cap.memoryFromArgs,
      callArgs,
      threadContext,
    );
    return { result: clipJson(payload, 12_000), contextPatch };
  }

  private memoryPatchFromNansen(
    kind: 'token' | 'wallet' | 'tx' | undefined,
    args: Record<string, unknown>,
    thread?: AskThreadContext | null,
  ): AskThreadContext | undefined {
    if (!kind) return undefined;

    if (kind === 'token') {
      const address = String(
        args.tokenAddress ?? args.token_address ?? thread?.activeToken?.address ?? '',
      ).trim();
      const chain = String(args.chain ?? args.chainId ?? thread?.activeToken?.chain ?? '')
        .trim()
        .toLowerCase();
      if (!address || !chain) return undefined;
      return {
        activeToken: {
          address,
          chain,
          symbol: thread?.activeToken?.symbol ?? null,
          name: thread?.activeToken?.name ?? null,
        },
      };
    }

    if (kind === 'wallet') {
      const address = String(
        args.walletAddress ?? args.address ?? thread?.activeWallet?.address ?? '',
      ).trim();
      const chain = String(args.chain ?? thread?.activeWallet?.chain ?? '')
        .trim()
        .toLowerCase();
      if (!address || !chain) return undefined;
      return { activeWallet: { address, chain } };
    }

    if (kind === 'tx') {
      const hash = String(args.hash ?? args.txHash ?? thread?.activeTx?.hash ?? '').trim();
      const chain = String(args.chain ?? thread?.activeTx?.chain ?? '')
        .trim()
        .toLowerCase();
      if (!hash || !chain) return undefined;
      return { activeTx: { hash, chain } };
    }

    return undefined;
  }

  private async tokenTopHolders(
    args: Record<string, unknown>,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    const active = threadContext?.activeToken;
    const tokenAddress = String(args.tokenAddress ?? active?.address ?? '').trim();
    if (!tokenAddress) {
      return {
        result: JSON.stringify({
          error:
            'tokenAddress is required (or set an active token via resolve_target / token_security first)',
        }),
      };
    }
    const picked = pickChain({
      args,
      address: tokenAddress,
      activeChain: active?.chain,
      activeAddress: active?.address,
      userText: threadContext?.lastUserText,
    });
    if (!picked.ok) return chainRequiredResult(tokenAddress);
    const chain = picked.chain;
    const limit = Math.min(Math.max(Number(args.limit ?? 25) || 25, 1), 50);

    const result = await this.capabilities.tokenHolders({
      chain,
      address: tokenAddress,
      limit,
    });

    return {
      result: clipJson({ ...result, chain, tokenAddress }, 12_000),
      contextPatch: result.ok
        ? {
            activeToken: {
              address: tokenAddress,
              chain,
              symbol: active?.symbol ?? null,
              name: active?.name ?? null,
            },
          }
        : undefined,
    };
  }

  private async holderAnalysis(
    args: Record<string, unknown>,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    const active = threadContext?.activeToken;
    const tokenAddress = String(
      args.tokenAddress ?? args.address ?? active?.address ?? '',
    ).trim();

    if (!tokenAddress) {
      return {
        result: JSON.stringify({
          error:
            'tokenAddress is required (or set an active token via resolve_target first)',
        }),
      };
    }

    const picked = pickChain({
      args,
      address: tokenAddress,
      activeChain: active?.chain,
      activeAddress: active?.address,
      userText: threadContext?.lastUserText,
    });
    if (!picked.ok) return chainRequiredResult(tokenAddress);
    const chain = picked.chain;

    const result = await this.capabilities.tokenHolderAnalysis({
      chain,
      address: tokenAddress,
      limit: typeof args.limit === 'number' ? args.limit : undefined,
      percentile: typeof args.percentile === 'number' ? args.percentile : undefined,
      lookbackDays: typeof args.lookbackDays === 'number' ? args.lookbackDays : undefined,
      includeBuyFlow: args.includeBuyFlow !== false,
    });

    return {
      result: clipJson(result, 14_000),
      contextPatch: result.ok
        ? {
            activeToken: {
              address: tokenAddress,
              chain,
              symbol: active?.symbol ?? null,
              name: active?.name ?? null,
            },
          }
        : undefined,
    };
  }

  private async tokenWindowStats(
    args: Record<string, unknown>,
    threadContext?: AskThreadContext | null,
  ): Promise<{ result: string; contextPatch?: AskThreadContext }> {
    const active = threadContext?.activeToken;
    const tokenAddress = String(
      args.tokenAddress ?? args.address ?? active?.address ?? '',
    ).trim();

    if (!tokenAddress) {
      return {
        result: JSON.stringify({
          error:
            'tokenAddress is required (or set an active token via resolve_target first)',
        }),
      };
    }

    const picked = pickChain({
      args,
      address: tokenAddress,
      activeChain: active?.chain,
      activeAddress: active?.address,
      userText: threadContext?.lastUserText,
    });
    if (!picked.ok) return chainRequiredResult(tokenAddress);
    const chain = picked.chain;

    const result = await this.capabilities.tokenWindowStats({
      chain,
      address: tokenAddress,
      lookbackMinutes:
        typeof args.lookbackMinutes === 'number' ? args.lookbackMinutes : undefined,
      lookbackHours: typeof args.lookbackHours === 'number' ? args.lookbackHours : undefined,
      lookbackDays: typeof args.lookbackDays === 'number' ? args.lookbackDays : undefined,
      dateFrom: typeof args.dateFrom === 'string' ? args.dateFrom : undefined,
      dateTo: typeof args.dateTo === 'string' ? args.dateTo : undefined,
      limit: typeof args.limit === 'number' ? args.limit : undefined,
    });

    return {
      result: clipJson(result, 14_000),
      contextPatch: result.ok
        ? {
            activeToken: {
              address: tokenAddress,
              chain,
              symbol: active?.symbol ?? null,
              name: active?.name ?? null,
            },
          }
        : undefined,
    };
  }
}
