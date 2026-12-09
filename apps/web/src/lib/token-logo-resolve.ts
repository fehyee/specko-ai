import fs from 'node:fs';
import path from 'node:path';

import { normalizeTokenLogoChain } from '@/lib/token-logo';

const TRUST_CHAIN: Record<string, string> = {
  ethereum: 'ethereum',
  eth: 'ethereum',
  bsc: 'smartchain',
  binance: 'smartchain',
  base: 'base',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  polygon: 'polygon',
  avalanche: 'avalanchec-chain',
  solana: 'solana',
  sol: 'solana',
};

/** Best-effort secrets: web env first, then apps/api/.env in local dev. */
export function readServerSecret(name: string): string | undefined {
  const direct = process.env[name]?.trim();
  if (direct) return direct;
  if (process.env.NODE_ENV === 'production') return undefined;
  try {
    const envPath = path.join(process.cwd(), '..', 'api', '.env');
    if (!fs.existsSync(envPath)) return undefined;
    const line = fs
      .readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((row) => row.startsWith(`${name}=`) && !row.trimStart().startsWith('#'));
    if (!line) return undefined;
    return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') || undefined;
  } catch {
    return undefined;
  }
}

export async function resolveJupiterIcon(mint: string): Promise<string | null> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'sic-ai-web/token-logo',
  };
  const apiKey = readServerSecret('JUPITER_API_KEY');
  if (apiKey) headers['x-api-key'] = apiKey;

  const endpoints = [
    `https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`,
    `https://api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 86400 },
      });
      if (!res.ok) continue;
      const json = (await res.json()) as Array<{ id?: string; icon?: string | null }>;
      if (!Array.isArray(json) || !json.length) continue;
      const exact =
        json.find((row) => row.id === mint) ??
        json.find((row) => (row.id || '').toLowerCase() === mint.toLowerCase()) ??
        json[0];
      const icon = (exact?.icon || '').trim();
      if (icon.startsWith('http')) return icon;
    } catch {
      /* try next */
    }
  }
  return null;
}

/** Solana DAS via Helius — Metaplex image / CDN file. */
export async function resolveHeliusImage(mint: string): Promise<string | null> {
  const apiKey = readServerSecret('HELIUS_API_KEY');
  if (!apiKey) return null;
  try {
    const res = await fetch(`https://mainnet.helius-rpc.com/?api-key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'sic-token-logo',
        method: 'getAsset',
        params: { id: mint },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: {
        content?: {
          links?: { image?: string };
          files?: Array<{ uri?: string; cdn_uri?: string; mime?: string }>;
          json_uri?: string;
        };
      };
    };
    const content = json.result?.content;
    const direct = (content?.links?.image || '').trim();
    if (direct.startsWith('http')) return direct;

    const file = content?.files?.find((f) => (f.mime || '').startsWith('image/') || f.cdn_uri || f.uri);
    const fileUrl = (file?.cdn_uri || file?.uri || '').trim();
    if (fileUrl.startsWith('http')) return fileUrl;

    const jsonUri = (content?.json_uri || '').trim();
    if (jsonUri.startsWith('http')) {
      const metaRes = await fetch(jsonUri, {
        signal: AbortSignal.timeout(8000),
        headers: { Accept: 'application/json', 'User-Agent': 'sic-ai-web/token-logo' },
      });
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { image?: string; image_uri?: string };
        const img = (meta.image || meta.image_uri || '').trim();
        if (img.startsWith('http')) return img;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function trustWalletLogoUrl(chain?: string | null, address?: string | null): string | null {
  const a = (address ?? '').trim();
  if (!a) return null;
  const platform = TRUST_CHAIN[normalizeTokenLogoChain(chain)];
  if (!platform) return null;
  // EVM assets in Trust Wallet use checksummed paths; try the address as provided.
  if (platform !== 'solana' && !a.startsWith('0x')) return null;
  return `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${platform}/assets/${a}/logo.png`;
}

/**
 * Ordered candidate image URLs for a token (not yet fetched).
 * Callers should fetch until one returns a real image.
 */
export async function collectLogoCandidates(opts: {
  chain: string;
  address: string;
  src?: string | null;
  dexUrl?: string | null;
}): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (url: string | null | undefined) => {
    const u = (url || '').trim();
    if (!u.startsWith('http') || seen.has(u)) return;
    seen.add(u);
    out.push(u);
  };

  push(opts.src || null);
  push(opts.dexUrl || null);

  const chain = normalizeTokenLogoChain(opts.chain);
  const isSol = chain === 'solana';
  const isEvm = opts.address.startsWith('0x');

  if (isSol) {
    const [jup, hel] = await Promise.all([
      resolveJupiterIcon(opts.address),
      resolveHeliusImage(opts.address),
    ]);
    push(jup);
    push(hel);
  }

  push(trustWalletLogoUrl(chain, opts.address));
  // EVM: also try lowercase address path (some mirrors)
  if (isEvm) {
    push(trustWalletLogoUrl(chain, opts.address.toLowerCase()));
  }

  return out;
}
