-- Product options, variant option assignments, variant images, and configurable line-item customizations.

ALTER TABLE "product_images"
  ADD COLUMN "productVariantId" UUID;

ALTER TABLE "product_images"
  ADD CONSTRAINT "product_images_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "product_images_productVariantId_sortOrder_idx"
  ON "product_images"("productVariantId", "sortOrder");

CREATE TABLE "product_options" (
  "id" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isRequired" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "product_options_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "product_option_values" (
  "id" UUID NOT NULL,
  "optionId" UUID NOT NULL,
  "value" VARCHAR(120) NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_option_values_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "product_variant_option_values" (
  "id" UUID NOT NULL,
  "variantId" UUID NOT NULL,
  "optionId" UUID NOT NULL,
  "optionValueId" UUID NOT NULL,
  CONSTRAINT "product_variant_option_values_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "product_customizations" (
  "id" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "type" VARCHAR(20) NOT NULL DEFAULT 'TEXT',
  "isRequired" BOOLEAN NOT NULL DEFAULT FALSE,
  "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "minLength" INTEGER,
  "maxLength" INTEGER,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "product_customizations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_customizations_type_check" CHECK ("type" IN ('TEXT', 'SELECT', 'BOOLEAN')),
  CONSTRAINT "product_customizations_length_check" CHECK (
    ("minLength" IS NULL OR "minLength" >= 0)
    AND ("maxLength" IS NULL OR "maxLength" >= 0)
    AND ("minLength" IS NULL OR "maxLength" IS NULL OR "minLength" <= "maxLength")
  )
);

CREATE TABLE "product_customization_options" (
  "id" UUID NOT NULL,
  "customizationId" UUID NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "value" VARCHAR(120) NOT NULL,
  "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "product_customization_options_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "cart_items"
  ADD COLUMN "configurationHash" VARCHAR(64) NOT NULL DEFAULT 'default';

DROP INDEX IF EXISTS "cart_items_cartId_productVariantId_key";
CREATE UNIQUE INDEX "cart_items_cartId_productVariantId_configurationHash_key"
  ON "cart_items"("cartId", "productVariantId", "configurationHash");

CREATE TABLE "cart_item_customizations" (
  "id" UUID NOT NULL,
  "cartItemId" UUID NOT NULL,
  "customizationId" UUID NOT NULL,
  "optionId" UUID,
  "inputValue" VARCHAR(500),
  "nameSnapshot" VARCHAR(120) NOT NULL,
  "valueSnapshot" VARCHAR(500) NOT NULL,
  "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT "cart_item_customizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "order_item_customizations" (
  "id" UUID NOT NULL,
  "orderItemId" UUID NOT NULL,
  "customizationId" UUID,
  "optionId" UUID,
  "nameSnapshot" VARCHAR(120) NOT NULL,
  "valueSnapshot" VARCHAR(500) NOT NULL,
  "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT "order_item_customizations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_options_productId_name_key"
  ON "product_options"("productId", "name");
CREATE INDEX "product_options_productId_sortOrder_idx"
  ON "product_options"("productId", "sortOrder");
CREATE UNIQUE INDEX "product_option_values_optionId_value_key"
  ON "product_option_values"("optionId", "value");
CREATE INDEX "product_option_values_optionId_sortOrder_idx"
  ON "product_option_values"("optionId", "sortOrder");
CREATE UNIQUE INDEX "product_variant_option_values_variantId_optionId_key"
  ON "product_variant_option_values"("variantId", "optionId");
CREATE UNIQUE INDEX "product_variant_option_values_variantId_optionValueId_key"
  ON "product_variant_option_values"("variantId", "optionValueId");
CREATE INDEX "product_variant_option_values_optionId_optionValueId_idx"
  ON "product_variant_option_values"("optionId", "optionValueId");
CREATE UNIQUE INDEX "product_customizations_productId_name_key"
  ON "product_customizations"("productId", "name");
CREATE INDEX "product_customizations_productId_isActive_sortOrder_idx"
  ON "product_customizations"("productId", "isActive", "sortOrder");
CREATE UNIQUE INDEX "product_customization_options_customizationId_value_key"
  ON "product_customization_options"("customizationId", "value");
CREATE INDEX "product_customization_options_customizationId_sortOrder_idx"
  ON "product_customization_options"("customizationId", "sortOrder");
CREATE UNIQUE INDEX "cart_item_customizations_cartItemId_customizationId_key"
  ON "cart_item_customizations"("cartItemId", "customizationId");
CREATE INDEX "cart_item_customizations_customizationId_idx"
  ON "cart_item_customizations"("customizationId");
CREATE INDEX "order_item_customizations_orderItemId_idx"
  ON "order_item_customizations"("orderItemId");
CREATE INDEX "order_item_customizations_customizationId_idx"
  ON "order_item_customizations"("customizationId");

ALTER TABLE "product_options"
  ADD CONSTRAINT "product_options_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_option_values"
  ADD CONSTRAINT "product_option_values_optionId_fkey"
  FOREIGN KEY ("optionId") REFERENCES "product_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_variant_option_values"
  ADD CONSTRAINT "product_variant_option_values_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "product_variant_option_values_optionId_fkey"
  FOREIGN KEY ("optionId") REFERENCES "product_options"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "product_variant_option_values_optionValueId_fkey"
  FOREIGN KEY ("optionValueId") REFERENCES "product_option_values"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_customizations"
  ADD CONSTRAINT "product_customizations_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_customization_options"
  ADD CONSTRAINT "product_customization_options_customizationId_fkey"
  FOREIGN KEY ("customizationId") REFERENCES "product_customizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cart_item_customizations"
  ADD CONSTRAINT "cart_item_customizations_cartItemId_fkey"
  FOREIGN KEY ("cartItemId") REFERENCES "cart_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "cart_item_customizations_customizationId_fkey"
  FOREIGN KEY ("customizationId") REFERENCES "product_customizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "cart_item_customizations_optionId_fkey"
  FOREIGN KEY ("optionId") REFERENCES "product_customization_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "order_item_customizations"
  ADD CONSTRAINT "order_item_customizations_orderItemId_fkey"
  FOREIGN KEY ("orderItemId") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_customizations_customizationId_fkey"
  FOREIGN KEY ("customizationId") REFERENCES "product_customizations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "order_item_customizations_optionId_fkey"
  FOREIGN KEY ("optionId") REFERENCES "product_customization_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;
