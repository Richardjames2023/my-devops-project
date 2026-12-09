import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

function addMonthsClamped(date: Date, months: number): Date {
  const result = new Date(date);
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(originalDay, lastDay));

  return result;
}

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required");
}

const parsedUrl = new URL(databaseUrl);

if (parsedUrl.pathname !== "/shop_db_test") {
  throw new Error(
    "Safety check failed: delivery tests may only use shop_db_test",
  );
}

process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({
  connectionString: databaseUrl,
  max: 2,
});

const {
  updateDeliveryStatus,
  createDeliveryAttempt,
  createDelivery,
  assignDelivery,
  listDispatchDeliveries,
  listDeliveryAgents,
  processNotificationOutboxBatch,
  completeDelivery,
  allocatePackage,
  prisma,
  disconnectDatabase,
} = await import("../src/modules/delivery/delivery.service").then(
  async (service) => {
    const database = await import("../src/infrastructure/prisma/client");
    const completion =
      await import("../src/modules/delivery/delivery-completion.service");
    const fulfillment =
      await import("../src/modules/fulfillment/fulfillment.service");

    return {
      updateDeliveryStatus: service.updateDeliveryStatus,
      createDeliveryAttempt: service.createDeliveryAttempt,
      createDelivery: service.createDelivery,
      assignDelivery: service.assignDelivery,
      listDispatchDeliveries: service.listDispatchDeliveries,
      listDeliveryAgents: service.listDeliveryAgents,
      processNotificationOutboxBatch: (await import("../src/modules/notifications/notification-outbox.processor")).processNotificationOutboxBatch,
      completeDelivery: completion.completeDelivery,
      allocatePackage: fulfillment.allocatePackage,
      prisma: database.default,
      disconnectDatabase: database.disconnectDatabase,
    };
  },
);

const {
  updateDeliveryTracking,
  getGuestOrderDeliveryTracking,
} = await import("../src/modules/delivery/delivery-tracking.service");

const { revokeGuestOrderAccess } = await import("../src/modules/orders/order.service");

const {
  createWarrantyClaim,
  reviewWarrantyClaim,
  listGuestWarrantyClaims,
  getGuestWarrantyClaim,
} = await import("../src/modules/warranty-claims/warranty-claim.service");

interface TestFixture {
  categoryId: string;
  productId: string;
  variantId: string;
  orderId: string;
  orderItemId: string;
  fulfillmentId: string;
  packageIds: string[];
  deliveryIds: string[];
}

interface CreateFixtureOptions {
  quantities?: number[];
  hasWarranty?: boolean;
  warrantyDuration?: number | null;
  orderQuantity?: number;
}

