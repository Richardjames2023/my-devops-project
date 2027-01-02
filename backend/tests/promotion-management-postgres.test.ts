import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Safety check failed: promotion management tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const [
  { createPromotion, getPromotion, listPromotions, listStorefrontPromotions, retirePromotion, updatePromotion },
  { createPromotionSchema, updatePromotionSchema },
  { calculatePromotionsForCheckout, reservePromotionRedemptions },
  { previewPromotion },
  { default: prisma, disconnectDatabase },
] = await Promise.all([
  import("../src/modules/promotions/promotion.service"),
  import("../src/modules/promotions/promotion.validation"),
  import("../src/modules/promotions/promotion-checkout.service"),
  import("../src/modules/promotions/promotion-preview.service"),
  import("../src/infrastructure/prisma/client"),
]);

const pool = new Pool({ connectionString: databaseUrl, max: 3 });
const staffId = randomUUID();
const categoryId = randomUUID();
const productId = randomUUID();
const createdPromotionIds: string[] = [];
const createdOrderIds: string[] = [];

function input(overrides: Record<string, unknown> = {}) {
  return createPromotionSchema.parse({
    name: `Promotion ${randomUUID()}`,
    applicationMethod: "AUTOMATIC",
    discountType: "PERCENTAGE",
    discountValue: "15",
    minimumSubtotal: "0",
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    status: "ACTIVE",
    ...overrides,
  });
}

async function create(overrides: Record<string, unknown> = {}) {
  const promotion = await createPromotion(input(overrides), staffId);
  createdPromotionIds.push(promotion.id);
  return promotion;
}

