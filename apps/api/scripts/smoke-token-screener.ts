/**
 * Smoke: Nansen token screener via gateway.
 * npx ts-node -r tsconfig-paths/register scripts/smoke-token-screener.ts
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../src/app.module';
import { NansenGatewayService } from '../src/modules/providers/nansen/nansen-gateway.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const gateway = app.get(NansenGatewayService);

  console.log('--- nansen_token_screener ---');
  const result = await gateway.call(
    'nansen_token_screener',
    {
      chains: ['ethereum', 'solana', 'base'],
      timeframe: '24h',
      traderType: 'sm',
      includeStablecoins: false,
      orderBy: 'volume',
      limit: 5,
    },
    {},
  );

  console.log('ok:', result.ok, 'status:', result.status, 'error:', result.error);
  const data = result.data as { data?: unknown[]; pagination?: unknown };
  const rows = Array.isArray(data?.data) ? data.data : [];
  console.log('rows:', rows.length);
  if (rows[0]) console.log('first:', JSON.stringify(rows[0]).slice(0, 400));

  const ok = result.ok && rows.length > 0;
  console.log(ok ? 'SMOKE_OK' : 'SMOKE_FAIL');
  await app.close();
  process.exit(ok ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
