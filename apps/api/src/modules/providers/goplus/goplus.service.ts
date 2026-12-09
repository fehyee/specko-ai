import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

export interface NormalizedTokenSecurity {
  chainId: string;
  address: string;
  tokenName?: string;
  tokenSymbol?: string;
  isHoneypot?: string;
  buyTax?: string;
  sellTax?: string;
  holderCount?: string;
  isOpenSource?: string;
  listedOnCex?: string[];
  isBlacklisted?: string;
  isMintable?: string;
  isProxy?: string;
  transferPausable?: string;
  trustList?: string;
  /** Contract deployer / creator when provided by security intel. */
  creatorAddress?: string;
  creatorBalance?: string;
  creatorPercent?: string;
  /** Current ownership address when distinct from creator. */
  ownerAddress?: string;
  ownerBalance?: string;
  ownerPercent?: string;
  canTakeBackOwnership?: string;
  hiddenOwner?: string;
  honeypotWithSameCreator?: string;
  topHolders?: Array<{
    address: string;
    balance?: string;
    percent?: string;
    isContract?: string;
    tag?: string;
  }>;
}

export interface NormalizedAddressSecurity {
  address: string;
  chainId?: string;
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
  dataSource?: string;
  contractAddress?: string;
}

type CachedToken = {
  /** Full Authorization header value, e.g. "Bearer eyJ…" */
  authorization: string;
  /** Epoch ms when we should refresh (before provider expiry) */
  refreshAt: number;
};

@Injectable()
export class GoPlusService {
  private readonly logger = new Logger(GoPlusService.name);
  private cachedToken: CachedToken | null = null;
  private refreshPromise: Promise<string> | null = null;

  private get appKey() {
    return process.env.GOPLUS_APP_KEY?.trim() || '';
  }

  private get appSecret() {
    return process.env.GOPLUS_APP_SECRET?.trim() || '';
  }

  isConfigured() {
    return Boolean(this.appKey && this.appSecret);
  }

