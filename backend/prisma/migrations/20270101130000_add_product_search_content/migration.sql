ALTER TABLE "products"
  ADD COLUMN "shortDescription" VARCHAR(320),
  ADD COLUMN "seoTitle" VARCHAR(70),
  ADD COLUMN "seoDescription" VARCHAR(180);

-- Preserve existing descriptions as the initial short summary for legacy products.
-- Admins can refine the short summary and full description independently.
UPDATE "products"
SET "shortDescription" = LEFT(BTRIM("description"), 320)
WHERE "description" IS NOT NULL AND BTRIM("description") <> '';
