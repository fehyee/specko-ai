-- Enforce exclusive SIC ownership of each GMGN-hosted (chain, address).
-- Run quarantine-shared-gmgn-wallets.cjs BEFORE applying if duplicates exist.

CREATE UNIQUE INDEX IF NOT EXISTS "trading_wallets_chain_address_key"
  ON "trading_wallets"("chain", "address");

CREATE INDEX IF NOT EXISTS "trading_wallets_address_idx"
  ON "trading_wallets"("address");
