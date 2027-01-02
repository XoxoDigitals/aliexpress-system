-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "orderDate" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Existing orders start with the day they were entered, in Pakistan time.
UPDATE "Order" SET "orderDate" = ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Karachi')::date;

-- CreateIndex
CREATE INDEX "Order_clientId_orderDate_idx" ON "Order"("clientId", "orderDate");
