/**
 * Smoke: resolve PEPE → token_top_holders (Nansen → Bitquery → Ethplorer).
 * Run: npx ts-node -r tsconfig-paths/register scripts/smoke-token-holders.ts
 * Or from apps/api with compiled dist after nest start.
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../src/app.module';
import { AskToolsService } from '../src/modules/ask/ask-tools.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const tools = app.get(AskToolsService);

  console.log('--- resolve_target PEPE ---');
  const resolved = await tools.execute(
    'resolve_target',
    JSON.stringify({ query: 'PEPE', selectedChain: 'ethereum' }),
  );
  const resolution = JSON.parse(resolved.result) as {
    resolved?: { address?: string; chain?: string; symbol?: string };
  };
  console.log(
    'resolved:',
    resolution.resolved?.symbol,
    resolution.resolved?.chain,
    resolution.resolved?.address,
  );
  console.log('contextPatch:', resolved.contextPatch);

  const pepe =
    resolution.resolved?.address ||
    '0x6982508145454Ce325dDbE47a25d4ec3d2311933';

  console.log('--- token_top_holders ---');
  const holders = await tools.execute(
    'token_top_holders',
    JSON.stringify({
      tokenAddress: pepe,
      chain: 'ethereum',
      limit: 10,
    }),
    resolved.contextPatch,
  );
  const parsed = JSON.parse(holders.result) as {
    provider?: string;
    degraded?: boolean;
    error?: string;
    holders?: unknown[];
    attempts?: unknown;
    hint?: string;
  };
  console.log('provider:', parsed.provider);
  console.log('degraded:', parsed.degraded);
  console.log('error:', parsed.error);
  console.log('hint:', parsed.hint);
  console.log('holderCount:', parsed.holders?.length ?? 0);
  if (parsed.holders?.[0]) {
    console.log('firstHolder:', JSON.stringify(parsed.holders[0]));
  }
  console.log('contextAfter:', holders.contextPatch);

  const ok = Boolean(parsed.holders && parsed.holders.length > 0);
  console.log(ok ? 'SMOKE_OK' : 'SMOKE_FAIL');
  await app.close();
  process.exit(ok ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
