ALTER TABLE "promotions"
  ADD COLUMN "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "storefrontPriority" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "promotions_isFeatured_storefrontPriority_idx"
  ON "promotions" ("isFeatured", "storefrontPriority" DESC);
