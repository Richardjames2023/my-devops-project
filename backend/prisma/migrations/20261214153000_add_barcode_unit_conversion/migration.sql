ALTER TABLE "product_variant_barcodes"
  ADD COLUMN "unitsPerPackage" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "product_variant_barcodes"
  ADD CONSTRAINT "product_variant_barcodes_unitsPerPackage_check"
  CHECK ("unitsPerPackage" > 0);
