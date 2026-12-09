-- CreateEnum
CREATE TYPE "TelegramDestinationKind" AS ENUM ('DM', 'GROUP', 'CHANNEL');

-- CreateTable
CREATE TABLE "telegram_links" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "telegramUsername" TEXT,
    "telegramFirstName" TEXT,
    "dmChatId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "telegram_links_userId_key" ON "telegram_links"("userId");
CREATE UNIQUE INDEX "telegram_links_telegramUserId_key" ON "telegram_links"("telegramUserId");

ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "telegram_link_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_link_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "telegram_link_tokens_tokenHash_key" ON "telegram_link_tokens"("tokenHash");
CREATE INDEX "telegram_link_tokens_userId_idx" ON "telegram_link_tokens"("userId");

ALTER TABLE "telegram_link_tokens" ADD CONSTRAINT "telegram_link_tokens_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "telegram_bot_settings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "autoPost" BOOLEAN NOT NULL DEFAULT false,
    "notifyOnFill" BOOLEAN NOT NULL DEFAULT true,
    "postToDm" BOOLEAN NOT NULL DEFAULT true,
    "skipStables" BOOLEAN NOT NULL DEFAULT true,
    "minUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mintAllowlist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mintBlocklist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sizeMode" TEXT NOT NULL DEFAULT 'bucket',
    "liveStatus" BOOLEAN NOT NULL DEFAULT true,
    "showPnl" BOOLEAN NOT NULL DEFAULT false,
    "noteTemplate" TEXT,
    "captionTemplate" TEXT NOT NULL DEFAULT E'Called {symbol} on SIC\nVerified buy by @{handle} · wallet private\n{url}',
    "includePrice" BOOLEAN NOT NULL DEFAULT true,
    "includeMcap" BOOLEAN NOT NULL DEFAULT true,
    "quietHoursStart" TEXT,
    "quietHoursEnd" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_bot_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "telegram_bot_settings_userId_key" ON "telegram_bot_settings"("userId");

ALTER TABLE "telegram_bot_settings" ADD CONSTRAINT "telegram_bot_settings_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "telegram_destinations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "kind" "TelegramDestinationKind" NOT NULL,
    "title" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_destinations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "telegram_destinations_userId_chatId_key" ON "telegram_destinations"("userId", "chatId");
CREATE INDEX "telegram_destinations_chatId_idx" ON "telegram_destinations"("chatId");

ALTER TABLE "telegram_destinations" ADD CONSTRAINT "telegram_destinations_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "convictions_executionOrderId_idx" ON "convictions"("executionOrderId");
