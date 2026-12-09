/**
 * Emergency remediation: GMGN OpenAPI binds wallets to the platform API key,
 * not to SIC users. Early enableTrading synced the same addresses onto every
 * TradingAccount. This script:
 *  1. Keeps the earliest trading account per (chain, address)
 *  2. Detaches duplicates and suspends those accounts
 *  3. Re-gates trade_execution to internalOnly (admins only)
 *
 * Usage: node scripts/quarantine-shared-gmgn-wallets.cjs
 * (uses DATABASE_URL from env / apps/api/.env via dotenv if present)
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
const prisma = new PrismaClient();

async function main() {
  const wallets = await prisma.tradingWallet.findMany({
    include: {
      tradingAccount: { select: { id: true, userId: true, createdAt: true, status: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const byKey = new Map();
  for (const w of wallets) {
    const key = `${w.chain}:${w.address}`;
    const list = byKey.get(key) ?? [];
    list.push(w);
    byKey.set(key, list);
  }

  let detached = 0;
  const suspendedAccountIds = new Set();
  const keepAccountIds = new Set();

  for (const [key, rows] of byKey) {
    if (rows.length < 2) {
      keepAccountIds.add(rows[0].tradingAccountId);
      continue;
    }

    const sorted = [...rows].sort(
      (a, b) => a.tradingAccount.createdAt.getTime() - b.tradingAccount.createdAt.getTime(),
    );
    const keeper = sorted[0];
    keepAccountIds.add(keeper.tradingAccountId);

    console.log(
      `SHARED ${key} — keep account ${keeper.tradingAccountId} (user ${keeper.tradingAccount.userId})`,
    );

    for (const dup of sorted.slice(1)) {
      await prisma.tradingWallet.delete({ where: { id: dup.id } });
      detached += 1;
      suspendedAccountIds.add(dup.tradingAccountId);
      console.log(
        `  detached from account ${dup.tradingAccountId} (user ${dup.tradingAccount.userId})`,
      );
    }
  }

  for (const accountId of suspendedAccountIds) {
    await prisma.tradingAccount.update({
      where: { id: accountId },
      data: { status: 'SUSPENDED' },
    });
  }

  // Also suspend ACTIVE accounts that now have zero wallets (orphaned after detach)
  const emptyActive = await prisma.tradingAccount.findMany({
    where: { status: 'ACTIVE', wallets: { none: {} } },
    select: { id: true, userId: true },
  });
  for (const a of emptyActive) {
    await prisma.tradingAccount.update({
      where: { id: a.id },
      data: { status: 'SUSPENDED' },
    });
    suspendedAccountIds.add(a.id);
    console.log(`suspended empty ACTIVE account ${a.id} (user ${a.userId})`);
  }

  const flag = await prisma.featureFlag.upsert({
    where: { key: 'trade_execution' },
    create: {
      key: 'trade_execution',
      description: 'SIC Trade — GMGN execution surface (internal until per-user custody)',
      enabled: true,
      rolloutPercent: 100,
      internalOnly: true,
    },
    update: {
      enabled: true,
      rolloutPercent: 100,
      internalOnly: true,
      description: 'SIC Trade — GMGN execution surface (internal until per-user custody)',
    },
  });

  console.log(
    JSON.stringify(
      {
        walletRowsScanned: wallets.length,
        sharedKeys: [...byKey.values()].filter((r) => r.length > 1).length,
        detached,
        keepAccountIds: [...keepAccountIds],
        suspendedAccountIds: [...suspendedAccountIds],
        flag,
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
