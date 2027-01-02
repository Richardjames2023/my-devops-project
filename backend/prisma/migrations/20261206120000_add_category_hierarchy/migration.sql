ALTER TABLE "categories"
  ADD COLUMN "parentId" UUID,
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "categories"
  ADD CONSTRAINT "categories_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "categories"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "categories_parentId_sortOrder_name_idx"
  ON "categories"("parentId", "sortOrder", "name");
