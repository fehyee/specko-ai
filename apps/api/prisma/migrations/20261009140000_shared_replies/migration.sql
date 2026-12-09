-- CreateEnum
CREATE TYPE "SharedReplySource" AS ENUM ('ASK', 'INVESTIGATE');

-- CreateTable
CREATE TABLE "shared_replies" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "SharedReplySource" NOT NULL,
    "messageId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_replies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shared_replies_messageId_key" ON "shared_replies"("messageId");
CREATE INDEX "shared_replies_userId_idx" ON "shared_replies"("userId");

ALTER TABLE "shared_replies" ADD CONSTRAINT "shared_replies_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
