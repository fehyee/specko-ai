import { Logger } from '@nestjs/common';
import { Contract, JsonRpcProvider } from 'ethers';

export type DiscoveredErc20 = {
  address: string;
  symbol?: string;
  name?: string;
  decimals?: number;
  uiAmount: number;
  logo?: string;
};

const logger = new Logger('EvmTokenDiscovery');

function blockscoutBaseUrl(chain: string): string | null {
  const c = chain.toLowerCase();
  if (c === 'eth' || c === 'ethereum') {
    return (process.env.ETH_BLOCKSCOUT_API_URL?.trim() || 'https://eth.blockscout.com').replace(
      /\/$/,
      '',
    );
  }
  if (c === 'bsc') {
    return (process.env.BSC_BLOCKSCOUT_API_URL?.trim() || 'https://bsc.blockscout.com').replace(
      /\/$/,
      '',
    );
  }
  if (c === 'robinhood') {
    return (
      process.env.ROBINHOOD_BLOCKSCOUT_API_URL?.trim() || 'https://robinhoodchain.blockscout.com'
    ).replace(/\/$/, '');
  }
  return null;
}

function alchemyRpcUrl(chain: string): string | null {
  const key = process.env.ALCHEMY_API_KEY?.trim();
  if (!key) return null;
  const c = chain.toLowerCase();
  if (c === 'eth' || c === 'ethereum') return `https://eth-mainnet.g.alchemy.com/v2/${key}`;
  if (c === 'bsc') return `https://bnb-mainnet.g.alchemy.com/v2/${key}`;
  if (c === 'robinhood') return `https://robinhood-mainnet.g.alchemy.com/v2/${key}`;
  if (c === 'base') return `https://base-mainnet.g.alchemy.com/v2/${key}`;
  return null;
}

/** Public / env RPC for on-chain ERC-20 reads (Blockscout is often Cloudflare-blocked). */
function publicRpcUrl(chain: string): string | null {
  const alchemy = alchemyRpcUrl(chain);
  if (alchemy) return alchemy;
  const c = chain.toLowerCase();
  if (c === 'eth' || c === 'ethereum') {
    return process.env.ETH_RPC_URL?.trim() || 'https://ethereum.publicnode.com';
  }
  if (c === 'bsc') {
    return process.env.BSC_RPC_URL?.trim() || 'https://bsc-dataseed.binance.org';
  }
  if (c === 'robinhood') {
    return process.env.ROBINHOOD_RPC_URL?.trim() || 'https://rpc.mainnet.chain.robinhood.com';
  }
  if (c === 'base') {
    return process.env.BASE_RPC_URL?.trim() || 'https://mainnet.base.org';
  }
  return null;
}

function cleanTokenText(value: unknown, fallback: string): string {
  const raw = typeof value === 'string' ? value : value != null ? String(value) : '';
  const cleaned = raw.replace(/\0/g, '').trim();
  return cleaned || fallback;
}

