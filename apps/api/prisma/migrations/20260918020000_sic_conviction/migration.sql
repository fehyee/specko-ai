-- CreateEnum
CREATE TYPE "ConvictionStatus" AS ENUM ('ACTIVE', 'EXITED', 'REVOKED');

-- CreateTable
CREATE TABLE "convictions" (
    "id" TEXT NOT NULL,
    "publicSlug" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "executionOrderId" TEXT,
    "chain" TEXT NOT NULL,
    "tokenMint" TEXT NOT NULL,
    "tokenSymbol" TEXT NOT NULL,
    "tokenName" TEXT,
    "boughtAt" TIMESTAMP(3) NOT NULL,
    "costUsd" DOUBLE PRECISION,
    "disclosure" JSONB NOT NULL,
    "status" "ConvictionStatus" NOT NULL DEFAULT 'ACTIVE',
    "payloadHash" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "convictions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "convictions_publicSlug_key" ON "convictions"("publicSlug");
CREATE INDEX "convictions_userId_createdAt_idx" ON "convictions"("userId", "createdAt");
CREATE INDEX "convictions_userId_chain_tokenMint_idx" ON "convictions"("userId", "chain", "tokenMint");

ALTER TABLE "convictions" ADD CONSTRAINT "convictions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "convictions" ADD CONSTRAINT "convictions_executionOrderId_fkey" FOREIGN KEY ("executionOrderId") REFERENCES "execution_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
