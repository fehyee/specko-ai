import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  DEFAULT_ETHEREUM_ACCOUNTS,
  DEFAULT_SOLANA_ACCOUNTS,
  Turnkey,
} from '@turnkey/sdk-server';

export type TurnkeyProvisionedWallet = {
  organizationId: string;
  walletId: string;
  /** SIC chain id → address */
  addresses: Array<{ chain: string; address: string }>;
  evmAddress?: string;
  solAddress?: string;
};

@Injectable()
export class TurnkeyWalletService {
  private readonly logger = new Logger(TurnkeyWalletService.name);
  private client: Turnkey | null = null;

  isConfigured(): boolean {
    return Boolean(
      process.env.TURNKEY_API_PUBLIC_KEY?.trim() &&
        process.env.TURNKEY_API_PRIVATE_KEY?.trim() &&
        process.env.TURNKEY_ORGANIZATION_ID?.trim(),
    );
  }

  private getClient(): Turnkey {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Turnkey is not configured. Set TURNKEY_API_PUBLIC_KEY, TURNKEY_API_PRIVATE_KEY, TURNKEY_ORGANIZATION_ID.',
      );
    }
    if (!this.client) {
      this.client = new Turnkey({
        apiBaseUrl: process.env.TURNKEY_API_BASE_URL ?? 'https://api.turnkey.com',
        apiPublicKey: process.env.TURNKEY_API_PUBLIC_KEY!,
        apiPrivateKey: process.env.TURNKEY_API_PRIVATE_KEY!,
        defaultOrganizationId: process.env.TURNKEY_ORGANIZATION_ID!,
      });
    }
    return this.client;
  }

  organizationId(): string {
    return process.env.TURNKEY_ORGANIZATION_ID!;
  }

  private walletNameForUser(userId: string): string {
    return `sic-user-${userId}`;
  }

  /**
   * Ensure a Turnkey wallet with EVM + Solana accounts for this SIC user.
   * Uses company-wallet style accounts in the parent org (API key can sign).
   */
  async ensureUserWallet(userId: string): Promise<TurnkeyProvisionedWallet> {
    const tk = this.getClient();
    const api = tk.apiClient();
    const orgId = this.organizationId();
    const name = this.walletNameForUser(userId);

    // Reuse existing wallet by name when present
    try {
      const listed = await api.getWallets({});
      const wallets = (listed.wallets ?? []) as Array<{ walletId?: string; walletName?: string }>;
      const existing = wallets.find((w) => w.walletName === name);
      if (existing?.walletId) {
        return this.loadWalletAccounts(orgId, existing.walletId);
      }
    } catch (err) {
      this.logger.warn(
        `getWallets failed, will create: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const created = await api.createWallet({
      walletName: name,
      accounts: [...DEFAULT_ETHEREUM_ACCOUNTS, ...DEFAULT_SOLANA_ACCOUNTS],
    });

    const walletId = created.walletId;
    if (!walletId) {
      throw new ServiceUnavailableException('Turnkey createWallet returned no walletId');
    }

    // Prefer addresses from create response when available
    const rawAddresses = (created.addresses ?? []) as string[];
    if (rawAddresses.length >= 2) {
      const evm = rawAddresses.find((a) => a.startsWith('0x'));
      const sol = rawAddresses.find((a) => !a.startsWith('0x'));
      return {
        organizationId: orgId,
        walletId,
        evmAddress: evm,
        solAddress: sol,
        addresses: this.mapLaunchAddresses(evm, sol),
      };
    }

    return this.loadWalletAccounts(orgId, walletId);
  }

  private async loadWalletAccounts(
    organizationId: string,
    walletId: string,
  ): Promise<TurnkeyProvisionedWallet> {
    const api = this.getClient().apiClient();
    const details = await api.getWalletAccounts({
      organizationId,
      walletId,
    });
    const accounts = (details.accounts ?? []) as Array<{
      address?: string;
      addressFormat?: string;
    }>;

    let evm: string | undefined;
    let sol: string | undefined;
    for (const acct of accounts) {
      if (!acct.address) continue;
      if (acct.addressFormat === 'ADDRESS_FORMAT_ETHEREUM' || acct.address.startsWith('0x')) {
        evm = acct.address;
      } else if (
        acct.addressFormat === 'ADDRESS_FORMAT_SOLANA' ||
        !acct.address.startsWith('0x')
      ) {
        sol = acct.address;
      }
    }

    return {
      organizationId,
      walletId,
      evmAddress: evm,
      solAddress: sol,
      addresses: this.mapLaunchAddresses(evm, sol),
    };
  }

  /** Same EVM key across Robinhood + Ethereum + BNB Chain; Solana is separate. */
  private mapLaunchAddresses(
    evm?: string,
    sol?: string,
  ): Array<{ chain: string; address: string }> {
    const rows: Array<{ chain: string; address: string }> = [];
    if (sol) rows.push({ chain: 'sol', address: sol });
    if (evm) {
      rows.push({ chain: 'robinhood', address: evm });
      rows.push({ chain: 'eth', address: evm });
      rows.push({ chain: 'bsc', address: evm });
    }
    return rows;
  }

  apiClient() {
    return this.getClient().apiClient();
  }
}
