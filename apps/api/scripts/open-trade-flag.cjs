/**
 * DANGER: opens Trade to all users.
 * Do NOT run until true per-user GMGN custody exists.
 * See Project Bible/19-gmgn.md — "CRITICAL — current OpenAPI custody gap".
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  if (process.env.ALLOW_OPEN_TRADE_FLAG !== '1') {
    console.error(
      'Refusing to set trade_execution internalOnly=false.\n' +
        'GMGN API key wallets are shared across the platform — multi-user Trade is unsafe.\n' +
        'Set ALLOW_OPEN_TRADE_FLAG=1 only after per-user custody is implemented.',
    );
    process.exit(1);
  }

  const flag = await prisma.featureFlag.update({
    where: { key: 'trade_execution' },
    data: {
      enabled: true,
      rolloutPercent: 100,
      internalOnly: false,
    },
  });
  console.log(JSON.stringify(flag, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
