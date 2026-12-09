ALTER TABLE "users" ADD COLUMN "totpEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "totpSecretEnc" TEXT;
ALTER TABLE "users" ADD COLUMN "totpPendingEnc" TEXT;
ALTER TABLE "users" ADD COLUMN "totpLastStep" INTEGER;