  /**
   * GoPlus access token: POST /api/v1/token
   * sign = sha1(app_key + time + app_secret)
   * @see https://docs.gopluslabs.io/reference/getaccesstokenusingpost
   */
  async getAccessToken(force = false): Promise<string | null> {
    if (!this.isConfigured()) return null;

    const now = Date.now();
    if (!force && this.cachedToken && this.cachedToken.refreshAt > now) {
      return this.cachedToken.authorization;
    }

    if (!force && this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.fetchAccessToken().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  async getTokenSecurity(chainId: string, address: string): Promise<{
    provider: 'goplus';
    raw: unknown;
    normalized: NormalizedTokenSecurity;
  }> {
    const url = `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address.toLowerCase()}`;
    const raw = await this.authorizedGet<{
      code?: number;
      message?: string;
      result?: Record<string, Record<string, unknown>>;
    }>(url);

    const key = Object.keys(raw.result ?? {}).find(
      (item) => item.toLowerCase() === address.toLowerCase(),
    );
    const entry = (key ? raw.result?.[key] : undefined) ?? {};

    const holdersRaw = Array.isArray(entry.holders) ? entry.holders : [];
    const topHolders = holdersRaw
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const h = row as Record<string, unknown>;
        const addr = typeof h.address === 'string' ? h.address.trim() : '';
        if (!addr) return null;
        return {
          address: addr,
          balance: h.balance != null ? String(h.balance) : undefined,
          percent: h.percent != null ? String(h.percent) : undefined,
          isContract: h.is_contract != null ? String(h.is_contract) : undefined,
          tag: typeof h.tag === 'string' ? h.tag : undefined,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .slice(0, 15);

    return {
      provider: 'goplus',
      raw,
      normalized: {
        chainId,
        address: address.toLowerCase(),
        tokenName: entry.token_name as string | undefined,
        tokenSymbol: entry.token_symbol as string | undefined,
        isHoneypot: entry.is_honeypot as string | undefined,
        buyTax: entry.buy_tax as string | undefined,
        sellTax: entry.sell_tax as string | undefined,
        holderCount: entry.holder_count as string | undefined,
        isOpenSource: entry.is_open_source as string | undefined,
        listedOnCex: (entry.is_in_cex as { cex_list?: string[] } | undefined)?.cex_list,
        isBlacklisted: entry.is_blacklisted as string | undefined,
        isMintable: entry.is_mintable as string | undefined,
        isProxy: entry.is_proxy as string | undefined,
        transferPausable: entry.transfer_pausable as string | undefined,
        trustList: entry.trust_list as string | undefined,
        creatorAddress:
          typeof entry.creator_address === 'string' && entry.creator_address.trim()
            ? entry.creator_address.trim()
            : undefined,
        creatorBalance:
          entry.creator_balance != null ? String(entry.creator_balance) : undefined,
        creatorPercent:
          entry.creator_percent != null ? String(entry.creator_percent) : undefined,
        ownerAddress:
          typeof entry.owner_address === 'string' && entry.owner_address.trim()
            ? entry.owner_address.trim()
            : undefined,
        ownerBalance: entry.owner_balance != null ? String(entry.owner_balance) : undefined,
        ownerPercent: entry.owner_percent != null ? String(entry.owner_percent) : undefined,
        canTakeBackOwnership: entry.can_take_back_ownership as string | undefined,
        hiddenOwner: entry.hidden_owner as string | undefined,
        honeypotWithSameCreator:
          entry.honeypot_with_same_creator != null
            ? String(entry.honeypot_with_same_creator)
            : undefined,
        topHolders: topHolders.length ? topHolders : undefined,
      },
    };
  }

  /**
   * Address / AML security. This endpoint rejects `Authorization: Bearer …`
   * (returns code 4012); call unauthenticated — public for this route.
   */
  async getAddressSecurity(address: string, chainId?: string): Promise<{
    provider: 'goplus';
    raw: unknown;
    normalized: NormalizedAddressSecurity;
  }> {
    const qs = chainId ? `?chain_id=${encodeURIComponent(chainId)}` : '';
    const url = `https://api.gopluslabs.io/api/v1/address_security/${address}${qs}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`GoPlus address_security failed: ${response.status} ${body}`);
      throw new Error(`GoPlus address security failed (${response.status})`);
    }

    const raw = (await response.json()) as {
      code?: number;
      message?: string;
      result?: Record<string, unknown>;
    };

    if (raw.code !== 1 || !raw.result) {
      throw new Error(`GoPlus address security failed (code=${raw.code}): ${raw.message ?? 'unknown'}`);
    }

    const entry = raw.result;
    return {
      provider: 'goplus',
      raw,
      normalized: {
        address,
        chainId,
        phishingActivities: entry.phishing_activities as string | undefined,
        stealingAttack: entry.stealing_attack as string | undefined,
        blackmailActivities: entry.blackmail_activities as string | undefined,
        cybercrime: entry.cybercrime as string | undefined,
        moneyLaundering: entry.money_laundering as string | undefined,
        financialCrime: entry.financial_crime as string | undefined,
        darkwebTransactions: entry.darkweb_transactions as string | undefined,
        honeypotRelatedAddress: entry.honeypot_related_address as string | undefined,
        blacklistDoubt: entry.blacklist_doubt as string | undefined,
        sanctioned: entry.sanctioned as string | undefined,
        mixer: entry.mixer as string | undefined,
        maliciousMiningActivities: entry.malicious_mining_activities as string | undefined,
        gasAbuse: entry.gas_abuse as string | undefined,
        fakeKyc: entry.fake_kyc as string | undefined,
        numberOfMaliciousContractsCreated: entry.number_of_malicious_contracts_created as
          | string
          | undefined,
        dataSource: entry.data_source as string | undefined,
        contractAddress: entry.contract_address as string | undefined,
      },
    };
  }

  private async authorizedGet<T>(url: string): Promise<T> {
    const authorization = await this.getAccessToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (authorization) {
      headers.Authorization = authorization;
    }

    let response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    // Token expired / invalid — refresh once and retry
    if (response.status === 401 && this.isConfigured()) {
      const refreshed = await this.getAccessToken(true);
      if (refreshed) {
        response = await fetch(url, {
          headers: { Accept: 'application/json', Authorization: refreshed },
          signal: AbortSignal.timeout(12_000),
        });
      }
    }

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`GoPlus failed: ${response.status} ${body}`);
      throw new Error(`GoPlus request failed (${response.status})`);
    }

    return (await response.json()) as T;
  }

  private async fetchAccessToken(): Promise<string> {
    const time = Math.floor(Date.now() / 1000);
    const sign = createHash('sha1')
      .update(`${this.appKey}${time}${this.appSecret}`)
      .digest('hex');

    const response = await fetch('https://api.gopluslabs.io/api/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        app_key: this.appKey,
        sign,
        time,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`GoPlus token HTTP ${response.status}: ${body.slice(0, 200)}`);
    }

    const json = (await response.json()) as {
      code?: number;
      message?: string;
      result?: { access_token?: string; expires_in?: number };
    };

    if (json.code !== 1 || !json.result?.access_token) {
      throw new Error(`GoPlus token failed (code=${json.code}): ${json.message ?? 'unknown'}`);
    }

    let authorization = json.result.access_token.trim();
    // API may return "Bearer eyJ…" or raw JWT — normalize to Authorization header value
    if (!authorization.toLowerCase().startsWith('bearer ')) {
      authorization = `Bearer ${authorization}`;
    }

    const expiresInSec = json.result.expires_in ?? 7200;
    // Refresh 5 minutes early
    const refreshAt = Date.now() + Math.max(60, expiresInSec - 300) * 1000;
    this.cachedToken = { authorization, refreshAt };
    this.logger.log(`GoPlus access token cached · expires_in=${expiresInSec}s`);
    return authorization;
  }
}
