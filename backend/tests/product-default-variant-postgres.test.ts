import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
const parsedUrl = new URL(databaseUrl);
if (parsedUrl.pathname !== "/shop_db_test") {
  throw new Error("Safety check failed: product variant tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const { createProduct, updateProduct } = await import("../src/modules/products/product.service");
const { createProductVariant } = await import("../src/modules/products/product-variant.service");
const { disconnectDatabase } = await import("../src/infrastructure/prisma/client");

describe("PostgreSQL default product variant lifecycle", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }
  });

  afterAll(async () => {
    await disconnectDatabase();
    await pool.end();
  });

  it("creates a default variant and zero-stock inventory atomically for a simple product", async () => {
    const categoryId = randomUUID();
    const slug = `default-variant-${randomUUID()}`;
    let productId: string | undefined;

    try {
      await pool.query(
        `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [categoryId, `Default Variant Category ${categoryId}`, `category-${categoryId}`],
      );

      const product = await createProduct({
        categoryId,
        name: "Simple product",
        slug,
        description: "Default variant integration test",
        basePrice: "1250.50",
        hasWarranty: true,
        warrantyDuration: 12,
        warrantyTerms: "Manufacturer warranty",
      });
      productId = product.id;

      expect(product.variants).toHaveLength(1);
      expect(product.variants[0]).toMatchObject({
        name: "Default",
        isDefault: true,
        hasWarranty: null,
        inventory: {
          quantity: 0,
          reservedQuantity: 0,
          quarantineQuantity: 0,
          lowStockThreshold: 5,
        },
      });
      expect(product.variants[0]?.price.toString()).toBe("1250.50");

      const stored = await pool.query(
        `SELECT pv."isDefault", pv.price, i.quantity
         FROM product_variants pv
         INNER JOIN inventory i ON i."productVariantId" = pv.id
         WHERE pv."productId" = $1`,
        [product.id],
      );
      expect(stored.rows).toHaveLength(1);
      expect(stored.rows[0]).toMatchObject({
        isDefault: true,
        price: "1250.50",
        quantity: 0,
      });
    } finally {
      if (productId) {
        await pool.query(`DELETE FROM products WHERE id = $1`, [productId]);
      }
      await pool.query(`DELETE FROM categories WHERE id = $1`, [categoryId]);
    }
  });

  it("syncs basePrice changes to the default variant without changing explicit variant prices", async () => {
    const categoryId = randomUUID();
    const slug = `default-variant-price-sync-${randomUUID()}`;
    let productId: string | undefined;

    try {
      await pool.query(
        `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [categoryId, `Default Variant Price Category ${categoryId}`, `category-${categoryId}`],
      );

      const product = await createProduct({
        categoryId,
        name: "Price sync product",
        slug,
        basePrice: "1250.50",
        hasWarranty: false,
      });
      productId = product.id;

      const explicitVariant = await createProductVariant({
        productId,
        sku: `PRICE-SYNC-${randomUUID()}`,
        name: "Blue / Large",
        price: "550.00",
      });

      await updateProduct(productId, { basePrice: "1600.75" });

      const stored = await pool.query(
        `SELECT pv."isDefault", pv.price::text AS price
         FROM product_variants pv
         WHERE pv."productId" = $1
         ORDER BY pv."isDefault" DESC, pv.sku ASC`,
        [productId],
      );

      expect(stored.rows).toHaveLength(2);
      expect(stored.rows).toEqual(
        expect.arrayContaining([
          { isDefault: true, price: "1600.75" },
          { isDefault: false, price: "550.00" },
        ]),
      );
      expect(explicitVariant.isDefault).toBe(false);
    } finally {
      if (productId) {
        await pool.query(`DELETE FROM products WHERE id = $1`, [productId]);
      }
      await pool.query(`DELETE FROM categories WHERE id = $1`, [categoryId]);
    }
  });

  it("creates zero-stock inventory automatically for an additional variant", async () => {
    const categoryId = randomUUID();
    const slug = `variant-inventory-${randomUUID()}`;
    let productId: string | undefined;

    try {
      await pool.query(
        `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [categoryId, `Variant Inventory Category ${categoryId}`, `category-${categoryId}`],
      );

      const product = await createProduct({
        categoryId,
        name: "Configurable product",
        slug,
        basePrice: "500",
        hasWarranty: false,
      });
      productId = product.id;

      const variant = await createProductVariant({
        productId,
        sku: `VARIANT-${randomUUID()}`,
        name: "Blue / Large",
        price: "550",
      });

      expect(variant).toMatchObject({
        name: "Blue / Large",
        isDefault: false,
        inventory: {
          quantity: 0,
          reservedQuantity: 0,
          quarantineQuantity: 0,
          lowStockThreshold: 5,
        },
      });
    } finally {
      if (productId) {
        await pool.query(`DELETE FROM products WHERE id = $1`, [productId]);
      }
      await pool.query(`DELETE FROM categories WHERE id = $1`, [categoryId]);
    }
  });
});
