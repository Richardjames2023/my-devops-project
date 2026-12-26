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
    "Safety check failed: checkout tests may only use shop_db_test",
  );
}

// Set the application database URL BEFORE importing the Prisma client.
process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 3 });

const {
  createOrder,
  createGuestOrder,
  getGuestOrder,
  disconnectDatabase,
} = await import("../src/modules/orders/order.service").then(
  async (service) => {
    const database = await import("../src/infrastructure/prisma/client");

    return {
      createOrder: service.createOrder,
      createGuestOrder: service.createGuestOrder,
      getGuestOrder: service.getGuestOrder,
      disconnectDatabase: database.disconnectDatabase,
    };
  },
);

const { addCartItem, addGuestCartItem, getCart, mergeGuestCartIntoUserCart } = await import("../src/modules/cart/cart.service");

const shippingAddress = {
  fullName: "Checkout Integration Tester",
  phone: "+2348012345678",
  address: "12 Test Street",
  city: "Gombe",
  state: "Gombe",
  postalCode: "760001",
  nearestLandmark: "Test Junction",
};

interface CheckoutFixture {
  userId: string;
  sessionId: string;
  categoryId: string;
  productId: string;
  variantId: string;
  inventoryId: string;
  cartId: string;
  cartItemId: string;
  deliveryZoneId: string;
  shippingAddress: typeof shippingAddress;
  guest: boolean;
}

interface FixtureOptions {
  guest?: boolean;
  quantity?: number;
  stock?: number;
  reserved?: number;
  quarantined?: number;
}

async function createFixture(
  options: FixtureOptions = {},
): Promise<CheckoutFixture> {
  const {
    guest = false,
    quantity = 2,
    stock = 10,
    reserved = 1,
    quarantined = 1,
  } = options;

  const fixture: CheckoutFixture = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    categoryId: randomUUID(),
    productId: randomUUID(),
    variantId: randomUUID(),
    inventoryId: randomUUID(),
    cartId: randomUUID(),
    cartItemId: randomUUID(),
    deliveryZoneId: randomUUID(),
    shippingAddress: {
      ...shippingAddress,
      city: `Checkout City ${randomUUID()}`,
      state: `Checkout State ${randomUUID()}`,
    },
    guest,
  };

  try {
    if (guest) {
      await pool.query(
        `INSERT INTO guest_sessions
         (id, "tokenHash", "expiresAt", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [
          fixture.sessionId,
          createHash("sha256").update(randomUUID()).digest("hex"),
          new Date(Date.now() + 60 * 60 * 1000),
        ],
      );
    } else {
      await pool.query(
        `INSERT INTO users
         (id, email, "passwordHash", "firstName", "lastName",
          "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [
          fixture.userId,
          `${fixture.userId}@checkout-test.local`,
          "test-password-hash",
          "Checkout",
          "Tester",
        ],
      );
    }

    await pool.query(
      `INSERT INTO delivery_zones
       (id, name, "deliveryFee", "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, 350, TRUE, NOW(), NOW())`,
      [fixture.deliveryZoneId, `Checkout Zone ${fixture.deliveryZoneId}`],
    );

    await pool.query(
      `INSERT INTO delivery_zone_locations (id, "zoneId", state, city, "createdAt")
       VALUES ($1, $2, $3, $4, NOW())`,
      [randomUUID(), fixture.deliveryZoneId, fixture.shippingAddress.state.toUpperCase(), fixture.shippingAddress.city.toUpperCase()],
    );

    await pool.query(
      `INSERT INTO categories
       (id, name, slug, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [
        fixture.categoryId,
        `Checkout Category ${fixture.categoryId}`,
        `checkout-category-${fixture.categoryId}`,
      ],
    );

    await pool.query(
      `INSERT INTO products
       (id, "categoryId", name, slug, description, "basePrice",
        "hasWarranty", "warrantyDuration", "warrantyTerms",
        "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, true, 24, $7, NOW(), NOW())`,
      [
        fixture.productId,
        fixture.categoryId,
        "Checkout Test Product",
        `checkout-product-${fixture.productId}`,
        "Checkout integration fixture",
        1250.5,
        "Manufacturer warranty terms",
      ],
    );

    await pool.query(
      `INSERT INTO product_variants
       (id, "productId", sku, name, price, "costPrice", "hasWarranty",
        "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NULL, NOW(), NOW())`,
      [
        fixture.variantId,
        fixture.productId,
        `CHECKOUT-${fixture.variantId}`,
        "Standard Variant",
        1250.5,
        400.25,
      ],
    );

    await pool.query(
      `INSERT INTO inventory
       (id, "productVariantId", quantity, "reservedQuantity",
        "quarantineQuantity", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
      [
        fixture.inventoryId,
        fixture.variantId,
        stock,
        reserved,
        quarantined,
      ],
    );

    await pool.query(
      `INSERT INTO carts (id, "userId", "sessionId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [
        fixture.cartId,
        guest ? null : fixture.userId,
        guest ? fixture.sessionId : null,
      ],
    );

    await pool.query(
      `INSERT INTO cart_items
       (id, "cartId", "productVariantId", quantity, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, NOW(), NOW())`,
      [
        fixture.cartItemId,
        fixture.cartId,
        fixture.variantId,
        quantity,
      ],
    );

    return fixture;
  } catch (error) {
    await cleanupFixture(fixture);
    throw error;
  }
}

