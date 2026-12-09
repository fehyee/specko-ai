/**
 * Re-enable Turnkey trade for accounts suspended during GMGN quarantine.
 * Usage: DATABASE_URL=... node scripts/reenable-turnkey-trade.cjs [email]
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

async function provisionTurnkey(userId) {
  const tk = new Turnkey({
    apiBaseUrl: process.env.TURNKEY_API_BASE_URL || 'https://api.turnkey.com',
    apiPublicKey: process.env.TURNKEY_API_PUBLIC_KEY,
    apiPrivateKey: process.env.TURNKEY_API_PRIVATE_KEY,
    defaultOrganizationId: process.env.TURNKEY_ORGANIZATION_ID,
  });
  const api = tk.apiClient();
  const orgId = process.env.TURNKEY_ORGANIZATION_ID;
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
  const accounts = details.accounts ?? [];
  let evm;
  let sol;
  for (const acct of accounts) {
    if (!acct.address) continue;
    if (acct.address.startsWith('0x')) evm = acct.address;
    else sol = acct.address;
  }

  const rows = [];
  if (sol) rows.push({ chain: 'sol', address: sol });
  if (evm) {
    for (const chain of ['robinhood', 'eth', 'base']) {
      rows.push({ chain, address: evm });
    }
  }

  return { organizationId: orgId, walletId, rows };
}

async function main() {
  const email = (process.argv[2] || 'alotimothy01@gmail.com').toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`User not found: ${email}`);

  const account = await prisma.tradingAccount.upsert({
    where: { userId: user.id },
    create: { userId: user.id, provider: 'SELF_CUSTODY', status: 'PENDING_SETUP' },
    update: {},
    include: { wallets: true },
  });

  const { organizationId, walletId, rows } = await provisionTurnkey(user.id);

  for (const row of rows) {
    await prisma.tradingWallet.upsert({
      where: {
        tradingAccountId_chain_address: {
          tradingAccountId: account.id,
          chain: row.chain,
          address: row.address,
        },
      },
      create: {
        tradingAccountId: account.id,
        chain: row.chain,
        address: row.address,
        isPrimary: true,
      },
      update: { isPrimary: true },
    });
  }

  const updated = await prisma.tradingAccount.update({
    where: { id: account.id },
    data: {
      status: 'ACTIVE',
      provider: 'SELF_CUSTODY',
      turnkeySubOrgId: organizationId,
      turnkeyWalletId: walletId,
      providerAccountRef: `turnkey:${walletId}`,
    },
    include: { wallets: true },
  });

  console.log(
    JSON.stringify(
      {
        email,
        status: updated.status,
        provider: updated.provider,
        wallets: updated.wallets.map((w) => ({ chain: w.chain, address: w.address })),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
