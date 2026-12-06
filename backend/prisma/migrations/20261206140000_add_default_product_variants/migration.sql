-- Add an explicit marker for the single default variant per product.
ALTER TABLE "product_variants"
ADD COLUMN "isDefault" BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing variants without inventory must also satisfy the new invariant.
INSERT INTO "inventory" (
  "id",
  "productVariantId",
  "quantity",
  "reservedQuantity",
  "quarantineQuantity",
  "lowStockThreshold",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid(),
  pv."id",
  0,
  0,
  0,
  5,
  NOW(),
  NOW()
FROM "product_variants" pv
LEFT JOIN "inventory" i ON i."productVariantId" = pv."id"
WHERE i."id" IS NULL;

-- Backfill a default variant only for products that have never had variants.
WITH products_without_variants AS (
  SELECT p."id", p."basePrice"
  FROM "products" p
  WHERE NOT EXISTS (
    SELECT 1
    FROM "product_variants" pv
    WHERE pv."productId" = p."id"
  )
),
created_variants AS (
  INSERT INTO "product_variants" (
    "id",
    "productId",
    "sku",
    "name",
    "price",
    "isDefault",
    "isActive",
    "createdAt",
    "updatedAt"
  )
  SELECT
    gen_random_uuid(),
    p."id",
    'DEFAULT-' || gen_random_uuid()::text,
    'Default',
    p."basePrice",
    TRUE,
    TRUE,
    NOW(),
    NOW()
  FROM products_without_variants p
  RETURNING "id"
)
INSERT INTO "inventory" (
  "id",
  "productVariantId",
  "quantity",
  "reservedQuantity",
  "quarantineQuantity",
  "lowStockThreshold",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid(),
  v."id",
  0,
  0,
  0,
  5,
  NOW(),
  NOW()
FROM created_variants v;

-- A product can have at most one explicitly designated default variant.
CREATE UNIQUE INDEX "product_variants_one_default_per_product"
ON "product_variants" ("productId")
WHERE "isDefault" = TRUE;