async function cleanupFixture(
  fixture: CheckoutFixture,
  orderIds: string[] = [],
): Promise<void> {
  if (orderIds.length > 0) {
    await pool.query(
      `DELETE FROM orders WHERE id = ANY($1::uuid[])`,
      [orderIds],
    );
  }

  await pool.query(`DELETE FROM carts WHERE id = $1`, [fixture.cartId]);
  await pool.query(`DELETE FROM delivery_zones WHERE id = $1`, [fixture.deliveryZoneId]);
  await pool.query(`DELETE FROM guest_sessions WHERE id = $1`, [
    fixture.sessionId,
  ]);
  await pool.query(`DELETE FROM inventory WHERE id = $1`, [
    fixture.inventoryId,
  ]);
  await pool.query(`DELETE FROM product_variants WHERE id = $1`, [
    fixture.variantId,
  ]);
  await pool.query(`DELETE FROM products WHERE id = $1`, [fixture.productId]);
  await pool.query(`DELETE FROM categories WHERE id = $1`, [
    fixture.categoryId,
  ]);
  await pool.query(`DELETE FROM users WHERE id = $1`, [fixture.userId]);
}

describe("PostgreSQL customer checkout", () => {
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

  it("creates an order from current catalogue prices and snapshots inherited warranty terms", async () => {
    const fixture = await createFixture();
    const orderIds: string[] = [];

    try {
      const order = await createOrder(fixture.userId, {
        shippingAddress: fixture.shippingAddress,
      });

      orderIds.push(order.id);

      expect(order).toMatchObject({
        userId: fixture.userId,
        status: "PENDING",
        currency: "NGN",
      });
      expect(order.subtotal.toString()).toBe("2501");
      expect(order.discountAmount.toString()).toBe("0");
      expect(order.deliveryFee.toString()).toBe("350");
      expect(order.deliveryZoneName).toContain("Checkout Zone");
      expect(order.totalAmount.toString()).toBe("2851");
      expect(order.items).toHaveLength(1);
      expect(order.items[0]).toMatchObject({
        productVariantId: fixture.variantId,
        productName: "Checkout Test Product",
        variantName: "Standard Variant",
        quantity: 2,
        hasWarranty: true,
        warrantyDuration: 24,
        warrantyTerms: "Manufacturer warranty terms",
      });
      expect(order.items[0].unitPrice.toString()).toBe("1250.5");
      expect(order.items[0].totalPrice.toString()).toBe("2501");
      expect(order.items[0]).not.toHaveProperty("unitCostSnapshot");

      const costSnapshot = await pool.query(
        `SELECT "unitCostSnapshot" FROM order_items WHERE "orderId" = $1`,
        [order.id],
      );
      expect(costSnapshot.rows[0].unitCostSnapshot).toBe("400.25");

      await pool.query(
        `UPDATE product_variants SET "costPrice" = 999.99 WHERE id = $1`,
        [fixture.variantId],
      );
      const unchangedSnapshot = await pool.query(
        `SELECT "unitCostSnapshot" FROM order_items WHERE "orderId" = $1`,
        [order.id],
      );
      expect(unchangedSnapshot.rows[0].unitCostSnapshot).toBe("400.25");

      await pool.query(
        `UPDATE delivery_zones SET "deliveryFee" = 9999 WHERE id = $1`,
        [fixture.deliveryZoneId],
      );
      const persistedOrder = await pool.query(
        `SELECT "deliveryFee", "deliveryZoneName", "totalAmount"
         FROM orders WHERE id = $1`,
        [order.id],
      );
      expect(persistedOrder.rows[0]).toMatchObject({
        deliveryFee: "350.00",
        deliveryZoneName: order.deliveryZoneName,
        totalAmount: "2851.00",
      });

      const cartItems = await pool.query(
        `SELECT id FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(cartItems.rows).toHaveLength(0);
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });

  it("rejects checkout when available stock is insufficient and preserves the cart", async () => {
    const fixture = await createFixture({
      stock: 3,
      reserved: 1,
      quarantined: 1,
      quantity: 2,
    });

    try {
      await expect(
        createOrder(fixture.userId, { shippingAddress: fixture.shippingAddress }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });

      const cartItems = await pool.query(
        `SELECT quantity FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(cartItems.rows).toHaveLength(1);
      expect(cartItems.rows[0].quantity).toBe(2);

      const orders = await pool.query(
        `SELECT id FROM orders WHERE "userId" = $1`,
        [fixture.userId],
      );
      expect(orders.rows).toHaveLength(0);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("preserves the literal text value true and snapshots its customization price", async () => {
    const fixture = await createFixture();
    const orderIds: string[] = [];
    const customizationId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "priceAdjustment",
          "minLength", "maxLength", "createdAt", "updatedAt")
         VALUES ($1, $2, 'Engraving', 'TEXT', TRUE, 100, 1, 50, NOW(), NOW())`,
        [customizationId, fixture.productId],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'true', 'Engraving', 'true', 100)`,
        [randomUUID(), fixture.cartItemId, customizationId],
      );

      const order = await createOrder(fixture.userId, {
        shippingAddress: fixture.shippingAddress,
      });
      orderIds.push(order.id);

      expect(order.items[0].unitPrice.toString()).toBe("1350.5");
      expect(order.items[0].customizations).toHaveLength(1);
      expect(order.items[0].customizations[0]).toMatchObject({
        nameSnapshot: "Engraving",
        valueSnapshot: "true",
      });
      expect(order.items[0].customizations[0].priceAdjustment.toString()).toBe("100");
      const persisted = await pool.query(
        `SELECT "nameSnapshot", "valueSnapshot", "priceAdjustment"
         FROM order_item_customizations
         WHERE "orderItemId" = (SELECT id FROM order_items WHERE "orderId" = $1)`,
        [order.id],
      );
      expect(persisted.rows).toEqual([
        { nameSnapshot: "Engraving", valueSnapshot: "true", priceAdjustment: "100.00" },
      ]);
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });

  it("revalidates BOOLEAN and SELECT customizations and applies database prices", async () => {
    const fixture = await createFixture();
    const orderIds: string[] = [];
    const booleanId = randomUUID();
    const selectId = randomUUID();
    const optionId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "priceAdjustment",
          "createdAt", "updatedAt")
         VALUES
         ($1, $2, 'Gift wrap', 'BOOLEAN', FALSE, 100, NOW(), NOW()),
         ($3, $2, 'Packaging', 'SELECT', TRUE, 0, NOW(), NOW())`,
        [booleanId, fixture.productId, selectId],
      );
      await pool.query(
        `INSERT INTO product_customization_options
         (id, "customizationId", label, value, "priceAdjustment", "sortOrder")
         VALUES ($1, $2, 'Premium box', 'premium-box', 75, 0)`,
        [optionId, selectId],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'true', 'Gift wrap', 'Yes', 100)`,
        [randomUUID(), fixture.cartItemId, booleanId],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "optionId", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, $4, 'Packaging', 'Premium box', 75)`,
        [randomUUID(), fixture.cartItemId, selectId, optionId],
      );

      const order = await createOrder(fixture.userId, {
        shippingAddress: fixture.shippingAddress,
      });
      orderIds.push(order.id);

      expect(order.items[0].unitPrice.toString()).toBe("1425.5");
      expect(order.items[0].customizations).toHaveLength(2);
      expect(order.items[0].customizations.map((item) => item.valueSnapshot)).toEqual(
        expect.arrayContaining(["Yes", "Premium box"]),
      );
      const snapshots = await pool.query(
        `SELECT "nameSnapshot", "valueSnapshot", "priceAdjustment"
         FROM order_item_customizations
         WHERE "orderItemId" = (SELECT id FROM order_items WHERE "orderId" = $1)`,
        [order.id],
      );
      expect(snapshots.rows).toHaveLength(2);
      expect(snapshots.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ nameSnapshot: "Gift wrap", valueSnapshot: "Yes", priceAdjustment: "100.00" }),
          expect.objectContaining({ nameSnapshot: "Packaging", valueSnapshot: "Premium box", priceAdjustment: "75.00" }),
        ]),
      );
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });

  it("rejects checkout when customized lines collectively exceed shared variant stock", async () => {
    const fixture = await createFixture({ stock: 3, reserved: 0, quarantined: 0, quantity: 2 });
    const customizationId = randomUUID();
    const secondCartItemId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "minLength", "maxLength",
          "createdAt", "updatedAt")
         VALUES ($1, $2, 'Engraving', 'TEXT', TRUE, 1, 50, NOW(), NOW())`,
        [customizationId, fixture.productId],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'ALPHA', 'Engraving', 'ALPHA', 0)`,
        [randomUUID(), fixture.cartItemId, customizationId],
      );
      await pool.query(
        `INSERT INTO cart_items
         (id, "cartId", "productVariantId", "configurationHash", quantity, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, 2, NOW(), NOW())`,
        [secondCartItemId, fixture.cartId, fixture.variantId, createHash("sha256").update("customized-line-two").digest("hex")],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'BETA', 'Engraving', 'BETA', 0)`,
        [randomUUID(), secondCartItemId, customizationId],
      );

      await expect(
        createOrder(fixture.userId, { shippingAddress: fixture.shippingAddress }),
      ).rejects.toMatchObject({ statusCode: 409 });

      const cartItems = await pool.query(
        `SELECT quantity FROM cart_items WHERE "cartId" = $1 ORDER BY id`,
        [fixture.cartId],
      );
      expect(cartItems.rows).toHaveLength(2);
      expect(cartItems.rows.reduce((sum: number, item: { quantity: number }) => sum + item.quantity, 0)).toBe(4);
      const orders = await pool.query(
        `SELECT id FROM orders WHERE "userId" = $1`,
        [fixture.userId],
      );
      expect(orders.rows).toHaveLength(0);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("enforces shared stock when adding a second customization configuration", async () => {
    const fixture = await createFixture({ stock: 3, reserved: 0, quarantined: 0, quantity: 2 });
    const customizationId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "minLength", "maxLength",
          "createdAt", "updatedAt")
         VALUES ($1, $2, 'Engraving', 'TEXT', TRUE, 1, 50, NOW(), NOW())`,
        [customizationId, fixture.productId],
      );

      await expect(
        addCartItem(fixture.userId, {
          productVariantId: fixture.variantId,
          quantity: 2,
          customizations: [{ customizationId, value: "BETA" }],
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      const items = await pool.query(
        `SELECT quantity FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(items.rows).toHaveLength(1);
      expect(items.rows[0].quantity).toBe(2);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("enforces shared stock when adding a customization to a guest cart", async () => {
    const fixture = await createFixture({ guest: true, stock: 3, reserved: 0, quarantined: 0, quantity: 2 });
    const customizationId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "minLength", "maxLength",
          "createdAt", "updatedAt")
         VALUES ($1, $2, 'Engraving', 'TEXT', TRUE, 1, 50, NOW(), NOW())`,
        [customizationId, fixture.productId],
      );

      await expect(
        addGuestCartItem(fixture.sessionId, {
          productVariantId: fixture.variantId,
          quantity: 2,
          customizations: [{ customizationId, value: "BETA" }],
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      const items = await pool.query(
        `SELECT quantity FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(items.rows).toHaveLength(1);
      expect(items.rows[0].quantity).toBe(2);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("preserves guest customization snapshots and shared stock when transferring a cart", async () => {
    const fixture = await createFixture({ guest: true, stock: 3, reserved: 0, quarantined: 0, quantity: 2 });
    const userId = randomUUID();
    const customizationId = randomUUID();
    const secondCartItemId = randomUUID();

    try {
      await pool.query(
        `INSERT INTO users
         (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
         VALUES ($1, $2, 'test-password-hash', 'Merge', 'Tester', NOW(), NOW())`,
        [userId, `${userId}@cart-merge-test.local`],
      );
      await pool.query(
        `INSERT INTO product_customizations
         (id, "productId", name, type, "isRequired", "minLength", "maxLength",
          "createdAt", "updatedAt")
         VALUES ($1, $2, 'Engraving', 'TEXT', TRUE, 1, 50, NOW(), NOW())`,
        [customizationId, fixture.productId],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'ALPHA', 'Engraving', 'ALPHA', 0)`,
        [randomUUID(), fixture.cartItemId, customizationId],
      );
      await pool.query(
        `INSERT INTO cart_items
         (id, "cartId", "productVariantId", "configurationHash", quantity, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, 2, NOW(), NOW())`,
        [secondCartItemId, fixture.cartId, fixture.variantId, createHash("sha256").update("customized-merge-line").digest("hex")],
      );
      await pool.query(
        `INSERT INTO cart_item_customizations
         (id, "cartItemId", "customizationId", "inputValue", "nameSnapshot",
          "valueSnapshot", "priceAdjustment")
         VALUES ($1, $2, $3, 'BETA', 'Engraving', 'BETA', 0)`,
        [randomUUID(), secondCartItemId, customizationId],
      );

      const result = await mergeGuestCartIntoUserCart(userId, fixture.sessionId);
      expect(result.merged).toBe(true);
      expect(result.adjustedItems).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            requestedQuantity: 2,
            mergedQuantity: 2,
            reason: "Insufficient remaining stock for this configuration; retained for review",
          }),
        ]),
      );

      const transferred = await pool.query(
        `SELECT ci.id, ci.quantity, cic."valueSnapshot"
         FROM cart_items ci
         LEFT JOIN cart_item_customizations cic ON cic."cartItemId" = ci.id
         WHERE ci."cartId" = $1
         ORDER BY ci.id`,
        [fixture.cartId],
      );
      expect(transferred.rows.reduce((sum: number, item: { quantity: number }) => sum + item.quantity, 0)).toBe(4);
      const mergedCart = await getCart(userId);
      expect(mergedCart.items).toHaveLength(2);
      expect(mergedCart.items.every((item) => !item.isAvailable)).toBe(true);
      expect(transferred.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ valueSnapshot: "ALPHA" }),
          expect.objectContaining({ valueSnapshot: "BETA" }),
        ]),
      );
      const owner = await pool.query(
        `SELECT "userId", "sessionId" FROM carts WHERE id = $1`,
        [fixture.cartId],
      );
      expect(owner.rows[0]).toMatchObject({ userId, sessionId: null });
    } finally {
      await cleanupFixture(fixture);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
    }
  });

  it("uses the state-wide delivery zone fallback during checkout", async () => {
    const fixture = await createFixture();
    const orderIds: string[] = [];
    try {
      await pool.query('UPDATE delivery_zone_locations SET city = \'*\' WHERE "zoneId" = $1', [fixture.deliveryZoneId]);
      const order = await createOrder(fixture.userId, { shippingAddress: fixture.shippingAddress });
      orderIds.push(order.id);
      expect(order.deliveryFee.toString()).toBe("350");
      expect(order.deliveryZoneName).toContain("Checkout Zone");
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });

  it("rejects an unserved destination without consuming the cart", async () => {
    const fixture = await createFixture();
    try {
      await expect(
        createOrder(fixture.userId, {
          shippingAddress: { ...fixture.shippingAddress, city: `Unserved ${randomUUID()}` },
        }),
      ).rejects.toMatchObject({ statusCode: 422 });

      const cartItems = await pool.query(
        `SELECT id FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(cartItems.rows).toHaveLength(1);
    } finally {
      await cleanupFixture(fixture);
    }
  });

  it("serializes concurrent checkout requests for the same cart", async () => {
    const fixture = await createFixture();
    const orderIds: string[] = [];

    try {
      const results = await Promise.allSettled([
        createOrder(fixture.userId, { shippingAddress: fixture.shippingAddress }),
        createOrder(fixture.userId, { shippingAddress: fixture.shippingAddress }),
      ]);

      const successful = results.filter(
        (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof createOrder>>> =>
          result.status === "fulfilled",
      );
      const rejected = results.filter((result) => result.status === "rejected");

      orderIds.push(...successful.map((result) => result.value.id));

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const orders = await pool.query(
        `SELECT id FROM orders WHERE "userId" = $1`,
        [fixture.userId],
      );
      expect(orders.rows).toHaveLength(1);

      const cartItems = await pool.query(
        `SELECT id FROM cart_items WHERE "cartId" = $1`,
        [fixture.cartId],
      );
      expect(cartItems.rows).toHaveLength(0);
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });

  it("creates a guest order with a one-time access token and stores only its hash", async () => {
    const fixture = await createFixture({ guest: true });
    const orderIds: string[] = [];

    try {
      const result = await createGuestOrder(fixture.sessionId, {
        shippingAddress: fixture.shippingAddress,
        customerEmail: "guest-checkout@example.test",
      });

      orderIds.push(result.order.id);

      expect(result.guestAccessToken).toMatch(/^[a-f0-9]{64}$/);
      expect(result.order).toMatchObject({
        userId: null,
        customerName: shippingAddress.fullName,
        customerEmail: "guest-checkout@example.test",
        customerPhone: shippingAddress.phone,
        status: "PENDING",
      });
      expect(result.order).not.toHaveProperty("guestAccessTokenHash");
      expect(result.order.deliveryFee.toString()).toBe("350");
      expect(result.order.totalAmount.toString()).toBe("2851");

      const storedOrder = await pool.query(
        `SELECT "guestAccessTokenHash"
         FROM orders WHERE id = $1`,
        [result.order.id],
      );
      expect(storedOrder.rows[0].guestAccessTokenHash).toBe(
        createHash("sha256").update(result.guestAccessToken).digest("hex"),
      );

      const retrieved = await getGuestOrder(
        result.order.id,
        result.guestAccessToken,
      );
      expect(retrieved.id).toBe(result.order.id);
      expect(retrieved.items[0]).not.toHaveProperty("unitCostSnapshot");

      await expect(
        getGuestOrder(result.order.id, randomUUID().replace(/-/g, "").padEnd(64, "a")),
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    } finally {
      await cleanupFixture(fixture, orderIds);
    }
  });
});