async function createFixture(
  options: CreateFixtureOptions = {},
): Promise<TestFixture> {
  const {
    quantities = [1],
    hasWarranty = true,
    warrantyDuration = 12,
    orderQuantity = quantities.reduce((total, value) => total + value, 0),
  } = options;

  if (quantities.reduce((total, value) => total + value, 0) > orderQuantity) {
    throw new Error("Package quantities cannot exceed order item quantity");
  }

  const fixture: TestFixture = {
    categoryId: randomUUID(),
    productId: randomUUID(),
    variantId: randomUUID(),
    orderId: randomUUID(),
    orderItemId: randomUUID(),
    fulfillmentId: randomUUID(),
    packageIds: quantities.map(() => randomUUID()),
    deliveryIds: quantities.map(() => randomUUID()),
  };

  try {
    await pool.query(
      `INSERT INTO categories
       (id, name, slug, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [
        fixture.categoryId,
        `Delivery Test Category ${fixture.categoryId}`,
        `delivery-test-category-${fixture.categoryId}`,
      ],
    );

    await pool.query(
      `INSERT INTO products
       (id, "categoryId", name, slug, "basePrice", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
      [
        fixture.productId,
        fixture.categoryId,
        "Delivery Test Product",
        `delivery-test-${fixture.productId}`,
        10000,
      ],
    );

    await pool.query(
      `INSERT INTO product_variants
       (id, "productId", sku, name, price, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
      [
        fixture.variantId,
        fixture.productId,
        `DELIVERY-${fixture.variantId}`,
        "Test Variant",
        10000,
      ],
    );

    await pool.query(
      `INSERT INTO orders
       (id, "orderNumber", status, subtotal, "totalAmount",
        "shippingAddress", "createdAt", "updatedAt")
       VALUES ($1, $2, 'CONFIRMED', $3, $3, $4, NOW(), NOW())`,
      [
        fixture.orderId,
        `DELIVERY-${fixture.orderId}`,
        orderQuantity * 10000,
        JSON.stringify({ fullName: "Delivery Test Customer" }),
      ],
    );

    await pool.query(
      `INSERT INTO order_items
       (id, "orderId", "productVariantId", "productName",
        "variantName", sku, quantity, "unitPrice", "totalPrice",
        "hasWarranty", "warrantyDuration", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
      [
        fixture.orderItemId,
        fixture.orderId,
        fixture.variantId,
        "Delivery Test Product",
        "Test Variant",
        `DELIVERY-${fixture.variantId}`,
        orderQuantity,
        10000,
        orderQuantity * 10000,
        hasWarranty,
        hasWarranty ? warrantyDuration : null,
      ],
    );

    await pool.query(
      `INSERT INTO fulfillments
       (id, "orderId", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'PROCESSING', NOW(), NOW())`,
      [fixture.fulfillmentId, fixture.orderId],
    );

    for (let index = 0; index < quantities.length; index++) {
      const packageId = fixture.packageIds[index];
      const deliveryId = fixture.deliveryIds[index];

      await pool.query(
        `INSERT INTO packages
         (id, "fulfillmentId", status, "createdAt", "updatedAt")
         VALUES ($1, $2, 'IN_TRANSIT', NOW(), NOW())`,
        [packageId, fixture.fulfillmentId],
      );

      await pool.query(
        `INSERT INTO package_items
         (id, "packageId", "orderItemId", quantity, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, NOW(), NOW())`,
        [randomUUID(), packageId, fixture.orderItemId, quantities[index]],
      );

      await pool.query(
        `INSERT INTO deliveries
         (id, "packageId", status)
         VALUES ($1, $2, 'OUT_FOR_DELIVERY')`,
        [deliveryId, packageId],
      );
    }

    return fixture;
  } catch (error) {
    await cleanupFixture(fixture);
    throw error;
  }
}

async function cleanupFixture(fixture: TestFixture): Promise<void> {
   // Outbox aggregate IDs are intentionally not foreign keys; clean test events explicitly.
  await pool.query(
    `DELETE FROM notification_outbox
     WHERE "aggregateType" = 'DELIVERY'
       AND "aggregateId" IN (
         SELECT d.id::text FROM deliveries d
         JOIN packages p ON p.id = d."packageId"
         WHERE p."fulfillmentId" = $1
       )`,
    [fixture.fulfillmentId],
  );

  // Tests may allocate additional packages after fixture creation. Clean up
  // through the fulfillment relation rather than only the original IDs.
  await pool.query(
    `DELETE FROM deliveries
     WHERE "packageId" IN (
       SELECT id FROM packages WHERE "fulfillmentId" = $1
     )`,
    [fixture.fulfillmentId],
  );

  await pool.query(
    `DELETE FROM package_items
     WHERE "packageId" IN (
       SELECT id FROM packages WHERE "fulfillmentId" = $1
     )`,
    [fixture.fulfillmentId],
  );

  await pool.query(
    `DELETE FROM packages WHERE "fulfillmentId" = $1`,
    [fixture.fulfillmentId],
  );

  await pool.query(`DELETE FROM fulfillments WHERE id = $1`, [
    fixture.fulfillmentId,
  ]);

  await pool.query(`DELETE FROM warranty_claims WHERE "orderItemId" = $1`, [
    fixture.orderItemId,
  ]);

  await pool.query(`DELETE FROM order_items WHERE id = $1`, [
    fixture.orderItemId,
  ]);

  await pool.query(`DELETE FROM orders WHERE id = $1`, [fixture.orderId]);

  await pool.query(`DELETE FROM product_variants WHERE id = $1`, [
    fixture.variantId,
  ]);

  await pool.query(`DELETE FROM products WHERE id = $1`, [fixture.productId]);

  await pool.query(`DELETE FROM categories WHERE id = $1`, [
    fixture.categoryId,
  ]);
}

describe("PostgreSQL delivery and warranty activation", () => {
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

  it("creates only one delivery when concurrent requests target the same package", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });

    try {
      await pool.query(
        `UPDATE packages SET status = 'HANDED_TO_COURIER' WHERE id = $1`,
        [fixture.packageIds[0]],
      );
      await pool.query(`DELETE FROM deliveries WHERE id = $1`, [
        fixture.deliveryIds[0],
      ]);

      const results = await Promise.allSettled([
        createDelivery({ packageId: fixture.packageIds[0] }),
        createDelivery({ packageId: fixture.packageIds[0] }),
      ]);

      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);

      const deliveries = await pool.query(
        `SELECT id, status FROM deliveries WHERE "packageId" = $1`,
        [fixture.packageIds[0]],
      );
      expect(deliveries.rows).toHaveLength(1);
      expect(deliveries.rows[0].status).toBe("PENDING");
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("assigns an internal delivery and publishes an agent notification in the same transaction", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });
    const staffId = randomUUID();
    let createdRoleId: string | null = null;
    let roleId = "";

    try {
      await pool.query(
        `INSERT INTO staff_accounts
         (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
         VALUES ($1, $2, 'Delivery', 'Agent', 'ACTIVE', NOW(), NOW())`,
        [staffId, `${staffId}@delivery.test`],
      );
      const roleInsert = await pool.query(
        `INSERT INTO roles (id, name, "createdAt", "updatedAt")
         VALUES ($1, 'DELIVERY_AGENT', NOW(), NOW())
         ON CONFLICT (name) DO NOTHING
         RETURNING id`,
        [randomUUID()],
      );
      createdRoleId = roleInsert.rows[0]?.id ?? null;
      const roleLookup = await pool.query(
        `SELECT id FROM roles WHERE name = 'DELIVERY_AGENT'`,
      );
      roleId = roleLookup.rows[0]?.id as string;
      if (!roleId) throw new Error("DELIVERY_AGENT role is missing");
      await pool.query(
        `INSERT INTO staff_account_roles (id, "staffAccountId", "roleId", "assignedAt")
         VALUES ($1, $2, $3, NOW())`,
        [randomUUID(), staffId, roleId],
      );

      const assigned = await assignDelivery(fixture.deliveryIds[0], staffId);
      expect(assigned.assignedStaffAccountId).toBe(staffId);

      const events = await pool.query(
        `SELECT id, "eventType", "aggregateType", "aggregateId", payload
         FROM notification_outbox
         WHERE "eventType" = 'delivery.assigned' AND "aggregateId" = $1`,
        [fixture.deliveryIds[0]],
      );
      expect(events.rows).toHaveLength(1);
      expect(events.rows[0]).toMatchObject({
        eventType: "delivery.assigned",
        aggregateType: "DELIVERY",
        aggregateId: fixture.deliveryIds[0],
      });
      expect(events.rows[0].payload).toMatchObject({
        deliveryId: fixture.deliveryIds[0],
        assignedStaffAccountId: staffId,
        previousStaffAccountId: null,
      });

      const processing = await processNotificationOutboxBatch({ eventId: events.rows[0].id });
      expect(processing).toEqual({ claimed: 1, processed: 1, failed: 0 });
      const notifications = await pool.query(
        `SELECT "recipientType", "staffAccountId", category, title, "actionUrl"
         FROM notifications WHERE "outboxEventId" = $1`,
        [events.rows[0].id],
      );
      expect(notifications.rows).toHaveLength(1);
      expect(notifications.rows[0]).toMatchObject({
        recipientType: "STAFF",
        staffAccountId: staffId,
        category: "DELIVERY",
        title: "New delivery assigned",
        actionUrl: `/agent/deliveries/${fixture.deliveryIds[0]}`,
      });

      const queue = await listDispatchDeliveries({
        page: 1, pageSize: 10, channel: "INTERNAL", search: "DELIVERY-",
      });
      expect(queue.items.some((item) => item.id === fixture.deliveryIds[0])).toBe(true);
      const roster = await listDeliveryAgents();
      expect(roster.some((agent) => agent.id === staffId)).toBe(true);
    } finally {
      await pool.query(`DELETE FROM staff_account_roles WHERE "staffAccountId" = $1`, [staffId]);
      await pool.query(`DELETE FROM staff_accounts WHERE id = $1`, [staffId]);
      if (createdRoleId) await pool.query(`DELETE FROM roles WHERE id = $1`, [createdRoleId]);
      await cleanupFixture(fixture);
    }
  });

  it("publishes a transactional notification event when a delivery enters FAILED", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });
    try {
      const result = await updateDeliveryStatus(fixture.deliveryIds[0], "FAILED");
      expect(result.status).toBe("FAILED");

      const events = await pool.query(
        `SELECT "eventType", "aggregateType", "aggregateId", payload
         FROM notification_outbox
         WHERE "eventType" = 'delivery.exception' AND "aggregateId" = $1`,
        [fixture.deliveryIds[0]],
      );
      expect(events.rows).toHaveLength(1);
      expect(events.rows[0]).toMatchObject({
        eventType: "delivery.exception",
        aggregateType: "DELIVERY",
        aggregateId: fixture.deliveryIds[0],
      });
      expect(events.rows[0].payload).toMatchObject({
        deliveryId: fixture.deliveryIds[0],
        previousStatus: "OUT_FOR_DELIVERY",
        status: "FAILED",
      });
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("keeps package status synchronized when a delivery enters transit", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });

    try {
      await pool.query(
        `UPDATE packages SET status = 'HANDED_TO_COURIER' WHERE id = $1`,
        [fixture.packageIds[0]],
      );
      await pool.query(
        `UPDATE deliveries SET status = 'PENDING' WHERE id = $1`,
        [fixture.deliveryIds[0]],
      );

      await updateDeliveryStatus(fixture.deliveryIds[0], "ASSIGNED");
      await updateDeliveryStatus(fixture.deliveryIds[0], "PICKED_UP");
      await updateDeliveryStatus(fixture.deliveryIds[0], "IN_TRANSIT");

      const states = await pool.query(
        `SELECT p.status AS package_status, d.status AS delivery_status
         FROM packages p
         JOIN deliveries d ON d."packageId" = p.id
         WHERE p.id = $1`,
        [fixture.packageIds[0]],
      );

      expect(states.rows[0].package_status).toBe("IN_TRANSIT");
      expect(states.rows[0].delivery_status).toBe("IN_TRANSIT");
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("does not fulfill an order when a package is marked delivered but its delivery is not", async () => {
    const fixture = await createFixture({
      quantities: [1, 1],
      orderQuantity: 2,
      hasWarranty: true,
      warrantyDuration: 12,
    });

    try {
      // Simulate inconsistent legacy state: the second package says DELIVERED,
      // but its courier delivery is still OUT_FOR_DELIVERY.
      await pool.query(
        `UPDATE packages SET status = 'DELIVERED' WHERE id = $1`,
        [fixture.packageIds[1]],
      );

      await updateDeliveryStatus(fixture.deliveryIds[0], "DELIVERED");

      let state = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );

      expect(state.rows[0].order_status).toBe("PARTIALLY_FULFILLED");
      expect(state.rows[0].fulfillment_status).toBe("PARTIALLY_FULFILLED");

      // Once the second delivery is genuinely completed, fulfillment may finish.
      await updateDeliveryStatus(fixture.deliveryIds[1], "DELIVERED");

      state = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );

      expect(state.rows[0].order_status).toBe("FULFILLED");
      expect(state.rows[0].fulfillment_status).toBe("FULFILLED");
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("serializes simultaneous split-package completions and fulfills only after both finish", async () => {
    const fixture = await createFixture({
      quantities: [1, 1],
      orderQuantity: 2,
      hasWarranty: true,
      warrantyDuration: 12,
    });

    try {
      await Promise.all(
        fixture.deliveryIds.map((deliveryId) =>
          updateDeliveryStatus(deliveryId, "DELIVERED"),
        ),
      );

      const state = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status,
                f."completedAt"
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );

      expect(state.rows[0].order_status).toBe("FULFILLED");
      expect(state.rows[0].fulfillment_status).toBe("FULFILLED");
      expect(state.rows[0].completedAt).not.toBeNull();

      const outboxEvents = await pool.query(
        `SELECT "aggregateId" FROM notification_outbox
         WHERE "eventType" = 'delivery.delivered'
           AND "aggregateId" = ANY($1::text[])`,
        [fixture.deliveryIds],
      );
      expect(outboxEvents.rows).toHaveLength(2);

      const warranty = await pool.query(
        `SELECT "warrantyStartedAt", "warrantyExpiresAt"
         FROM order_items WHERE id = $1`,
        [fixture.orderItemId],
      );
      expect(warranty.rows[0].warrantyStartedAt).not.toBeNull();
      expect(warranty.rows[0].warrantyExpiresAt).not.toBeNull();
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("serializes package allocation with delivery completion", async () => {
    const fixture = await createFixture({
      quantities: [1],
      orderQuantity: 2,
      hasWarranty: true,
      warrantyDuration: 12,
    });

    try {
      const [completion, allocation] = await Promise.all([
        updateDeliveryStatus(fixture.deliveryIds[0], "DELIVERED"),
        allocatePackage(fixture.fulfillmentId, {
          items: [{ orderItemId: fixture.orderItemId, quantity: 1 }],
        }),
      ]);

      expect(completion.status).toBe("DELIVERED");
      expect(allocation.status).toBe("PENDING");

      const state = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );
      expect(state.rows[0].order_status).toBe("PARTIALLY_FULFILLED");
      expect(state.rows[0].fulfillment_status).toBe("PARTIALLY_FULFILLED");

      const packages = await pool.query(
        `SELECT status FROM packages WHERE "fulfillmentId" = $1 ORDER BY status`,
        [fixture.fulfillmentId],
      );
      expect(packages.rows).toHaveLength(2);
      expect(packages.rows.map((row) => row.status).sort()).toEqual([
        "DELIVERED",
        "PENDING",
      ]);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("activates warranty only after all split-package quantities are delivered", async () => {
    const fixture = await createFixture({
      quantities: [3, 2],
      orderQuantity: 5,
      hasWarranty: true,
      warrantyDuration: 12,
    });

    try {
      // Deliver the first package containing 3 of the 5 units.
      await updateDeliveryStatus(fixture.deliveryIds[0], "DELIVERED");

      const firstDelivery = await pool.query(
        `SELECT "deliveredAt" FROM deliveries WHERE id = $1`,
        [fixture.deliveryIds[0]],
      );

      expect(firstDelivery.rows[0].deliveredAt).not.toBeNull();

      const afterFirstDelivery = await pool.query(
        `SELECT "warrantyStartedAt", "warrantyExpiresAt"
       FROM order_items WHERE id = $1`,
        [fixture.orderItemId],
      );

      expect(afterFirstDelivery.rows[0].warrantyStartedAt).toBeNull();
      expect(afterFirstDelivery.rows[0].warrantyExpiresAt).toBeNull();

      const partialStatuses = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );
      expect(partialStatuses.rows[0].order_status).toBe("PARTIALLY_FULFILLED");
      expect(partialStatuses.rows[0].fulfillment_status).toBe("PARTIALLY_FULFILLED");

      // Deliver the remaining 2 units.
      await updateDeliveryStatus(fixture.deliveryIds[1], "DELIVERED");

      const deliveryDates = await pool.query(
        `SELECT "deliveredAt"
       FROM deliveries
       WHERE id = ANY($1::uuid[])`,
        [fixture.deliveryIds],
      );

      const latestDeliveryDate = new Date(
        Math.max(
          ...deliveryDates.rows.map((row) =>
            new Date(row.deliveredAt).getTime(),
          ),
        ),
      );

      const warranty = await pool.query(
        `SELECT "warrantyStartedAt", "warrantyExpiresAt"
       FROM order_items WHERE id = $1`,
        [fixture.orderItemId],
      );

      expect(new Date(warranty.rows[0].warrantyStartedAt).toISOString()).toBe(
        latestDeliveryDate.toISOString(),
      );

      const expectedExpiry = addMonthsClamped(latestDeliveryDate, 12);

      expect(new Date(warranty.rows[0].warrantyExpiresAt).toISOString()).toBe(
        expectedExpiry.toISOString(),
      );

      const completedStatuses = await pool.query(
        `SELECT o.status AS order_status, f.status AS fulfillment_status,
                f."completedAt"
         FROM orders o
         JOIN fulfillments f ON f."orderId" = o.id
         WHERE o.id = $1`,
        [fixture.orderId],
      );
      expect(completedStatuses.rows[0].order_status).toBe("FULFILLED");
      expect(completedStatuses.rows[0].fulfillment_status).toBe("FULFILLED");
      expect(completedStatuses.rows[0].completedAt).not.toBeNull();

      const packages = await pool.query(
        `SELECT p.status AS package_status,
              d.status AS delivery_status
       FROM packages p
       JOIN deliveries d ON d."packageId" = p.id
       WHERE p.id = ANY($1::uuid[])`,
        [fixture.packageIds],
      );

      expect(packages.rows).toHaveLength(2);

      for (const row of packages.rows) {
        expect(row.package_status).toBe("DELIVERED");
        expect(row.delivery_status).toBe("DELIVERED");
      }
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("activates warranty when a successful delivery attempt completes delivery", async () => {
    const fixture = await createFixture({
      quantities: [1],
      orderQuantity: 1,
      hasWarranty: true,
      warrantyDuration: 6,
    });

    try {
      const result = await createDeliveryAttempt(fixture.deliveryIds[0], {
        status: "SUCCESSFUL",
        notes: "Delivered to customer",
      });

      expect(result.delivery?.status).toBe("DELIVERED");

      const warranty = await pool.query(
        `SELECT "warrantyStartedAt", "warrantyExpiresAt"
         FROM order_items WHERE id = $1`,
        [fixture.orderItemId],
      );

      expect(warranty.rows[0].warrantyStartedAt).not.toBeNull();
      expect(warranty.rows[0].warrantyExpiresAt).not.toBeNull();

      const pkg = await pool.query(
        `SELECT status FROM packages WHERE id = $1`,
        [fixture.packageIds[0]],
      );

      expect(pkg.rows[0].status).toBe("DELIVERED");
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("does not activate warranty for an order item without warranty", async () => {
    const fixture = await createFixture({
      quantities: [1],
      orderQuantity: 1,
      hasWarranty: false,
      warrantyDuration: null,
    });

    try {
      await updateDeliveryStatus(fixture.deliveryIds[0], "DELIVERED");

      const warranty = await pool.query(
        `SELECT "hasWarranty", "warrantyStartedAt", "warrantyExpiresAt"
         FROM order_items WHERE id = $1`,
        [fixture.orderItemId],
      );

      expect(warranty.rows[0].hasWarranty).toBe(false);
      expect(warranty.rows[0].warrantyStartedAt).toBeNull();
      expect(warranty.rows[0].warrantyExpiresAt).toBeNull();
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("preserves the original delivery and warranty dates on duplicate completion", async () => {
    const fixture = await createFixture({
      quantities: [1],
      orderQuantity: 1,
      hasWarranty: true,
      warrantyDuration: 12,
    });

    try {
      const originalDeliveryDate = new Date("2026-01-31T10:00:00.000Z");

      await prisma.$transaction((tx) =>
        completeDelivery(tx, fixture.deliveryIds[0], originalDeliveryDate),
      );

      const original = await pool.query(
        `SELECT
      d."deliveredAt" AT TIME ZONE 'UTC' AS "deliveredAt",
      oi."warrantyStartedAt" AT TIME ZONE 'UTC' AS "warrantyStartedAt",
      oi."warrantyExpiresAt" AT TIME ZONE 'UTC' AS "warrantyExpiresAt"
      FROM deliveries d
      CROSS JOIN order_items oi
      WHERE d.id = $1 AND oi.id = $2`,
        [fixture.deliveryIds[0], fixture.orderItemId],
      );
      expect(new Date(original.rows[0].deliveredAt).toISOString()).toBe(
        originalDeliveryDate.toISOString(),
      );

      expect(new Date(original.rows[0].warrantyExpiresAt).toISOString()).toBe(
        "2027-01-31T10:00:00.000Z",
      );

      // Attempt completion again with a different timestamp.
      await prisma.$transaction((tx) =>
        completeDelivery(
          tx,
          fixture.deliveryIds[0],
          new Date("2026-02-15T12:00:00.000Z"),
        ),
      );

      const repeated = await pool.query(
        `SELECT d."deliveredAt" AT TIME ZONE 'UTC' AS "deliveredAt",
              oi."warrantyStartedAt" AT TIME ZONE 'UTC' AS "warrantyStartedAt",
              oi."warrantyExpiresAt" AT TIME ZONE 'UTC' AS "warrantyExpiresAt"
       FROM deliveries d
       CROSS JOIN order_items oi
       WHERE d.id = $1 AND oi.id = $2`,
        [fixture.deliveryIds[0], fixture.orderItemId],
      );

      expect(new Date(repeated.rows[0].deliveredAt).toISOString()).toBe(
        originalDeliveryDate.toISOString(),
      );

      expect(new Date(repeated.rows[0].warrantyStartedAt).toISOString()).toBe(
        originalDeliveryDate.toISOString(),
      );

      expect(new Date(repeated.rows[0].warrantyExpiresAt).toISOString()).toBe(
        "2027-01-31T10:00:00.000Z",
      );
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("updates package tracking details and exposes them only with the guest order token", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });
    const guestToken = randomUUID().replace(/-/g, "").repeat(2);
    const guestTokenHash = createHash("sha256").update(guestToken).digest("hex");

    try {
      await pool.query(
        'UPDATE orders SET "guestAccessTokenHash" = $2, "guestAccessTokenExpiresAt" = NOW() + INTERVAL \'2 years\' WHERE id = $1',
        [fixture.orderId, guestTokenHash],
      );

      await updateDeliveryTracking(fixture.deliveryIds[0], {
        trackingNumber: `TRACK-${fixture.packageIds[0]}`,
        provider: "Test Courier",
        externalReference: "COURIER-REF-001",
      });

      const tracking = await getGuestOrderDeliveryTracking(
        fixture.orderId,
        guestToken,
      );

      expect(tracking.fulfillment?.packages).toHaveLength(1);
      expect(tracking.fulfillment?.packages[0].trackingNumber).toBe(
        `TRACK-${fixture.packageIds[0]}`,
      );
      expect(tracking.fulfillment?.packages[0].delivery?.provider).toBe(
        "Test Courier",
      );
      expect(
        tracking.fulfillment?.packages[0].delivery?.externalReference,
      ).toBe("COURIER-REF-001");

      await expect(
        getGuestOrderDeliveryTracking(fixture.orderId, "0".repeat(64)),
      ).rejects.toThrow("Order not found");

      const revoked = await revokeGuestOrderAccess(fixture.orderId, guestToken);
      expect(revoked.orderId).toBe(fixture.orderId);
      expect(revoked.revokedAt).toBeInstanceOf(Date);

      await expect(
        getGuestOrderDeliveryTracking(fixture.orderId, guestToken),
      ).rejects.toThrow("Order not found");

      await expect(
        revokeGuestOrderAccess(fixture.orderId, guestToken),
      ).rejects.toThrow("Order not found");
    } finally {
      await cleanupFixture(fixture);
    }
  });
  it("enforces warranty claim eligibility, quantity limits, ownership, and the review lifecycle", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });
    const userId = randomUUID();
    const otherUserId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO users (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
         VALUES ($1, $2, 'test-hash', 'Warranty', 'Customer', NOW(), NOW())`,
        [userId, `warranty-${userId}@example.test`],
      );
      await pool.query(
        `INSERT INTO users (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
         VALUES ($1, $2, 'test-hash', 'Other', 'Customer', NOW(), NOW())`,
        [otherUserId, `warranty-${otherUserId}@example.test`],
      );
      await pool.query(`UPDATE orders SET "userId" = $2 WHERE id = $1`, [
        fixture.orderId,
        userId,
      ]);
      await pool.query(
        `UPDATE order_items
         SET "warrantyStartedAt" = NOW() - INTERVAL '1 day',
             "warrantyExpiresAt" = NOW() + INTERVAL '30 days'
         WHERE id = $1`,
        [fixture.orderItemId],
      );

      const claim = await createWarrantyClaim(userId, {
        orderItemId: fixture.orderItemId,
        quantity: 1,
        issue: "Device will not power on",
        description: "The device stopped working during normal use.",
      });
      expect(claim.status).toBe("PENDING");
      expect(claim.quantity).toBe(1);
      expect(claim.claimNumber).toMatch(/^WAR-/);

      await expect(
        createWarrantyClaim(userId, {
          orderItemId: fixture.orderItemId,
          quantity: 1,
          issue: "Another issue",
        }),
      ).rejects.toThrow("remaining eligible item quantity");

      await expect(
        createWarrantyClaim(otherUserId, {
          orderItemId: fixture.orderItemId,
          quantity: 1,
          issue: "Not my purchase",
        }),
      ).rejects.toThrow("not allowed");

      const underReview = await reviewWarrantyClaim(claim.id, {
        status: "UNDER_REVIEW",
      });
      expect(underReview.status).toBe("UNDER_REVIEW");

      const approved = await reviewWarrantyClaim(claim.id, {
        status: "APPROVED",
      });
      expect(approved.status).toBe("APPROVED");

      const resolved = await reviewWarrantyClaim(claim.id, {
        status: "RESOLVED",
        resolution: "REPAIR",
        resolutionNotes: "Repaired and tested successfully.",
      });
      expect(resolved.status).toBe("RESOLVED");
      expect(resolved.resolution).toBe("REPAIR");
      expect(resolved.resolvedAt).not.toBeNull();

      await expect(
        reviewWarrantyClaim(claim.id, { status: "APPROVED" }),
      ).rejects.toThrow("cannot move from RESOLVED");
    } finally {
      await pool.query(`DELETE FROM warranty_claims WHERE "orderItemId" = $1`, [
        fixture.orderItemId,
      ]);
      await cleanupFixture(fixture);
      await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [
        [userId, otherUserId],
      ]);
    }
  });


  it("allows guest warranty claims only with the matching guest order token", async () => {
    const fixture = await createFixture({ quantities: [1], orderQuantity: 1 });
    const guestToken = randomUUID().replace(/-/g, "").repeat(2);
    const tokenHash = createHash("sha256").update(guestToken).digest("hex");

    try {
      await pool.query(
        'UPDATE orders SET "guestAccessTokenHash" = $2, "guestAccessTokenExpiresAt" = NOW() + INTERVAL \'2 years\' WHERE id = $1',
        [fixture.orderId, tokenHash],
      );
      await pool.query(
        `UPDATE order_items
         SET "warrantyStartedAt" = NOW() - INTERVAL '1 day',
             "warrantyExpiresAt" = NOW() + INTERVAL '30 days'
         WHERE id = $1`,
        [fixture.orderItemId],
      );

      const claim = await createWarrantyClaim(null, {
        orderItemId: fixture.orderItemId,
        quantity: 1,
        issue: "Guest warranty issue",
        description: "The item stopped working.",
      }, guestToken, fixture.orderId);

      expect(claim.status).toBe("PENDING");
      expect(claim.userId).toBeNull();

      const history = await listGuestWarrantyClaims(fixture.orderId, guestToken);
      expect(history.claims).toHaveLength(1);
      expect(history.claims[0]?.id).toBe(claim.id);

      const detail = await getGuestWarrantyClaim(fixture.orderId, claim.id, guestToken);
      expect(detail.id).toBe(claim.id);

      await pool.query(
        'UPDATE orders SET "guestAccessTokenRevokedAt" = NOW() WHERE id = $1',
        [fixture.orderId],
      );
      await expect(listGuestWarrantyClaims(fixture.orderId, guestToken)).resolves.toEqual({
        claims: [],
      });
      await expect(
        getGuestWarrantyClaim(fixture.orderId, claim.id, guestToken),
      ).rejects.toThrow("Warranty claim not found");

      await expect(
        createWarrantyClaim(null, {
          orderItemId: fixture.orderItemId,
          quantity: 1,
          issue: "Invalid token attempt",
        }, "0".repeat(64), fixture.orderId),
      ).rejects.toThrow("Warranty claim not found");

      await expect(
        getGuestWarrantyClaim(randomUUID(), claim.id, guestToken),
      ).rejects.toThrow("Warranty claim not found");
    } finally {
      await cleanupFixture(fixture);
    }
  });

});
