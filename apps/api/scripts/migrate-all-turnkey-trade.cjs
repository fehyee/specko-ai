/**
 * Migrate every TradingAccount to Turnkey (SELF_CUSTODY) wallets.
 *
 * - Detaches legacy GMGN wallet rows per account
 * - Provisions sic-user-{userId} in Turnkey (reuse if exists)
 * - Sets provider SELF_CUSTODY, status ACTIVE
 *
 * Usage:
 *   node scripts/migrate-all-turnkey-trade.cjs           # dry-run
 *   MIGRATE_TURNKEY=1 node scripts/migrate-all-turnkey-trade.cjs
 */
const path = require('path');
const fs = require('fs');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    let val = m[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

const { PrismaClient } = require('@prisma/client');
const {
  Turnkey,
  DEFAULT_ETHEREUM_ACCOUNTS,
  DEFAULT_SOLANA_ACCOUNTS,
} = require('@turnkey/sdk-server');

const prisma = new PrismaClient();
const DRY_RUN = process.env.MIGRATE_TURNKEY !== '1';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function launchChainsFromAddresses(evm, sol) {
  const rows = [];
  if (sol) rows.push({ chain: 'sol', address: sol });
  if (evm) {
    for (const chain of ['robinhood', 'eth', 'base']) {
      rows.push({ chain, address: evm });
    }
  }
  return rows;
}

async function provisionTurnkey(api, orgId, userId) {
  const name = `sic-user-${userId}`;
  const listed = await api.getWallets({});
  const existing = (listed.wallets ?? []).find((w) => w.walletName === name);
  let walletId = existing?.walletId;
  if (!walletId) {
    const created = await api.createWallet({
      walletName: name,
      accounts: [...DEFAULT_ETHEREUM_ACCOUNTS, ...DEFAULT_SOLANA_ACCOUNTS],
    });
    walletId = created.walletId;
  }

  const details = await api.getWalletAccounts({ organizationId: orgId, walletId });
  let evm;
  let sol;
  for (const acct of details.accounts ?? []) {
    if (!acct.address) continue;
    if (acct.address.startsWith('0x')) evm = acct.address;
    else sol = acct.address;
  }

  return {
    organizationId: orgId,
    walletId,
    rows: launchChainsFromAddresses(evm, sol),
  };
}

async function migrateAccount(account, api, orgId) {
  const email = account.user.email;
  const before = {
    provider: account.provider,
    status: account.status,
    walletCount: account.wallets.length,
    turnkeyWalletId: account.turnkeyWalletId,
  };

  const alreadyTurnkey =
    account.provider === 'SELF_CUSTODY' &&
    account.turnkeyWalletId &&
    account.wallets.some((w) => w.chain === 'sol') &&
    account.wallets.some((w) => w.chain === 'robinhood' || w.chain === 'eth');

  if (alreadyTurnkey) {
    return { email, action: 'skipped', reason: 'already_turnkey', before };
  }

  if (DRY_RUN) {
    return {
      email,
      action: 'would_migrate',
      before,
      note: 'Set MIGRATE_TURNKEY=1 to execute',
    };
  }

  const { organizationId, walletId, rows } = await provisionTurnkey(api, orgId, account.userId);

  if (rows.length === 0) {
    throw new Error(`Turnkey returned no addresses for ${email}`);
  }

  for (const row of rows) {
    const conflict = await prisma.tradingWallet.findFirst({
      where: {
        chain: row.chain,
        address: row.address,
        tradingAccountId: { not: account.id },
      },
    });
    if (conflict) {
      throw new Error(
        `Address conflict ${row.chain}:${row.address} owned by account ${conflict.tradingAccountId}`,
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.tradingWallet.deleteMany({ where: { tradingAccountId: account.id } });

    for (const row of rows) {
      await tx.tradingWallet.create({
        data: {
          tradingAccountId: account.id,
          chain: row.chain,
          address: row.address,
          isPrimary: true,
        },
      });
    }

    await tx.tradingAccount.update({
      where: { id: account.id },
      data: {
        provider: 'SELF_CUSTODY',
        status: 'ACTIVE',
        turnkeySubOrgId: organizationId,
        turnkeyWalletId: walletId,
        providerAccountRef: `turnkey:${walletId}`,
      },
    });
  });

  return {
    email,
    action: 'migrated',
    before,
    after: {
      provider: 'SELF_CUSTODY',
      status: 'ACTIVE',
      walletCount: rows.length,
      turnkeyWalletId: walletId,
      sol: rows.find((r) => r.chain === 'sol')?.address,
      evm: rows.find((r) => r.chain === 'robinhood')?.address,
    },
  };
}

async function main() {
  if (!process.env.TURNKEY_API_PUBLIC_KEY || !process.env.TURNKEY_ORGANIZATION_ID) {
    throw new Error('Turnkey env missing (TURNKEY_API_* / TURNKEY_ORGANIZATION_ID)');
  }

  const tk = new Turnkey({
    apiBaseUrl: process.env.TURNKEY_API_BASE_URL || 'https://api.turnkey.com',
    apiPublicKey: process.env.TURNKEY_API_PUBLIC_KEY,
    apiPrivateKey: process.env.TURNKEY_API_PRIVATE_KEY,
    defaultOrganizationId: process.env.TURNKEY_ORGANIZATION_ID,
  });
  const api = tk.apiClient();
  const orgId = process.env.TURNKEY_ORGANIZATION_ID;

  const accounts = await prisma.tradingAccount.findMany({
    include: {
      user: { select: { id: true, email: true } },
      wallets: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`MODE ${DRY_RUN ? 'DRY_RUN' : 'EXECUTE'} — ${accounts.length} trading account(s)`);

  const results = [];
  for (const account of accounts) {
    try {
      const result = await migrateAccount(account, api, orgId);
      results.push(result);
      console.log(JSON.stringify(result));
      await sleep(400);
    } catch (err) {
      const fail = {
        email: account.user.email,
        action: 'failed',
        error: err instanceof Error ? err.message : String(err),
      };
      results.push(fail);
      console.error(JSON.stringify(fail));
    }
  }

  const summary = {
    total: results.length,
    migrated: results.filter((r) => r.action === 'migrated').length,
    skipped: results.filter((r) => r.action === 'skipped').length,
    wouldMigrate: results.filter((r) => r.action === 'would_migrate').length,
    failed: results.filter((r) => r.action === 'failed').length,
  };
  console.log('SUMMARY', JSON.stringify(summary));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
