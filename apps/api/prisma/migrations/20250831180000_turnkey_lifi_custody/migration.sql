-- AlterTable
ALTER TABLE "trading_accounts" ADD COLUMN IF NOT EXISTS "turnkeySubOrgId" TEXT;
ALTER TABLE "trading_accounts" ADD COLUMN IF NOT EXISTS "turnkeyWalletId" TEXT;

-- Default provider for new rows is SELF_CUSTODY (Prisma schema); existing rows keep their value.

CREATE INDEX IF NOT EXISTS "trading_accounts_turnkeyWalletId_idx" ON "trading_accounts"("turnkeyWalletId");