async function fetchErc20TokenMetaViaRpc(
  chain: string,
  address: string,
): Promise<{ address: string; symbol: string; name: string; decimals: number } | null> {
  const rpc = publicRpcUrl(chain);
  if (!rpc) return null;

  try {
    if (rpc.includes('alchemy.com')) {
      const meta = await alchemyRpc<{
        decimals?: number;
        logo?: string;
        name?: string;
        symbol?: string;
      }>(rpc, 'alchemy_getTokenMetadata', [address]);
      if (meta && (meta.symbol || meta.name || meta.decimals != null)) {
        const decimals = meta.decimals != null ? Number(meta.decimals) : 18;
        const symbol = cleanTokenText(meta.symbol, 'TOKEN');
        return {
          address: address.toLowerCase(),
          symbol,
          name: cleanTokenText(meta.name, symbol),
          decimals: Number.isFinite(decimals) ? decimals : 18,
        };
      }
    }

    const provider = new JsonRpcProvider(rpc, undefined, { staticNetwork: true });
    const code = await provider.getCode(address);
    if (!code || code === '0x' || code === '0x0') return null;

    const read = new Contract(
      address,
      [
        'function decimals() view returns (uint8)',
        'function symbol() view returns (string)',
        'function name() view returns (string)',
      ],
      provider,
    );
    const bytes32Read = new Contract(
      address,
      [
        'function symbol() view returns (bytes32)',
        'function name() view returns (bytes32)',
      ],
      provider,
    );

    const decimalsRaw = await read.decimals().catch(() => 18);
    const decimals = Number(decimalsRaw);
    let symbol = await read
      .symbol()
      .then((v: unknown) => cleanTokenText(v, ''))
      .catch(() => '');
    if (!symbol) {
      symbol = await bytes32Read
        .symbol()
        .then((v: unknown) => cleanTokenText(v, 'TOKEN'))
        .catch(() => 'TOKEN');
    }
    let name = await read
      .name()
      .then((v: unknown) => cleanTokenText(v, ''))
      .catch(() => '');
    if (!name) {
      name = await bytes32Read
        .name()
        .then((v: unknown) => cleanTokenText(v, symbol))
        .catch(() => symbol);
    }

    return {
      address: address.toLowerCase(),
      symbol: symbol || 'TOKEN',
      name: name || symbol || 'Token',
      decimals: Number.isFinite(decimals) ? decimals : 18,
    };
  } catch (err) {
    logger.warn(
      `RPC token meta failed (${chain}): ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

export function rawAmountToUiNumber(raw: string, decimals: number): number {
  try {
    const cleaned = raw.startsWith('0x') || raw.startsWith('0X') ? BigInt(raw) : BigInt(raw);
    if (cleaned === 0n) return 0;
    const dec = Math.max(0, Math.min(36, decimals));
    const base = 10n ** BigInt(dec);
    const whole = cleaned / base;
    const frac = cleaned % base;
    return Number(whole) + Number(frac) / Number(base);
  } catch {
    return 0;
  }
}

async function listBlockscoutErc20(chain: string, owner: string): Promise<DiscoveredErc20[] | null> {
  const base = blockscoutBaseUrl(chain);
  if (!base) return null;
  const out: DiscoveredErc20[] = [];
  let nextQs: string | null = '?type=ERC-20';

  for (let page = 0; page < 15 && nextQs; page += 1) {
    const url = `${base}/api/v2/addresses/${owner}/tokens${nextQs}`;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        logger.warn(`Blockscout tokens ${res.status} ${chain}`);
        return page === 0 ? null : out;
      }
      const body = (await res.json()) as {
        items?: Array<Record<string, unknown>>;
        next_page_params?: Record<string, unknown> | null;
      };
      for (const item of body.items ?? []) {
        const token = item.token as
          | {
              address_hash?: string;
              address?: string;
              symbol?: string;
              name?: string;
              decimals?: string | number;
              icon_url?: string;
              type?: string;
            }
          | undefined;
        const address = token?.address_hash || token?.address || String(item.token_address ?? '');
        if (!address.startsWith('0x')) continue;
        const tokenType = String(token?.type ?? item.token_type ?? '');
        if (tokenType && /nft|erc-721|erc-1155/i.test(tokenType)) continue;
        const decimals =
          token?.decimals != null && token.decimals !== ''
            ? Number(token.decimals)
            : item.token_decimals != null
              ? Number(item.token_decimals)
              : 18;
        const raw = String(item.value ?? item.token_id ?? '0');
        const uiAmount = rawAmountToUiNumber(raw, Number.isFinite(decimals) ? decimals : 18);
        if (!(uiAmount > 0)) continue;
        out.push({
          address: address.toLowerCase(),
          symbol: token?.symbol || undefined,
          name: token?.name || undefined,
          decimals: Number.isFinite(decimals) ? decimals : 18,
          uiAmount,
          logo: token?.icon_url || undefined,
        });
      }
      const next = body.next_page_params;
      if (!next || typeof next !== 'object') {
        nextQs = null;
      } else {
        const qs = new URLSearchParams({ type: 'ERC-20' });
        for (const [k, v] of Object.entries(next)) {
          if (v != null) qs.set(k, String(v));
        }
        nextQs = `?${qs.toString()}`;
      }
    } catch (err) {
      logger.warn(`Blockscout tokens failed: ${err instanceof Error ? err.message : String(err)}`);
      return page === 0 ? null : out;
    }
  }

  return out;
}

type AlchemyTokenBalance = { contractAddress?: string; tokenBalance?: string | null; error?: string };

async function alchemyRpc<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T; error?: { message?: string } };
    if (json.error) {
      logger.warn(`Alchemy ${method}: ${json.error.message ?? 'error'}`);
      return null;
    }
    return json.result ?? null;
  } catch (err) {
    logger.warn(`Alchemy ${method} failed: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

async function listAlchemyErc20(chain: string, owner: string): Promise<DiscoveredErc20[] | null> {
  const rpcUrl = alchemyRpcUrl(chain);
  if (!rpcUrl) return null;
  const pending: Array<{ address: string; raw: string }> = [];
  let pageKey: string | undefined;

  for (let page = 0; page < 10; page += 1) {
    const params: unknown[] = pageKey ? [owner, 'erc20', { pageKey }] : [owner, 'erc20'];
    const result = await alchemyRpc<{ tokenBalances?: AlchemyTokenBalance[]; pageKey?: string }>(
      rpcUrl,
      'alchemy_getTokenBalances',
      params,
    );
    if (!result) return page === 0 ? null : await attachAlchemyMetadata(rpcUrl, pending);
    for (const row of result.tokenBalances ?? []) {
      const address = row.contractAddress;
      const raw = row.tokenBalance;
      if (!address || !raw || row.error) continue;
      if (raw === '0x' || raw === '0x0' || /^0x0+$/i.test(raw)) continue;
      pending.push({ address: address.toLowerCase(), raw });
    }
    pageKey = result.pageKey;
    if (!pageKey) break;
  }

  return attachAlchemyMetadata(rpcUrl, pending);
}

async function attachAlchemyMetadata(
  rpcUrl: string,
  pending: Array<{ address: string; raw: string }>,
): Promise<DiscoveredErc20[]> {
  const out: DiscoveredErc20[] = [];
  const chunk = 12;
  for (let i = 0; i < pending.length; i += chunk) {
    const slice = pending.slice(i, i + chunk);
    const metas = await Promise.all(
      slice.map((row) =>
        alchemyRpc<{ decimals?: number; logo?: string; name?: string; symbol?: string }>(
          rpcUrl,
          'alchemy_getTokenMetadata',
          [row.address],
        ),
      ),
    );
    for (let j = 0; j < slice.length; j += 1) {
      const row = slice[j];
      const meta = metas[j];
      const decimals = meta?.decimals != null ? Number(meta.decimals) : 18;
      const uiAmount = rawAmountToUiNumber(row.raw, Number.isFinite(decimals) ? decimals : 18);
      if (!(uiAmount > 0)) continue;
      out.push({
        address: row.address,
        symbol: meta?.symbol || undefined,
        name: meta?.name || undefined,
        decimals: Number.isFinite(decimals) ? decimals : 18,
        uiAmount,
        logo: meta?.logo || undefined,
      });
    }
  }
  return out;
}

/**
 * Resolve a single ERC-20 contract for swap token paste.
 * Blockscout first (when not Cloudflare-blocked), then Alchemy / public RPC eth_call.
 * Robinhood explorer is often 403 to servers, so RPC is required for arbitrary CAs.
 */
export async function fetchErc20TokenMeta(
  chain: string,
  contract: string,
): Promise<{ address: string; symbol: string; name: string; decimals: number } | null> {
  const address = contract.trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return null;
  const base = blockscoutBaseUrl(chain);

  if (base) {
    try {
      const v2 = await fetch(`${base}/api/v2/tokens/${address}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (v2.ok) {
        const contentType = v2.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const body = (await v2.json()) as {
            address_hash?: string;
            address?: string;
            symbol?: string;
            name?: string;
            decimals?: string | number | null;
          };
          const decimals =
            body.decimals != null && body.decimals !== '' ? Number(body.decimals) : 18;
          return {
            address: (body.address_hash || body.address || address).toLowerCase(),
            symbol: body.symbol?.trim() || 'TOKEN',
            name: body.name?.trim() || body.symbol?.trim() || 'Token',
            decimals: Number.isFinite(decimals) ? decimals : 18,
          };
        }
      }

      const qs = new URLSearchParams({
        module: 'token',
        action: 'getToken',
        contractaddress: address,
      });
      const v1 = await fetch(`${base}/api?${qs}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (v1.ok) {
        const contentType = v1.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const body = (await v1.json()) as {
            status?: string;
            result?: {
              contractAddress?: string;
              symbol?: string;
              name?: string;
              decimals?: string | number;
            };
          };
          if (body.status === '1' && body.result) {
            const decimals =
              body.result.decimals != null && body.result.decimals !== ''
                ? Number(body.result.decimals)
                : 18;
            return {
              address: (body.result.contractAddress || address).toLowerCase(),
              symbol: body.result.symbol?.trim() || 'TOKEN',
              name: body.result.name?.trim() || body.result.symbol?.trim() || 'Token',
              decimals: Number.isFinite(decimals) ? decimals : 18,
            };
          }
        }
      }
    } catch (err) {
      logger.warn(
        `Blockscout token meta failed (${chain}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return fetchErc20TokenMetaViaRpc(chain, address);
}

/** All non-zero ERC-20 balances for a wallet. Blockscout first (includes metadata), Alchemy fallback. */
export async function discoverErc20Balances(
  chain: string,
  owner: string,
): Promise<{ tokens: DiscoveredErc20[]; complete: boolean }> {
  const fromScout = await listBlockscoutErc20(chain, owner);
  if (fromScout && fromScout.length > 0) return { tokens: fromScout, complete: true };
  const fromAlchemy = await listAlchemyErc20(chain, owner);
  if (fromAlchemy && fromAlchemy.length > 0) return { tokens: fromAlchemy, complete: true };
  if (fromScout) return { tokens: fromScout, complete: true };
  if (fromAlchemy) return { tokens: fromAlchemy, complete: true };
  return { tokens: [], complete: false };
}
