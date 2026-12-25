-- Existing orders keep their rate and become quantity 1.
ALTER TABLE "Order" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "OrderBox" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "accountName" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "trackingNumber" TEXT,
    "carrier" TEXT,

    CONSTRAINT "OrderBox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderBox_orderId_position_key" ON "OrderBox"("orderId", "position");

ALTER TABLE "OrderBox" ADD CONSTRAINT "OrderBox_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every order that was already processed gets one box holding its account, price and tracking.
INSERT INTO "OrderBox" ("id", "orderId", "position", "accountName", "price", "trackingNumber", "carrier")
SELECT gen_random_uuid()::text, "id", 1, "accountName", COALESCE("purchasePrice", 0), "trackingNumber", "carrier"
FROM "Order"
WHERE "accountName" IS NOT NULL;
