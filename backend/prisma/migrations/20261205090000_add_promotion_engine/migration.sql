CREATE TYPE "PromotionStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'ENDED');
CREATE TYPE "PromotionApplicationMethod" AS ENUM ('AUTOMATIC', 'CODE');
CREATE TYPE "PromotionDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_DELIVERY');
CREATE TYPE "PromotionRedemptionStatus" AS ENUM ('RESERVED', 'REDEEMED', 'RELEASED');

CREATE TABLE "promotions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "applicationMethod" "PromotionApplicationMethod" NOT NULL DEFAULT 'AUTOMATIC',
    "code" TEXT,
    "discountType" "PromotionDiscountType" NOT NULL,
    "discountValue" DECIMAL(12,2),
    "maxDiscountAmount" DECIMAL(12,2),
    "minimumSubtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "minimumQuantity" INTEGER,
    "usageLimit" INTEGER,
    "perCustomerLimit" INTEGER,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "isStackable" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "PromotionStatus" NOT NULL DEFAULT 'DRAFT',
    "createdByStaffAccountId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promotions_discount_value_check" CHECK (
      ("discountType" = 'FREE_DELIVERY' AND "discountValue" IS NULL) OR
      ("discountType" <> 'FREE_DELIVERY' AND "discountValue" IS NOT NULL AND "discountValue" > 0)
    ),
    CONSTRAINT "promotions_date_range_check" CHECK ("endsAt" > "startsAt"),
    CONSTRAINT "promotions_limits_check" CHECK (
      ("minimumQuantity" IS NULL OR "minimumQuantity" > 0) AND
      ("usageLimit" IS NULL OR "usageLimit" > 0) AND
      ("perCustomerLimit" IS NULL OR "perCustomerLimit" > 0)
    ),
    CONSTRAINT "promotions_percentage_check" CHECK (
      "discountType" <> 'PERCENTAGE' OR "discountValue" <= 100
    ),
    CONSTRAINT "promotions_application_code_check" CHECK (
      ("applicationMethod" = 'AUTOMATIC' AND "code" IS NULL) OR
      ("applicationMethod" = 'CODE' AND "code" IS NOT NULL)
    ),
    CONSTRAINT "promotions_createdByStaffAccountId_fkey"
      FOREIGN KEY ("createdByStaffAccountId") REFERENCES "staff_accounts"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "promotions_code_key" ON "promotions"("code");
CREATE INDEX "promotions_status_applicationMethod_startsAt_endsAt_priority_idx"
  ON "promotions"("status", "applicationMethod", "startsAt", "endsAt", "priority");
CREATE INDEX "promotions_createdByStaffAccountId_createdAt_idx"
  ON "promotions"("createdByStaffAccountId", "createdAt");

CREATE TABLE "promotion_products" (
    "promotionId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("promotionId", "productId"),
    CONSTRAINT "promotion_products_promotionId_fkey"
      FOREIGN KEY ("promotionId") REFERENCES "promotions"("id")
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "promotion_products_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "products"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "promotion_products_productId_idx" ON "promotion_products"("productId");

CREATE TABLE "promotion_categories" (
    "promotionId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_categories_pkey" PRIMARY KEY ("promotionId", "categoryId"),
    CONSTRAINT "promotion_categories_promotionId_fkey"
      FOREIGN KEY ("promotionId") REFERENCES "promotions"("id")
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "promotion_categories_categoryId_fkey"
      FOREIGN KEY ("categoryId") REFERENCES "categories"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "promotion_categories_categoryId_idx" ON "promotion_categories"("categoryId");

CREATE TABLE "promotion_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "promotionId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "customerKeyHash" TEXT NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "deliveryDiscountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "PromotionRedemptionStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMP(3),
    "redeemedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "promotion_redemptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promotion_redemptions_promotionId_fkey"
      FOREIGN KEY ("promotionId") REFERENCES "promotions"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "promotion_redemptions_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "orders"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "promotion_redemptions_promotionId_orderId_key"
  ON "promotion_redemptions"("promotionId", "orderId");
CREATE INDEX "promotion_redemptions_promotionId_status_idx"
  ON "promotion_redemptions"("promotionId", "status");
CREATE INDEX "promotion_redemptions_promotionId_customerKeyHash_status_idx"
  ON "promotion_redemptions"("promotionId", "customerKeyHash", "status");
CREATE INDEX "promotion_redemptions_status_expiresAt_idx"
  ON "promotion_redemptions"("status", "expiresAt");
