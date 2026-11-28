import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required");
}

const parsedUrl = new URL(databaseUrl);

if (parsedUrl.pathname !== "/shop_db_test") {
  throw new Error(
    "Safety check failed: return quantity tests may only use shop_db_test",
  );
}

process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 2 });

const { createReturnRequest, listGuestReturnRequests, getGuestReturnRequest, disconnectDatabase } = await import(
  "../src/modules/return/return.service"
).then(async (service) => {
  const database = await import("../src/infrastructure/prisma/client");
  return {
    createReturnRequest: service.createReturnRequest,
    listGuestReturnRequests: service.listGuestReturnRequests,
    getGuestReturnRequest: service.getGuestReturnRequest,
    disconnectDatabase: database.disconnectDatabase,
  };
});
const { getReturnEligibility } = await import(
  "../src/modules/return/return-eligibility.service"
);

interface Fixture {
  userId: string;
  categoryId: string;
  productId: string;
  variantId: string;
  orderId: string;
  orderItemId: string;
  fulfillmentId: string;
  deliveredPackageId: string;
  undeliveredPackageId: string;
  deliveredDeliveryId: string;
  undeliveredDeliveryId: string;
}

async function createFixture(): Promise<Fixture> {
  const fixture: Fixture = {
    userId: randomUUID(),
    categoryId: randomUUID(),
    productId: randomUUID(),
    variantId: randomUUID(),
    orderId: randomUUID(),
    orderItemId: randomUUID(),
    fulfillmentId: randomUUID(),
    deliveredPackageId: randomUUID(),
    undeliveredPackageId: randomUUID(),
    deliveredDeliveryId: randomUUID(),
    undeliveredDeliveryId: randomUUID(),
  };

  try {
    await pool.query(
      `INSERT INTO users
       (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
      [fixture.userId, `return-${fixture.userId}@test.local`, "test-hash", "Return", "Tester"],
    );

    await pool.query(
      `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [fixture.categoryId, `Return Test ${fixture.categoryId}`, `return-test-${fixture.categoryId}`],
    );

    await pool.query(
      `INSERT INTO products
       (id, "categoryId", name, slug, "basePrice", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 100, NOW(), NOW())`,
      [fixture.productId, fixture.categoryId, "Return Test Product", `return-product-${fixture.productId}`],
    );

    await pool.query(
      `INSERT INTO product_variants
       (id, "productId", sku, name, price, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 100, NOW(), NOW())`,
      [fixture.variantId, fixture.productId, `RETURN-${fixture.variantId}`, "Return Test Variant"],
    );

    await pool.query(
      `INSERT INTO orders
       (id, "userId", "orderNumber", status, subtotal, "discountAmount",
        "deliveryFee", "totalAmount", currency, "shippingAddress", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'FULFILLED', 300, 0, 0, 300, 'NGN', $4, NOW(), NOW())`,
      [fixture.orderId, fixture.userId, `RETURN-${fixture.orderId}`, JSON.stringify({ fullName: "Return Tester" })],
    );

    await pool.query(
      `INSERT INTO order_items
       (id, "orderId", "productVariantId", "productName", "variantName", sku,
        quantity, "unitPrice", "totalPrice", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, 3, 100, 300, NOW())`,
      [fixture.orderItemId, fixture.orderId, fixture.variantId, "Return Test Product", "Return Test Variant", `RETURN-${fixture.variantId}`],
    );

    await pool.query(
      `INSERT INTO fulfillments (id, "orderId", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'PARTIALLY_FULFILLED', NOW(), NOW())`,
      [fixture.fulfillmentId, fixture.orderId],
    );

    await pool.query(
      `INSERT INTO packages (id, "fulfillmentId", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'DELIVERED', NOW(), NOW()), ($3, $2, 'IN_TRANSIT', NOW(), NOW())`,
      [fixture.deliveredPackageId, fixture.fulfillmentId, fixture.undeliveredPackageId],
    );

    await pool.query(
      `INSERT INTO package_items (id, "packageId", "orderItemId", quantity, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 1, NOW(), NOW()), ($4, $5, $3, 2, NOW(), NOW())`,
      [randomUUID(), fixture.deliveredPackageId, fixture.orderItemId, randomUUID(), fixture.undeliveredPackageId],
    );

    await pool.query(
      `INSERT INTO deliveries (id, "packageId", status, "deliveredAt")
       VALUES ($1, $2, 'DELIVERED', NOW()), ($3, $4, 'OUT_FOR_DELIVERY', NULL)`,
      [fixture.deliveredDeliveryId, fixture.deliveredPackageId, fixture.undeliveredDeliveryId, fixture.undeliveredPackageId],
    );

    return fixture;
  } catch (error) {
    await cleanupFixture(fixture);
    throw error;
  }
}

