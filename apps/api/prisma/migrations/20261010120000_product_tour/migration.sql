-- AlterTable
ALTER TABLE "users" ADD COLUMN "productTourCompletedAt" TIMESTAMP(3);

-- Existing accounts have already used the app; only new signups should see the tour.
UPDATE "users" SET "productTourCompletedAt" = "createdAt" WHERE "productTourCompletedAt" IS NULL;
