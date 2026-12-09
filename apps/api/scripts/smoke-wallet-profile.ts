import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';

loadEnv({ path: resolve(__dirname, '../.env') });

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../src/app.module';
import { EntitiesService } from '../src/modules/entities/entities.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const entities = app.get(EntitiesService);
  const p = await entities.getWalletProfile(
    'Ethereum',
    '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  );
  console.log('chain', p.chain);
  for (const [name, section] of Object.entries({
    balances: p.balances,
    pnl: p.pnlSummary,
    counterparties: p.counterparties,
    related: p.related,
    dex: p.dexTrades,
  })) {
    console.log(name, section.ok, section.error);
  }
  await app.close();
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