async function cleanupFixture(fixture: Fixture): Promise<void> {
  await pool.query(`DELETE FROM return_requests WHERE "orderId" = $1`, [fixture.orderId]);
  await pool.query(`DELETE FROM deliveries WHERE id = ANY($1::uuid[])`, [[fixture.deliveredDeliveryId, fixture.undeliveredDeliveryId]]);
  await pool.query(`DELETE FROM package_items WHERE "packageId" = ANY($1::uuid[])`, [[fixture.deliveredPackageId, fixture.undeliveredPackageId]]);
  await pool.query(`DELETE FROM packages WHERE id = ANY($1::uuid[])`, [[fixture.deliveredPackageId, fixture.undeliveredPackageId]]);
  await pool.query(`DELETE FROM fulfillments WHERE id = $1`, [fixture.fulfillmentId]);
  await pool.query(`DELETE FROM order_items WHERE id = $1`, [fixture.orderItemId]);
  await pool.query(`DELETE FROM orders WHERE id = $1`, [fixture.orderId]);
  await pool.query(`DELETE FROM product_variants WHERE id = $1`, [fixture.variantId]);
  await pool.query(`DELETE FROM products WHERE id = $1`, [fixture.productId]);
  await pool.query(`DELETE FROM categories WHERE id = $1`, [fixture.categoryId]);
  await pool.query(`DELETE FROM users WHERE id = $1`, [fixture.userId]);
}

