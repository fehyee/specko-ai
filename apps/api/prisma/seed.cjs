/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const ADMIN_EMAIL = (process.env.ADMIN_OTP_EMAILS || 'alotimothy01@gmail.com')
  .split(',')[0]
  .trim()
  .toLowerCase();

const ADMIN_USERNAME =
  ADMIN_EMAIL === 'alotimothy01@gmail.com'
    ? 'sic_admin'
    : `admin_${ADMIN_EMAIL.split('@')[0].replace(/[^a-z0-9_]/gi, '_').slice(0, 24)}`;

const DEFAULT_FLAGS = [
  {
    key: 'knowledge_graph',
    description: 'Knowledge Graph explorer surfaces',
    enabled: true,
    rolloutPercent: 100,
    internalOnly: false,
  },
  {
    key: 'wallet_login',
    description: 'Wallet-based authentication',
    enabled: false,
    rolloutPercent: 0,
    internalOnly: true,
  },
  {
    key: 'voice_ai',
    description: 'Voice AI features',
    enabled: false,
    rolloutPercent: 0,
    internalOnly: true,
  },
  {
    key: 'experimental_models',
    description: 'Experimental AI models',
    enabled: false,
    rolloutPercent: 10,
    internalOnly: true,
  },
  {
    key: 'public_reports',
    description: 'Public shareable reports',
    enabled: false,
    rolloutPercent: 0,
    internalOnly: false,
  },
  {
    key: 'autonomous_ai',
    description: 'Autonomous AI investigators',
    enabled: false,
    rolloutPercent: 0,
    internalOnly: true,
  },
  {
    key: 'trade_execution',
    description: 'SIC Trade — GMGN execution surface',
    enabled: false,
    rolloutPercent: 0,
    internalOnly: true,
  },
];

async function main() {
  // Free the shared admin username if another row still holds it.
  await prisma.user.updateMany({
    where: {
      username: ADMIN_USERNAME,
      email: { not: ADMIN_EMAIL },
    },
    data: { username: null },
  });

  // Demote previous default mailbox so OTP login is single-owner.
  if (ADMIN_EMAIL !== 'mail@sicweb3.com') {
    await prisma.user.updateMany({
      where: { email: 'mail@sicweb3.com', role: 'ADMIN' },
      data: { role: 'USER', adminTier: null },
    });
  }

  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    create: {
      email: ADMIN_EMAIL,
      username: ADMIN_USERNAME,
      role: 'ADMIN',
      adminTier: 'SUPER',
      status: 'ACTIVE',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      passwordHash: null,
    },
    update: {
      username: ADMIN_USERNAME,
      role: 'ADMIN',
      adminTier: 'SUPER',
      status: 'ACTIVE',
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });

  for (const flag of DEFAULT_FLAGS) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      create: flag,
      update: { description: flag.description },
    });
  }

  await prisma.platformSetting.upsert({
    where: { key: 'maintenance' },
    create: { key: 'maintenance', value: { enabled: false, message: '' } },
    update: {},
  });

  await prisma.platformSetting.upsert({
    where: { key: 'ai' },
    create: {
      key: 'ai',
      value: {
        defaultTier: 'full',
        streamingEnabled: true,
        maxTokens: 4096,
        temperature: 0.2,
      },
    },
    update: {},
  });

  await prisma.platformSetting.upsert({
    where: { key: 'rateLimits' },
    create: {
      key: 'rateLimits',
      value: { requestsPerMinute: 120, aiPerHour: 60 },
    },
    update: {},
  });

  // One-time: accounts that already existed before the Home tour should not auto-start it.
  const tourBackfill = await prisma.platformSetting.findUnique({
    where: { key: 'product_tour_backfilled' },
  });
  if (!tourBackfill) {
    const marked = await prisma.user.updateMany({
      where: { productTourCompletedAt: null },
      data: { productTourCompletedAt: new Date() },
    });
    await prisma.platformSetting.create({
      data: {
        key: 'product_tour_backfilled',
        value: { at: new Date().toISOString(), marked: marked.count },
      },
    });
  }

  console.log(`Seeded admin ${admin.email} (${admin.id})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
