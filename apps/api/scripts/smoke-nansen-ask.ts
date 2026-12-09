/**
 * Smoke: Wave A Nansen Ask tools — Smart Money + PEPE holders/flows.
 * Run from apps/api:
 *   npx ts-node -r tsconfig-paths/register scripts/smoke-nansen-ask.ts
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../src/app.module';
import { AskToolsService } from '../src/modules/ask/ask-tools.service';
import { NansenGatewayService } from '../src/modules/providers/nansen/nansen-gateway.service';
import { NANSEN_CATALOG } from '../src/modules/providers/nansen/nansen.catalog';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const tools = app.get(AskToolsService);
  const gateway = app.get(NansenGatewayService);

  console.log('catalog capabilities:', NANSEN_CATALOG.length);
  console.log('gateway configured:', gateway.isConfigured());

  let failures = 0;

  console.log('\n--- nansen_smart_money_balances ---');
  const sm = await tools.execute(
    'nansen_smart_money_balances',
    JSON.stringify({ chains: ['ethereum', 'solana', 'base'], limit: 10 }),
  );
  const smParsed = JSON.parse(sm.result) as {
    ok?: boolean;
    error?: string;
    data?: { data?: unknown[] };
  };
  const smRows = Array.isArray(smParsed.data?.data)
    ? smParsed.data!.data!
    : Array.isArray((smParsed.data as { results?: unknown[] })?.results)
      ? (smParsed.data as { results: unknown[] }).results
      : [];
  console.log('ok:', smParsed.ok, 'error:', smParsed.error, 'rows:', smRows.length);
  if (smRows[0]) console.log('first:', JSON.stringify(smRows[0]).slice(0, 240));
  if (!smParsed.ok || smRows.length === 0) failures += 1;

  const pepe = '0x6982508145454Ce325dDbE47a25d4ec3d2311933';
  const ctx = {
    activeToken: { address: pepe, chain: 'ethereum', symbol: 'PEPE', name: 'Pepe' },
  };

  console.log('\n--- nansen_token_holders (PEPE) ---');
  const holders = await tools.execute(
    'nansen_token_holders',
    JSON.stringify({ limit: 5 }),
    ctx,
  );
  const hParsed = JSON.parse(holders.result) as {
    ok?: boolean;
    error?: string;
    data?: { data?: unknown[] };
  };
  const hRows = Array.isArray(hParsed.data?.data) ? hParsed.data!.data! : [];
  console.log('ok:', hParsed.ok, 'error:', hParsed.error, 'rows:', hRows.length);
  if (hRows[0]) console.log('first:', JSON.stringify(hRows[0]).slice(0, 240));
  console.log('contextPatch:', holders.contextPatch);
  if (!hParsed.ok || hRows.length === 0) failures += 1;

  console.log('\n--- nansen_token_flow_intelligence (PEPE) ---');
  const flows = await tools.execute(
    'nansen_token_flow_intelligence',
    JSON.stringify({ timeframe: '1d' }),
    ctx,
  );
  const fParsed = JSON.parse(flows.result) as { ok?: boolean; error?: string; data?: unknown };
  console.log('ok:', fParsed.ok, 'error:', fParsed.error);
  console.log('data preview:', JSON.stringify(fParsed.data).slice(0, 300));
  if (!fParsed.ok) failures += 1;

  console.log('\n--- nansen_token_who_bought_sold (PEPE) ---');
  const who = await tools.execute(
    'nansen_token_who_bought_sold',
    JSON.stringify({ buyOrSell: 'BUY', limit: 5 }),
    ctx,
  );
  const wParsed = JSON.parse(who.result) as { ok?: boolean; error?: string };
  console.log('ok:', wParsed.ok, 'error:', wParsed.error);
  if (!wParsed.ok) failures += 1;

  console.log('\n--- nansen_token_info (PEPE) ---');
  const info = await tools.execute('nansen_token_info', JSON.stringify({}), ctx);
  const iParsed = JSON.parse(info.result) as { ok?: boolean; error?: string };
  console.log('ok:', iParsed.ok, 'error:', iParsed.error);
  if (!iParsed.ok) failures += 1;

  const ok = failures === 0;
  console.log(ok ? '\nSMOKE_OK' : `\nSMOKE_FAIL (${failures} checks)`);
  await app.close();
  process.exit(ok ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
