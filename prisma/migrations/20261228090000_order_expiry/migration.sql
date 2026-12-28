-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "expiredBoxes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reprocessed" BOOLEAN NOT NULL DEFAULT false;