describe("PostgreSQL promotion management", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }

    await pool.query(
      `INSERT INTO staff_accounts (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'Promotion', 'Manager', 'ACTIVE', NOW(), NOW())`,
      [staffId, `promotion-manager-${staffId}@example.test`],
    );
    await pool.query(
      `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [categoryId, `Promotion Category ${staffId}`, `promotion-category-${staffId}`],
    );
    await pool.query(
      `INSERT INTO products (id, "categoryId", name, slug, "basePrice", "createdAt", "updatedAt")
       VALUES ($1, $2, 'Promotion Test Product', $3, 1250, NOW(), NOW())`,
      [productId, categoryId, `promotion-product-${staffId}`],
    );
  });

  afterAll(async () => {
    if (createdOrderIds.length) {
      await pool.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [createdOrderIds]);
    }
    if (createdPromotionIds.length) {
      await pool.query(
        `DELETE FROM audit_logs WHERE entity = 'Promotion' AND "entityId" = ANY($1::text[])`,
        [createdPromotionIds],
      );
      await pool.query("DELETE FROM promotions WHERE id = ANY($1::uuid[])", [createdPromotionIds]);
    }
    await pool.query("DELETE FROM products WHERE id = $1", [productId]);
    await pool.query("DELETE FROM categories WHERE id = $1", [categoryId]);
    await pool.query("DELETE FROM staff_accounts WHERE id = $1", [staffId]);
    await disconnectDatabase();
    await pool.end();
  });

  it("creates automatic campaigns with product and category targeting and records an audit entry", async () => {
    const promotion = await create({ productIds: [productId], categoryIds: [categoryId] });

    expect(promotion).toMatchObject({
      applicationMethod: "AUTOMATIC",
      code: null,
      discountType: "PERCENTAGE",
    });
    expect(promotion.discountValue?.toString()).toBe("15");
    expect(promotion.productTargets.map((target) => target.productId)).toEqual([productId]);
    expect(promotion.categoryTargets.map((target) => target.categoryId)).toEqual([categoryId]);

    const audit = await pool.query(
      `SELECT action, "newValues" FROM audit_logs
       WHERE entity = 'Promotion' AND "entityId" = $1 AND action = 'PROMOTION_CREATED'`,
      [promotion.id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].newValues).toMatchObject({
      name: promotion.name,
      applicationMethod: "AUTOMATIC",
      productIds: [productId],
      categoryIds: [categoryId],
    });
  });

  it("normalizes code-based campaigns and rejects duplicate codes", async () => {
    const code = `SAVE-${randomUUID().slice(0, 8)}`;
    const first = await create({
      applicationMethod: "CODE",
      code: code.toLowerCase(),
      discountType: "FIXED_AMOUNT",
      discountValue: "250.00",
    });
    expect(first.code).toBe(code.toUpperCase());

    await expect(create({
      applicationMethod: "CODE",
      code,
      discountType: "FIXED_AMOUNT",
      discountValue: "100",
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rejects invalid campaign combinations and invalid target references", async () => {
    expect(() => input({
      applicationMethod: "CODE",
      code: null,
    })).toThrow();

    expect(() => input({
      discountType: "FREE_DELIVERY",
      discountValue: "10",
    })).toThrow();

    await expect(create({ productIds: [randomUUID()] })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("loads campaigns with targets and supports status and application-method filters", async () => {
    const automatic = await create({ status: "ACTIVE" });
    const codeBased = await create({
      applicationMethod: "CODE",
      code: `FILTER-${randomUUID().slice(0, 8)}`,
      status: "DRAFT",
    });

    await expect(getPromotion(automatic.id)).resolves.toMatchObject({
      id: automatic.id,
      productTargets: [],
      categoryTargets: [],
    });

    const active = await listPromotions({
      page: 1,
      limit: 100,
      status: "ACTIVE",
      applicationMethod: "AUTOMATIC",
    });
    expect(active.promotions.some((item) => item.id === automatic.id)).toBe(true);
    expect(active.promotions.some((item) => item.id === codeBased.id)).toBe(false);
    expect(active.pagination.total).toBeGreaterThanOrEqual(1);
  });

  it("validates the effective state during partial updates instead of only validating supplied fields", async () => {
    const code = `PATCH-${randomUUID().slice(0, 8)}`;
    const promotion = await create({
      applicationMethod: "CODE",
      code,
      discountType: "FIXED_AMOUNT",
      discountValue: "300",
    });

    const methodOnly = updatePromotionSchema.parse({ applicationMethod: "AUTOMATIC" });
    await expect(updatePromotion(promotion.id, methodOnly, staffId)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("clear the code"),
    });

    const typeOnly = updatePromotionSchema.parse({ discountType: "FREE_DELIVERY" });
    await expect(updatePromotion(promotion.id, typeOnly, staffId)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("discount value"),
    });

    const validSwitch = updatePromotionSchema.parse({
      applicationMethod: "AUTOMATIC",
      code: null,
      discountType: "FREE_DELIVERY",
      discountValue: null,
      maxDiscountAmount: null,
    });
    const updated = await updatePromotion(promotion.id, validSwitch, staffId);
    expect(updated).toMatchObject({
      applicationMethod: "AUTOMATIC",
      code: null,
      discountType: "FREE_DELIVERY",
      discountValue: null,
      maxDiscountAmount: null,
    });
  });

  it("rejects invalid date ranges during partial updates", async () => {
    const promotion = await create();
    expect(() => updatePromotionSchema.parse({
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 60_000).toISOString(),
    })).toThrow();
  });

  it("does not lower a global usage limit below active reservations and redemptions", async () => {
    const promotion = await create({ usageLimit: 5 });
    const reservedOrderId = randomUUID();
    const redeemedOrderId = randomUUID();
    createdOrderIds.push(reservedOrderId, redeemedOrderId);
    await pool.query(
      `INSERT INTO orders (id, "orderNumber", subtotal, "totalAmount", "shippingAddress", "createdAt", "updatedAt")
       VALUES
         ($1, $2, 1000, 1000, '{}'::jsonb, NOW(), NOW()),
         ($3, $4, 1000, 1000, '{}'::jsonb, NOW(), NOW())`,
      [
        reservedOrderId,
        `PROMOTION-TEST-${reservedOrderId}`,
        redeemedOrderId,
        `PROMOTION-TEST-${redeemedOrderId}`,
      ],
    );
    await pool.query(
      `INSERT INTO promotion_redemptions
       (id, "promotionId", "orderId", "customerKeyHash", "discountAmount", status, "expiresAt", "createdAt", "updatedAt")
       VALUES
         ($1, $2, $3, $4, 100, 'RESERVED', NOW() + INTERVAL '15 minutes', NOW(), NOW()),
         ($5, $2, $6, $7, 100, 'REDEEMED', NULL, NOW(), NOW())`,
      [
        randomUUID(),
        promotion.id,
        reservedOrderId,
        `customer-a-${randomUUID()}`,
        randomUUID(),
        redeemedOrderId,
        `customer-b-${randomUUID()}`,
      ],
    );

    const lowerLimit = updatePromotionSchema.parse({ usageLimit: 1 });
    await expect(updatePromotion(promotion.id, lowerLimit, staffId)).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining("existing reservations and redemptions"),
    });
  });

  it("applies automatic discounts only to targeted cart lines", async () => {
    await create({ productIds: [productId], discountValue: "15", priority: 1000 });
    const Decimal = (await import("@prisma/client")).Prisma.Decimal;
    const result = await prisma.$transaction(tx => calculatePromotionsForCheckout(tx, {
      subtotal: new Decimal(1500),
      deliveryFee: new Decimal(100),
      customerKey: "user:promotion-checkout-target-test",
      items: [
        { productId, categoryId, quantity: 1, totalPrice: new Decimal(1000), discountAmount: new Decimal(0) },
        { productId: randomUUID(), categoryId: randomUUID(), quantity: 1, totalPrice: new Decimal(500), discountAmount: new Decimal(0) },
      ],
    }));
    expect(result.discountAmount.toString()).toBe("150");
    expect(result.items[0]?.totalPrice.toString()).toBe("850");
    expect(result.items[1]?.totalPrice.toString()).toBe("500");
    expect(result.appliedPromotions).toHaveLength(1);
  });

  it("applies a supplied promotion code and calculates free delivery separately", async () => {
    const code = `SHIP-${randomUUID().slice(0, 8)}`;
    await create({
      applicationMethod: "CODE",
      code,
      discountType: "FREE_DELIVERY",
      discountValue: null,
      maxDiscountAmount: null,
      priority: 1000,
    });
    // Keep this test isolated from automatic campaigns created by earlier
    // tests; those campaigns may intentionally be non-stackable.
    await pool.query(
      `UPDATE promotions SET status = 'PAUSED'
       WHERE "applicationMethod" = 'AUTOMATIC' AND status = 'ACTIVE'`,
    );
    const Decimal = (await import("@prisma/client")).Prisma.Decimal;
    const result = await prisma.$transaction(tx => calculatePromotionsForCheckout(tx, {
      promotionCode: code.toLowerCase(),
      subtotal: new Decimal(1200),
      deliveryFee: new Decimal(750),
      customerKey: "guest:promotion-checkout-delivery@example.test",
      items: [
        { productId, categoryId, quantity: 1, totalPrice: new Decimal(1200), discountAmount: new Decimal(0) },
      ],
    }));
    expect(result.discountAmount.toString()).toBe("0");
    expect(result.deliveryDiscountAmount.toString()).toBe("750");
    expect(result.appliedPromotions[0]?.promotion.code).toBe(code.toUpperCase());
  });

  it("rejects a supplied promotion code when the cart does not meet its minimum subtotal", async () => {
    const code = `MIN-${randomUUID().slice(0, 8)}`;
    await create({
      applicationMethod: "CODE",
      code,
      minimumSubtotal: "2000",
      discountType: "FIXED_AMOUNT",
      discountValue: "100",
      priority: 1000,
    });
    const Decimal = (await import("@prisma/client")).Prisma.Decimal;
    await expect(prisma.$transaction(tx => calculatePromotionsForCheckout(tx, {
      promotionCode: code,
      subtotal: new Decimal(1000),
      deliveryFee: new Decimal(100),
      customerKey: "user:promotion-checkout-minimum-test",
      items: [
        { productId, categoryId, quantity: 1, totalPrice: new Decimal(1000), discountAmount: new Decimal(0) },
      ],
    }))).rejects.toMatchObject({ statusCode: 422 });
  });

  it("reserves applied campaigns against the created order", async () => {
    const promotion = await create({ productIds: [productId], discountValue: "10", priority: 1000 });
    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await pool.query(
      `INSERT INTO orders (id, "orderNumber", subtotal, "totalAmount", "shippingAddress", "createdAt", "updatedAt")
       VALUES ($1, $2, 1000, 900, '{}'::jsonb, NOW(), NOW())`,
      [orderId, `PROMOTION-RESERVE-${orderId}`],
    );
    // Other active campaigns from preceding tests must not shadow this
    // campaign through the non-stackable priority rule.
    await pool.query(
      `UPDATE promotions SET status = 'PAUSED'
       WHERE id <> $1 AND status = 'ACTIVE'`,
      [promotion.id],
    );
    const Decimal = (await import("@prisma/client")).Prisma.Decimal;
    await prisma.$transaction(async tx => {
      const result = await calculatePromotionsForCheckout(tx, {
        subtotal: new Decimal(1000),
        deliveryFee: new Decimal(100),
        customerKey: "user:promotion-redemption-reservation-test",
        items: [
          { productId, categoryId, quantity: 1, totalPrice: new Decimal(1000), discountAmount: new Decimal(0) },
        ],
      });
      await reservePromotionRedemptions(tx, orderId, result);
    });
    const redemption = await pool.query(
      `SELECT status, "discountAmount", "expiresAt" FROM promotion_redemptions
       WHERE "promotionId" = $1 AND "orderId" = $2`,
      [promotion.id, orderId],
    );
    expect(redemption.rows).toHaveLength(1);
    expect(redemption.rows[0]).toMatchObject({ status: "RESERVED", discountAmount: "100.00" });
    expect(redemption.rows[0].expiresAt).not.toBeNull();
  });


  it("previews active campaigns using current product base prices without reserving redemptions", async () => {
    await pool.query(
      `UPDATE promotions SET status = 'PAUSED'
       WHERE "applicationMethod" = 'AUTOMATIC' AND status = 'ACTIVE'`,
    );
    const promotion = await create({
      productIds: [productId],
      discountType: "PERCENTAGE",
      discountValue: "10",
      priority: 1000,
    });

    const preview = await previewPromotion({
      items: [{ productId, quantity: 2 }],
      deliveryFee: "100.00",
    }, staffId);

    expect(preview.subtotal.toString()).toBe("2500");
    expect(preview.discountAmount.toString()).toBe("250");
    expect(preview.deliveryDiscountAmount.toString()).toBe("0");
    expect(preview.totalAmount.toString()).toBe("2350");
    expect(preview.items[0]).toMatchObject({
      productId,
      productName: "Promotion Test Product",
      quantity: 2,
    });
    expect(preview.appliedPromotions.map(item => item.id)).toEqual([promotion.id]);

    const redemptions = await pool.query(
      `SELECT id FROM promotion_redemptions WHERE "promotionId" = $1`,
      [promotion.id],
    );
    expect(redemptions.rows).toHaveLength(0);
  });


  it("retires campaigns without deleting redemption history or valid in-flight reservations", async () => {
    const promotion = await create({ priority: 1000 });
    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await pool.query(
      `INSERT INTO orders (id, "orderNumber", subtotal, "totalAmount", "shippingAddress", "createdAt", "updatedAt")
       VALUES ($1, $2, 1000, 900, '{}'::jsonb, NOW(), NOW())`,
      [orderId, `PROMOTION-RETIRE-${orderId}`],
    );
    const redemptionId = randomUUID();
    await pool.query(
      `INSERT INTO promotion_redemptions
       (id, "promotionId", "orderId", "customerKeyHash", "discountAmount", status, "expiresAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 100, 'RESERVED', NOW() + INTERVAL '15 minutes', NOW(), NOW())`,
      [redemptionId, promotion.id, orderId, `retire-customer-${randomUUID()}`],
    );

    const retired = await retirePromotion(promotion.id, staffId);
    expect(retired.status).toBe("ENDED");
    expect(retired._count.redemptions).toBe(1);

    const redemption = await pool.query(
      `SELECT status FROM promotion_redemptions WHERE id = $1`,
      [redemptionId],
    );
    expect(redemption.rows[0]?.status).toBe("RESERVED");

    const audit = await pool.query(
      `SELECT action, "oldValues", "newValues" FROM audit_logs
       WHERE entity = 'Promotion' AND "entityId" = $1 AND action = 'PROMOTION_RETIRED'`,
      [promotion.id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].oldValues).toMatchObject({ status: "ACTIVE" });
    expect(audit.rows[0].newValues).toMatchObject({ status: "ENDED" });

    const repeated = await retirePromotion(promotion.id, staffId);
    expect(repeated.status).toBe("ENDED");
    const repeatedAudit = await pool.query(
      `SELECT id FROM audit_logs
       WHERE entity = 'Promotion' AND "entityId" = $1 AND action = 'PROMOTION_RETIRED'`,
      [promotion.id],
    );
    expect(repeatedAudit.rows).toHaveLength(1);
  });

  it("returns only eligible automatic percentage campaigns with capped product markdowns", async () => {
    await pool.query("UPDATE promotions SET status = 'PAUSED' WHERE status = 'ACTIVE'");
    const promotion = await create({
      productIds: [productId],
      discountValue: "20",
      maxDiscountAmount: "100",
      priority: 1000,
      isFeatured: true,
      storefrontPriority: 75,
    });

    const codePromotion = await create({
      applicationMethod: "CODE",
      code: `STOREFRONT-${randomUUID().slice(0, 8)}`,
      productIds: [productId],
      discountType: "PERCENTAGE",
      discountValue: "10",
      priority: 999,
    });

    const feed = await listStorefrontPromotions();
    const matching = feed.filter((entry) => entry.promotionId === promotion.id);

    expect(matching).toHaveLength(1);
    expect(matching[0]).toMatchObject({
      promotionId: promotion.id,
      isFeatured: true,
      storefrontPriority: 75,
      discountType: "PERCENTAGE",
      discountValue: 20,
      maxDiscountAmount: "100.00",
      product: {
        id: productId,
        name: "Promotion Test Product",
        price: "1250.00",
        promotionalPrice: "1150.00",
        discountAmount: "100.00",
        image: null,
      },
    });
    expect(feed.some((entry) => entry.promotionId === codePromotion.id)).toBe(false);
  });

  it("records old and new values when a campaign is updated", async () => {
    const promotion = await create({ name: "Promotion before update", priority: 1 });
    const update = updatePromotionSchema.parse({ name: "Promotion after update", priority: 5 });
    const result = await updatePromotion(promotion.id, update, staffId);

    expect(result).toMatchObject({ name: "Promotion after update", priority: 5 });
    const audit = await pool.query(
      `SELECT "oldValues", "newValues" FROM audit_logs
       WHERE entity = 'Promotion' AND "entityId" = $1 AND action = 'PROMOTION_UPDATED'`,
      [promotion.id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].oldValues).toMatchObject({ name: "Promotion before update", priority: 1 });
    expect(audit.rows[0].newValues).toMatchObject({ name: "Promotion after update", priority: 5 });
  });
});
