const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const tables = await prisma.$queryRawUnsafe(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename LIKE 'trading%'
        OR tablename LIKE 'execution%'
        OR tablename LIKE 'trade%'
        OR tablename LIKE 'copy%'
        OR tablename LIKE 'withdraw%'
      )
    ORDER BY 1
  `);
  console.log('TRADE_TABLES', JSON.stringify(tables));

  const flag = await prisma.featureFlag.upsert({
    where: { key: 'trade_execution' },
    create: {
      key: 'trade_execution',
      description: 'SIC Trade — GMGN execution surface',
      enabled: true,
      rolloutPercent: 100,
      internalOnly: true,
    },
    update: {
      enabled: true,
      rolloutPercent: 100,
      internalOnly: true,
      description: 'SIC Trade — GMGN execution surface',
    },
  });
  console.log('FLAG', JSON.stringify(flag));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