describe("PostgreSQL return quantity guards", () => {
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

  it("rejects a return request for units in packages that have not been delivered", async () => {
    const fixture = await createFixture();

    try {
      await expect(
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason: "Not all units arrived",
          items: [
            {
              orderItemId: fixture.orderItemId,
              quantity: 2,
              condition: "UNOPENED",
            },
          ],
        }),
      ).rejects.toThrow(/exceeds the delivered quantity/i);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("subtracts quantities already accepted in a completed return", async () => {
    const fixture = await createFixture();

    try {
      const returnRequestId = randomUUID();
      await pool.query(
        `INSERT INTO return_requests
         (id, "orderId", "userId", status, reason, "requestedAt", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'COMPLETED', 'Previous return', NOW(), NOW(), NOW())`,
        [returnRequestId, fixture.orderId, fixture.userId],
      );

      await pool.query(
        `INSERT INTO return_items
         (id, "returnRequestId", "orderItemId", quantity, "acceptedQuantity", condition, "createdAt")
         VALUES ($1, $2, $3, 1, 1, 'UNOPENED', NOW())`,
        [randomUUID(), returnRequestId, fixture.orderItemId],
      );

      await expect(
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason: "Attempt to return the same units again",
          items: [
            {
              orderItemId: fixture.orderItemId,
              quantity: 1,
              condition: "UNOPENED",
            },
          ],
        }),
      ).rejects.toThrow(/exceeds the delivered quantity/i);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("allows a guest to create and retrieve returns only with the matching order token", async () => {
    const fixture = await createFixture();
    const guestToken = randomUUID().replace(/-/g, "").repeat(2);
    const tokenHash = createHash("sha256").update(guestToken).digest("hex");

    try {
      // Prisma DateTime uses UTC; keep raw SQL fixture timestamps consistent.
      await pool.query(
        'UPDATE orders SET "userId" = NULL, "guestAccessTokenHash" = $2, "guestAccessTokenExpiresAt" = timezone(\'UTC\', NOW()) + INTERVAL \'2 years\' WHERE id = $1',
        [fixture.orderId, tokenHash],
      );

      const created = await createReturnRequest(null, {
        orderId: fixture.orderId,
        reason: "Guest return request",
        items: [{ orderItemId: fixture.orderItemId, quantity: 1, condition: "UNOPENED" }],
      }, guestToken);

      expect(created.status).toBe("PENDING");
      expect(created.userId).toBeNull();

      const history = await listGuestReturnRequests(fixture.orderId, guestToken);
      expect(history.returnRequests).toHaveLength(1);
      expect(history.returnRequests[0]?.id).toBe(created.id);

      const detail = await getGuestReturnRequest(fixture.orderId, created.id, guestToken);
      expect(detail.id).toBe(created.id);

      await expect(
        listGuestReturnRequests(fixture.orderId, "0".repeat(64)),
      ).resolves.toEqual({ returnRequests: [] });

      await expect(
        getGuestReturnRequest(fixture.orderId, created.id, "0".repeat(64)),
      ).rejects.toThrow("Return request not found");

      await pool.query(
        'UPDATE orders SET "guestAccessTokenExpiresAt" = timezone(\'UTC\', NOW()) - INTERVAL \'1 second\' WHERE id = $1',
        [fixture.orderId],
      );
      await expect(listGuestReturnRequests(fixture.orderId, guestToken)).resolves.toEqual({
        returnRequests: [],
      });
      await expect(
        getGuestReturnRequest(fixture.orderId, created.id, guestToken),
      ).rejects.toThrow("Return request not found");
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("previews only delivered quantities and exposes the seven-day deadline", async () => {
    const fixture = await createFixture();

    try {
      const result = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      const item = result.items[0]!;

      expect(result.returnWindowDays).toBe(7);
      expect(item).toMatchObject({
        orderItemId: fixture.orderItemId,
        orderedQuantity: 3,
        deliveredQuantity: 1,
        eligibleQuantity: 1,
        eligible: true,
        reason: null,
      });
      expect(item.returnDeadline).toBeInstanceOf(Date);
      expect(item.deliveredAt).toBeInstanceOf(Date);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("reserves pending return quantities but releases rejected and cancelled quantities", async () => {
    const fixture = await createFixture();

    try {
      const pendingId = randomUUID();
      await pool.query(
        `INSERT INTO return_requests
         (id, "orderId", "userId", status, reason, "requestedAt", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'PENDING', 'Pending reservation', NOW(), NOW(), NOW())`,
        [pendingId, fixture.orderId, fixture.userId],
      );
      await pool.query(
        `INSERT INTO return_items
         (id, "returnRequestId", "orderItemId", quantity, condition, "createdAt")
         VALUES ($1, $2, $3, 1, 'UNOPENED', NOW())`,
        [randomUUID(), pendingId, fixture.orderItemId],
      );

      const pending = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(pending.items[0]).toMatchObject({
        previouslyRequestedOrAcceptedQuantity: 1,
        eligibleQuantity: 0,
        eligible: false,
      });

      await pool.query(
        `UPDATE return_requests SET status = 'REJECTED' WHERE id = $1`,
        [pendingId],
      );
      const rejected = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(rejected.items[0]).toMatchObject({
        previouslyRequestedOrAcceptedQuantity: 0,
        eligibleQuantity: 1,
        eligible: true,
      });

      await pool.query(
        `UPDATE return_requests SET status = 'CANCELLED' WHERE id = $1`,
        [pendingId],
      );
      const cancelled = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(cancelled.items[0]).toMatchObject({
        previouslyRequestedOrAcceptedQuantity: 0,
        eligibleQuantity: 1,
        eligible: true,
      });
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("uses accepted quantity rather than requested quantity for completed returns", async () => {
    const fixture = await createFixture();

    try {
      const returnRequestId = randomUUID();
      await pool.query(
        `INSERT INTO return_requests
         (id, "orderId", "userId", status, reason, "requestedAt", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'COMPLETED', 'Completed return', NOW(), NOW(), NOW())`,
        [returnRequestId, fixture.orderId, fixture.userId],
      );
      await pool.query(
        `INSERT INTO return_items
         (id, "returnRequestId", "orderItemId", quantity, "acceptedQuantity", condition, "createdAt")
         VALUES ($1, $2, $3, 1, 0, 'UNOPENED', NOW())`,
        [randomUUID(), returnRequestId, fixture.orderItemId],
      );

      const result = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(result.items[0]).toMatchObject({
        previouslyRequestedOrAcceptedQuantity: 0,
        eligibleQuantity: 1,
        eligible: true,
      });

      await pool.query(
        `UPDATE return_items SET "acceptedQuantity" = 1 WHERE "returnRequestId" = $1`,
        [returnRequestId],
      );
      const accepted = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(accepted.items[0]).toMatchObject({
        previouslyRequestedOrAcceptedQuantity: 1,
        eligibleQuantity: 0,
        eligible: false,
      });
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("marks items ineligible after the seven-day return window expires", async () => {
    const fixture = await createFixture();

    try {
      await pool.query(
        `UPDATE deliveries
         SET "deliveredAt" = NOW() - INTERVAL '8 days'
         WHERE id = $1`,
        [fixture.deliveredDeliveryId],
      );

      const result = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(result.items[0]).toMatchObject({
        deliveredQuantity: 1,
        eligibleQuantity: 0,
        eligible: false,
        reason: "The seven-day return window has expired",
      });

      await expect(
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason: "Attempt after return window",
          items: [{
            orderItemId: fixture.orderItemId,
            quantity: 1,
            condition: "UNOPENED",
          }],
        }),
      ).rejects.toThrow(/seven-day return window.*expired/i);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("allows multiple partial return requests without reserving the same delivered units twice", async () => {
    const fixture = await createFixture();

    try {
      await pool.query(
        `UPDATE package_items
         SET quantity = CASE
           WHEN "packageId" = $1 THEN 2
           ELSE 1
         END
         WHERE "orderItemId" = $2`,
        [fixture.deliveredPackageId, fixture.orderItemId],
      );

      const first = await createReturnRequest(fixture.userId, {
        orderId: fixture.orderId,
        reason: "First partial return",
        items: [{
          orderItemId: fixture.orderItemId,
          quantity: 1,
          condition: "UNOPENED",
        }],
      });
      const second = await createReturnRequest(fixture.userId, {
        orderId: fixture.orderId,
        reason: "Second partial return",
        items: [{
          orderItemId: fixture.orderItemId,
          quantity: 1,
          condition: "UNOPENED",
        }],
      });

      expect(first.id).not.toBe(second.id);

      const eligibility = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(eligibility.items[0]).toMatchObject({
        deliveredQuantity: 2,
        previouslyRequestedOrAcceptedQuantity: 2,
        eligibleQuantity: 0,
        eligible: false,
      });

      await expect(
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason: "Third partial return exceeds delivered units",
          items: [{
            orderItemId: fixture.orderItemId,
            quantity: 1,
            condition: "UNOPENED",
          }],
        }),
      ).rejects.toThrow(/exceeds the delivered quantity/i);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("authorizes guest eligibility only with a valid, active order token", async () => {
    const fixture = await createFixture();
    const guestToken = randomUUID().replace(/-/g, "").repeat(2);
    const tokenHash = createHash("sha256").update(guestToken).digest("hex");

    try {
      await pool.query(
        `UPDATE orders
         SET "userId" = NULL,
             "guestAccessTokenHash" = $2,
             "guestAccessTokenExpiresAt" = timezone('UTC', NOW()) + INTERVAL '2 years',
             "guestAccessTokenRevokedAt" = NULL
         WHERE id = $1`,
        [fixture.orderId, tokenHash],
      );

      const valid = await getReturnEligibility(fixture.orderId, {
        guestAccessToken: guestToken,
      });
      expect(valid.items[0]).toMatchObject({
        deliveredQuantity: 1,
        eligibleQuantity: 1,
        eligible: true,
      });

      await expect(
        getReturnEligibility(fixture.orderId, {
          guestAccessToken: "0".repeat(64),
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await pool.query(
        `UPDATE orders
         SET "guestAccessTokenExpiresAt" = timezone('UTC', NOW()) - INTERVAL '1 second'
         WHERE id = $1`,
        [fixture.orderId],
      );
      await expect(
        getReturnEligibility(fixture.orderId, {
          guestAccessToken: guestToken,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });

      await pool.query(
        `UPDATE orders
         SET "guestAccessTokenExpiresAt" = timezone('UTC', NOW()) + INTERVAL '2 years',
             "guestAccessTokenRevokedAt" = NOW()
         WHERE id = $1`,
        [fixture.orderId],
      );
      await expect(
        getReturnEligibility(fixture.orderId, {
          guestAccessToken: guestToken,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
    } finally {
      await cleanupFixture(fixture);
    }
  });


  it("uses the earliest delivery date when one order item is split across packages", async () => {
    const fixture = await createFixture();

    try {
      await pool.query(
        `UPDATE deliveries
         SET "deliveredAt" = NOW() - INTERVAL '8 days'
         WHERE id = $1`,
        [fixture.deliveredDeliveryId],
      );
      await pool.query(
        `UPDATE packages SET status = 'DELIVERED' WHERE id = $1`,
        [fixture.undeliveredPackageId],
      );
      await pool.query(
        `UPDATE deliveries
         SET status = 'DELIVERED', "deliveredAt" = NOW()
         WHERE id = $1`,
        [fixture.undeliveredDeliveryId],
      );

      const eligibility = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });

      expect(eligibility.items[0]).toMatchObject({
        deliveredQuantity: 3,
        eligibleQuantity: 0,
        eligible: false,
        reason: "The seven-day return window has expired",
      });
      expect(eligibility.items[0]?.deliveredAt?.getTime()).toBeLessThan(
        Date.now() - 7 * 24 * 60 * 60 * 1000,
      );

      await expect(
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason: "Return units from a later split delivery",
          items: [{
            orderItemId: fixture.orderItemId,
            quantity: 1,
            condition: "UNOPENED",
          }],
        }),
      ).rejects.toThrow(/seven-day return window.*expired/i);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("prevents concurrent requests from reserving the same delivered unit", async () => {
    const fixture = await createFixture();

    try {
      const submit = (reason: string) =>
        createReturnRequest(fixture.userId, {
          orderId: fixture.orderId,
          reason,
          items: [{
            orderItemId: fixture.orderItemId,
            quantity: 1,
            condition: "UNOPENED",
          }],
        });

      const outcomes = await Promise.allSettled([
        submit("Concurrent return request A"),
        submit("Concurrent return request B"),
      ]);

      expect(outcomes.filter((outcome) => outcome.status === "fulfilled"))
        .toHaveLength(1);
      expect(outcomes.filter((outcome) => outcome.status === "rejected"))
        .toHaveLength(1);

      const eligibility = await getReturnEligibility(fixture.orderId, {
        userId: fixture.userId,
      });
      expect(eligibility.items[0]).toMatchObject({
        deliveredQuantity: 1,
        previouslyRequestedOrAcceptedQuantity: 1,
        eligibleQuantity: 0,
        eligible: false,
      });
    } finally {
      await cleanupFixture(fixture);
    }
  });

});
