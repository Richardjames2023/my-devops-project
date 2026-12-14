import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Safety check failed: warehouse receiving tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 6 });
const [
  { amendPurchaseOrderTolerance, approvePurchaseOrder, completePutaway, createPurchaseOrder, inspectGoods, issuePurchaseOrder, receiveGoods, registerVariantBarcode, lookupReceivingBarcode, updatePurchaseOrder },
  { disconnectDatabase },
] = await Promise.all([
  import("../src/modules/warehouse-receiving/receiving.service"),
  import("../src/infrastructure/prisma/client"),
]);

type Fixture = {
  staffId: string;
  categoryId: string;
  productId: string;
  variantId: string;
  purchaseOrderId: string;
  purchaseOrderLineId: string;
  inventoryId: string;
  warehouseId: string;
  receivingLocationId: string;
  quarantineLocationId: string;
  storageLocationId: string;
  supplierId?: string;
  additionalVariantId?: string;
};

async function createFixture(options: { orderedQuantity?: number; tolerance?: number; initialStock?: number; issue?: boolean } = {}): Promise<Fixture> {
  const suffix = randomUUID();
  const fixture: Fixture = {
    staffId: randomUUID(),
    categoryId: randomUUID(),
    productId: randomUUID(),
    variantId: randomUUID(),
    purchaseOrderId: "",
    purchaseOrderLineId: "",
    inventoryId: randomUUID(),
    warehouseId: randomUUID(),
    receivingLocationId: randomUUID(),
    quarantineLocationId: randomUUID(),
    storageLocationId: randomUUID(),
  };

  await pool.query(
    `INSERT INTO staff_accounts (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
     VALUES ($1, $2, 'Warehouse', 'Tester', 'ACTIVE', NOW(), NOW())`,
    [fixture.staffId, `${fixture.staffId}@warehouse-receiving.test`],
  );
  await pool.query(
    `INSERT INTO warehouses (id, code, name, "createdAt", "updatedAt")
     VALUES ($1, $2, 'Warehouse Test', NOW(), NOW())`,
    [fixture.warehouseId, `WH-${suffix}`],
  );
  await pool.query(
    `INSERT INTO warehouse_locations (id, "warehouseId", code, name, type, "createdAt", "updatedAt")
     VALUES
       ($1, $4, 'RECEIVING', 'Receiving bay', 'RECEIVING', NOW(), NOW()),
       ($2, $4, 'QUARANTINE', 'Quarantine area', 'QUARANTINE', NOW(), NOW()),
       ($3, $4, 'A-01', 'Storage A-01', 'STORAGE', NOW(), NOW())`,
    [fixture.receivingLocationId, fixture.quarantineLocationId, fixture.storageLocationId, fixture.warehouseId],
  );
  await pool.query(
    `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, NOW(), NOW())`,
    [fixture.categoryId, `Warehouse Category ${suffix}`, `warehouse-category-${suffix}`],
  );
  await pool.query(
    `INSERT INTO products (id, "categoryId", name, slug, "basePrice", "createdAt", "updatedAt")
     VALUES ($1, $2, 'Warehouse Test Product', $3, 1000, NOW(), NOW())`,
    [fixture.productId, fixture.categoryId, `warehouse-product-${suffix}`],
  );
  await pool.query(
    `INSERT INTO product_variants (id, "productId", sku, name, price, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, 'Standard', 1000, NOW(), NOW())`,
    [fixture.variantId, fixture.productId, `WAREHOUSE-${suffix}`],
  );

  if (options.initialStock !== undefined) {
    await pool.query(
      `INSERT INTO inventory (id, "productVariantId", quantity, "reservedQuantity", "quarantineQuantity", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 0, 0, NOW(), NOW())`,
      [fixture.inventoryId, fixture.variantId, options.initialStock],
    );
  }

  const order = await createPurchaseOrder({
    reference: `PO-WH-${suffix}`,
    supplierName: "Warehouse Receiving Test Supplier",
    currency: "NGN",
    overReceiptTolerancePct: options.tolerance ?? 0,
    lines: [{ productVariantId: fixture.variantId, orderedQuantity: options.orderedQuantity ?? 10, unitCost: "425.50" }],
  }, fixture.staffId);

  fixture.purchaseOrderId = order.id;
  fixture.purchaseOrderLineId = order.lines[0].id;
  if (options.issue !== false) {
    await approvePurchaseOrder(order.id, fixture.staffId);
    await issuePurchaseOrder(order.id, fixture.staffId);
  }
  return fixture;
}

async function cleanupFixture(f: Fixture) {
  if (f.purchaseOrderId) {
    await pool.query(`DELETE FROM putaway_movements WHERE "putawayTaskId" IN (SELECT id FROM putaway_tasks WHERE "goodsReceiptLineId" IN (SELECT id FROM goods_receipt_lines WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1)))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM putaway_tasks WHERE "goodsReceiptLineId" IN (SELECT id FROM goods_receipt_lines WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM goods_inspection_lines WHERE "goodsInspectionId" IN (SELECT id FROM goods_inspections WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM goods_inspections WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1)`, [f.purchaseOrderId]);
    await pool.query(
      `DELETE FROM audit_logs WHERE "entity" = 'GoodsReceipt' AND "entityId" IN
       (SELECT id::text FROM goods_receipts WHERE "purchaseOrderId" = $1)`,
      [f.purchaseOrderId],
    );
    await pool.query(`DELETE FROM inventory_serial_units WHERE "goodsReceiptLineId" IN (SELECT id FROM goods_receipt_lines WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM supplier_invoices WHERE "purchaseOrderId" = $1`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM inventory_batch_location_balances WHERE "batchId" IN (SELECT id FROM inventory_batches WHERE "sourceReceiptLineId" IN (SELECT id FROM goods_receipt_lines WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1)))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM inventory_batches WHERE "sourceReceiptLineId" IN (SELECT id FROM goods_receipt_lines WHERE "goodsReceiptId" IN (SELECT id FROM goods_receipts WHERE "purchaseOrderId" = $1))`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM goods_receipts WHERE "purchaseOrderId" = $1`, [f.purchaseOrderId]);
    await pool.query(`DELETE FROM purchase_orders WHERE id = $1`, [f.purchaseOrderId]);
    if (f.supplierId) await pool.query(`DELETE FROM suppliers WHERE id = $1`, [f.supplierId]);
  }
  await pool.query(`DELETE FROM audit_logs WHERE "staffAccountId" = $1`, [f.staffId]);
  await pool.query(`DELETE FROM inventory_location_movements WHERE "productVariantId" = $1`, [f.variantId]);
  await pool.query(`DELETE FROM quarantine_dispositions WHERE "productVariantId" = $1`, [f.variantId]);
  await pool.query(`DELETE FROM inventory_location_balances WHERE "productVariantId" = $1`, [f.variantId]);
  await pool.query(`DELETE FROM warehouse_locations WHERE "warehouseId" = $1`, [f.warehouseId]);
  await pool.query(`DELETE FROM warehouses WHERE id = $1`, [f.warehouseId]);
  await pool.query(`DELETE FROM stock_movements WHERE "inventoryId" IN
    (SELECT id FROM inventory WHERE "productVariantId" = $1)`, [f.inventoryId]);
  await pool.query(`DELETE FROM inventory WHERE "productVariantId" = $1`, [f.variantId]);
  await pool.query(`DELETE FROM product_variant_barcodes WHERE "productVariantId" = $1`, [f.variantId]);
  if (f.additionalVariantId) await pool.query(`DELETE FROM product_variants WHERE id = $1`, [f.additionalVariantId]);
  await pool.query(`DELETE FROM product_variants WHERE id = $1`, [f.variantId]);
  await pool.query(`DELETE FROM products WHERE id = $1`, [f.productId]);
  await pool.query(`DELETE FROM categories WHERE id = $1`, [f.categoryId]);
  await pool.query(`DELETE FROM staff_accounts WHERE id = $1`, [f.staffId]);
}

function receiptInput(f: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: `receive-${randomUUID()}`,
    receiptNumber: `GR-WH-${randomUUID()}`,
    warehouseId: f.warehouseId,
    receivingLocationId: f.receivingLocationId,
    quarantineLocationId: f.quarantineLocationId,
    lines: [{
      purchaseOrderLineId: f.purchaseOrderLineId,
      deliveredQuantity: 5,
      acceptedQuantity: 4,
      damagedQuantity: 1,
      damageReason: "Crushed carton",
    }],
    ...overrides,
  };
}

describe("PostgreSQL warehouse goods receiving", () => {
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

  it("edits draft purchase orders across supplier, currency, references, and line membership", async () => {
    const f = await createFixture({ issue: false });
    try {
      const { createSupplier } = await import("../src/modules/warehouse-receiving/supplier.service");
      const supplier = await createSupplier(f.staffId, {
        code: `PO-SUP-${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Purchase Order Edit Supplier",
        defaultCurrency: "USD",
        paymentTerms: "Net 30",
      });
      f.supplierId = supplier.id;
      const additionalVariantId = randomUUID();
      f.additionalVariantId = additionalVariantId;
      await pool.query(
        `INSERT INTO product_variants (id, "productId", sku, name, price, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'Alternate', 1200, NOW(), NOW())`,
        [additionalVariantId, f.productId, `ALT-${randomUUID()}`],
      );
      const expectedDeliveryDate = new Date("2027-01-15T00:00:00.000Z");
      await updatePurchaseOrder(f.purchaseOrderId, {
        supplierId: supplier.id,
        supplierReference: "SUPPLIER-PO-778",
        currency: "EUR",
        expectedDeliveryDate,
        paymentTerms: "Net 45",
        notes: "Updated draft before approval",
        lines: [
          { productVariantId: f.variantId, orderedQuantity: 12, unitCost: "430.00" },
          { productVariantId: additionalVariantId, orderedQuantity: 4, unitCost: "700.00" },
        ],
      }, f.staffId);

      let order = await pool.query(
        `SELECT "supplierId", "supplierReference", currency, "paymentTerms", notes,
                "expectedDeliveryDate"::date AS "expectedDeliveryDate"
         FROM purchase_orders WHERE id=$1`,
        [f.purchaseOrderId],
      );
      expect(order.rows[0]).toMatchObject({
        supplierId: supplier.id,
        supplierReference: "SUPPLIER-PO-778",
        currency: "EUR",
        paymentTerms: "Net 45",
        notes: "Updated draft before approval",
      });
      expect(new Date(order.rows[0].expectedDeliveryDate).toISOString().slice(0, 10)).toBe("2027-01-15");
      let lines = await pool.query(
        `SELECT "productVariantId", "orderedQuantity", "unitCost", currency
         FROM purchase_order_lines WHERE "purchaseOrderId"=$1 ORDER BY "orderedQuantity"`,
        [f.purchaseOrderId],
      );
      expect(lines.rows).toHaveLength(2);
      expect(lines.rows.map((line: { currency: string }) => line.currency)).toEqual(["EUR", "EUR"]);

      await updatePurchaseOrder(f.purchaseOrderId, {
        lines: [{ productVariantId: f.variantId, orderedQuantity: 8, unitCost: "440.00" }],
      }, f.staffId);
      lines = await pool.query(
        `SELECT "productVariantId", "orderedQuantity", "unitCost", currency
         FROM purchase_order_lines WHERE "purchaseOrderId"=$1`,
        [f.purchaseOrderId],
      );
      expect(lines.rows).toHaveLength(1);
      expect(lines.rows[0]).toMatchObject({ productVariantId: f.variantId, orderedQuantity: 8, unitCost: "440.00", currency: "EUR" });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("creates purchase orders as drafts and issues them through an audited transition", async () => {
    const f = await createFixture({ orderedQuantity: 10, issue: false });
    try {
      const before = await pool.query(`SELECT status FROM purchase_orders WHERE id = $1`, [f.purchaseOrderId]);
      expect(before.rows[0].status).toBe("DRAFT");

      await expect(issuePurchaseOrder(f.purchaseOrderId, f.staffId)).rejects.toMatchObject({ statusCode: 409 });
      const approved = await approvePurchaseOrder(f.purchaseOrderId, f.staffId);
      expect(approved.status).toBe("APPROVED");
      const issued = await issuePurchaseOrder(f.purchaseOrderId, f.staffId);
      expect(issued.status).toBe("OPEN");

      const audit = await pool.query(
        `SELECT action, "oldValues", "newValues" FROM audit_logs
         WHERE "entity" = 'PurchaseOrder' AND "entityId" = $1 AND action = 'PURCHASE_ORDER_ISSUED'`,
        [f.purchaseOrderId],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].oldValues).toMatchObject({ status: "APPROVED" });
      expect(audit.rows[0].newValues).toMatchObject({ status: "OPEN" });

      await expect(issuePurchaseOrder(f.purchaseOrderId, f.staffId)).rejects.toMatchObject({ statusCode: 409 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("records partial delivery in staging, quarantines damaged units, and snapshots PO cost", async () => {
    const f = await createFixture({ orderedQuantity: 10, initialStock: 3 });
    try {
      const input = receiptInput(f);
      const result = await receiveGoods(f.purchaseOrderId, input, f.staffId);
      expect(result.replayed).toBe(false);

      const inventory = await pool.query(
        `SELECT quantity, "reservedQuantity", "quarantineQuantity" FROM inventory WHERE "productVariantId" = $1`,
        [f.variantId],
      );
      expect(inventory.rows[0]).toMatchObject({
        quantity: 3,
        reservedQuantity: 0,
        quarantineQuantity: 1,
      });

      const receiptLine = await pool.query(
        `SELECT "deliveredQuantity", "acceptedQuantity", "damagedQuantity", "unitCost", "damageReason"
         FROM goods_receipt_lines WHERE "goodsReceiptId" = $1`,
        [result.receipt.id],
      );
      expect(receiptLine.rows[0]).toMatchObject({
        deliveredQuantity: 5,
        acceptedQuantity: 4,
        damagedQuantity: 1,
        unitCost: "425.50",
        damageReason: "Crushed carton",
      });

      const movement = await pool.query(
        `SELECT type, quantity, reference, notes FROM stock_movements WHERE "inventoryId" = $1`,
        [f.inventoryId],
      );
      expect(movement.rows).toHaveLength(1);
      expect(movement.rows[0]).toMatchObject({
        type: "STAGED",
        quantity: 5,
        reference: input.receiptNumber,
      });
      expect(movement.rows[0].notes).toContain("quarantined damaged: 1");

      const po = await pool.query(`SELECT status FROM purchase_orders WHERE id = $1`, [f.purchaseOrderId]);
      expect(po.rows[0].status).toBe("PARTIALLY_RECEIVED");
    } finally {
      await cleanupFixture(f);
    }
  });

  it("rejects over-receiving beyond the default zero tolerance without changing stock", async () => {
    const f = await createFixture({ orderedQuantity: 5 });
    try {
      const input = receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 6,
          acceptedQuantity: 6,
          damagedQuantity: 0,
        }],
      });
      await expect(receiveGoods(f.purchaseOrderId, input, f.staffId)).rejects.toMatchObject({
        code: "OVER_RECEIPT_NOT_ALLOWED",
        statusCode: 409,
      });

      const counts = await pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM goods_receipts WHERE "purchaseOrderId" = $1) AS receipts,
          (SELECT COUNT(*)::int FROM stock_movements WHERE "inventoryId" IN
            (SELECT id FROM inventory WHERE "productVariantId" = $2)) AS movements`,
        [f.purchaseOrderId, f.variantId],
      );
      expect(counts.rows[0]).toEqual({ receipts: 0, movements: 0 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("replays an idempotent receipt without adding inventory or stock movements twice", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const input = receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 3,
          acceptedQuantity: 3,
          damagedQuantity: 0,
        }],
      });
      const first = await receiveGoods(f.purchaseOrderId, input, f.staffId);
      const replay = await receiveGoods(f.purchaseOrderId, input, f.staffId);

      expect(first.replayed).toBe(false);
      expect(replay.replayed).toBe(true);
      expect(replay.receipt.id).toBe(first.receipt.id);

      const counts = await pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM goods_receipts WHERE "purchaseOrderId" = $1) AS receipts,
          (SELECT COUNT(*)::int FROM stock_movements WHERE "inventoryId" IN
            (SELECT id FROM inventory WHERE "productVariantId" = $2)) AS movements,
          (SELECT quantity FROM inventory WHERE "productVariantId" = $2) AS quantity`,
        [f.purchaseOrderId, f.variantId],
      );
      expect(counts.rows[0]).toEqual({ receipts: 1, movements: 1, quantity: 0 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("resolves a registered barcode to its PO line and rejects an unknown barcode", async () => {
    const f = await createFixture();
    const barcode = `00${randomUUID().replace(/\\D/g, "").padEnd(11, "0").slice(0, 11)}`;
    try {
      await registerVariantBarcode(f.variantId, {
        barcode,
        symbology: "EAN13",
        packagingLevel: "UNIT",
        isPrimary: true,
      });
      const match = await lookupReceivingBarcode(f.purchaseOrderId, barcode);
      expect(match).toMatchObject({
        barcode,
        productVariantId: f.variantId,
        purchaseOrderLineId: f.purchaseOrderLineId,
        orderedQuantity: 10,
        previouslyReceivedQuantity: 0,
        unitCost: "425.5",
      });
      await expect(
        lookupReceivingBarcode(f.purchaseOrderId, "0099999999998"),
      ).rejects.toMatchObject({ statusCode: 404 });

      const cartonBarcode = `CARTON-${randomUUID()}`;
      await registerVariantBarcode(f.variantId, {
        barcode: cartonBarcode,
        symbology: "CODE128",
        packagingLevel: "CARTON",
        unitsPerPackage: 6,
        isPrimary: false,
      });
      const carton = await lookupReceivingBarcode(f.purchaseOrderId, cartonBarcode);
      expect(carton).toMatchObject({ packagingLevel: "CARTON", unitsPerPackage: 6 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("allows a receipt within the configured over-receipt tolerance", async () => {
    const f = await createFixture({ orderedQuantity: 10, tolerance: 10 });
    try {
      const input = receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 11,
          acceptedQuantity: 11,
          damagedQuantity: 0,
        }],
      });
      const result = await receiveGoods(f.purchaseOrderId, input, f.staffId);
      expect(result.replayed).toBe(false);

      const state = await pool.query(
        `SELECT po.status, po."overReceiptTolerancePct", i.quantity
         FROM purchase_orders po
         JOIN inventory i ON i."productVariantId" = $2
         WHERE po.id = $1`,
        [f.purchaseOrderId, f.variantId],
      );
      expect(state.rows[0]).toMatchObject({
        status: "RECEIVED",
        overReceiptTolerancePct: "10.00",
        quantity: 0,
      });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("rejects a receipt above the configured over-receipt tolerance without stock changes", async () => {
    const f = await createFixture({ orderedQuantity: 10, tolerance: 10 });
    try {
      const input = receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 12,
          acceptedQuantity: 12,
          damagedQuantity: 0,
        }],
      });
      await expect(receiveGoods(f.purchaseOrderId, input, f.staffId)).rejects.toMatchObject({
        code: "OVER_RECEIPT_NOT_ALLOWED",
        statusCode: 409,
      });
      const state = await pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM goods_receipts WHERE "purchaseOrderId" = $1) AS receipts,
          (SELECT COUNT(*)::int FROM stock_movements WHERE "inventoryId" IN
            (SELECT id FROM inventory WHERE "productVariantId" = $2)) AS movements,
          (SELECT quantity FROM inventory WHERE "productVariantId" = $2) AS quantity`,
        [f.purchaseOrderId, f.variantId],
      );
      expect(state.rows[0]).toEqual({ receipts: 0, movements: 0, quantity: null });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("records a manager tolerance amendment and prevents reducing it below received quantities", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    const secondVariantId = randomUUID();
    try {
      await pool.query(
        `INSERT INTO product_variants (id, "productId", sku, name, price, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'Second Standard', 1000, NOW(), NOW())`,
        [secondVariantId, f.productId, `WAREHOUSE-SECOND-${randomUUID()}`],
      );
      await pool.query(
        `INSERT INTO purchase_order_lines (id, "purchaseOrderId", "productVariantId", "orderedQuantity", "unitCost", currency)
         VALUES ($1, $2, $3, 10, 425.50, 'NGN')`,
        [randomUUID(), f.purchaseOrderId, secondVariantId],
      );

      const amended = await amendPurchaseOrderTolerance(f.purchaseOrderId, {
        overReceiptTolerancePct: 20,
        reason: "Supplier contract authorises a 20 percent delivery variance",
      }, f.staffId);
      expect(amended.overReceiptTolerancePct.toString()).toBe("20");

      const receipt = receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 11,
          acceptedQuantity: 11,
          damagedQuantity: 0,
        }],
      });
      await receiveGoods(f.purchaseOrderId, receipt, f.staffId);

      await expect(amendPurchaseOrderTolerance(f.purchaseOrderId, {
        overReceiptTolerancePct: 5,
        reason: "Attempt to reduce tolerance after excess units arrived",
      }, f.staffId)).rejects.toMatchObject({
        code: "TOLERANCE_BELOW_RECEIVED_QUANTITY",
        statusCode: 409,
      });

      const audit = await pool.query(
        `SELECT action, "oldValues", "newValues" FROM audit_logs
         WHERE entity = 'PurchaseOrder' AND "entityId" = $1
           AND action = 'PURCHASE_ORDER_RECEIPT_TOLERANCE_AMENDED'`,
        [f.purchaseOrderId],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0].oldValues).toMatchObject({ overReceiptTolerancePct: "0" });
      expect(audit.rows[0].newValues).toMatchObject({
        overReceiptTolerancePct: 20,
        reason: "Supplier contract authorises a 20 percent delivery variance",
      });
    } finally {
      await cleanupFixture(f);
      await pool.query(`DELETE FROM product_variants WHERE id = $1`, [secondVariantId]);
    }
  });

  it("keeps received goods unavailable until inspection and completed putaway", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const receipt = await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 5,
          acceptedQuantity: 5,
          damagedQuantity: 0,
        }],
      }), f.staffId);
      let inventory = await pool.query(`SELECT quantity, "quarantineQuantity" FROM inventory WHERE "productVariantId" = $1`, [f.variantId]);
      expect(inventory.rows[0]).toEqual({ quantity: 0, quarantineQuantity: 0 });

      const inspection = await inspectGoods(receipt.receipt.id, {
        reference: `INSP-${randomUUID()}`,
        idempotencyKey: `inspect-${randomUUID()}`,
        lines: [{
          goodsReceiptLineId: receipt.receipt.lines[0].id,
          inspectedQuantity: 5,
          acceptedQuantity: 4,
          rejectedQuantity: 1,
          reason: "Failed visual inspection",
        }],
      }, f.staffId);
      expect(inspection.replayed).toBe(false);

      inventory = await pool.query(`SELECT quantity, "quarantineQuantity" FROM inventory WHERE "productVariantId" = $1`, [f.variantId]);
      expect(inventory.rows[0]).toEqual({ quantity: 0, quarantineQuantity: 1 });

      const tasks = await pool.query(`SELECT id, "eligibleQuantity", "movedQuantity", status FROM putaway_tasks WHERE "goodsReceiptLineId" = $1`, [receipt.receipt.lines[0].id]);
      expect(tasks.rows).toHaveLength(1);
      expect(tasks.rows[0]).toMatchObject({ eligibleQuantity: 4, movedQuantity: 0, status: "PENDING" });

      const putaway = await completePutaway(tasks.rows[0].id, {
        destinationLocationId: f.storageLocationId,
        quantity: 3,
        idempotencyKey: `putaway-${randomUUID()}`,
      }, f.staffId);
      expect(putaway.replayed).toBe(false);
      inventory = await pool.query(`SELECT quantity, "quarantineQuantity" FROM inventory WHERE "productVariantId" = $1`, [f.variantId]);
      expect(inventory.rows[0]).toEqual({ quantity: 3, quarantineQuantity: 1 });

      await expect(completePutaway(tasks.rows[0].id, {
        destinationLocationId: f.storageLocationId,
        quantity: 2,
        idempotencyKey: `putaway-over-${randomUUID()}`,
      }, f.staffId)).rejects.toMatchObject({ statusCode: 409 });

      const replay = await completePutaway(tasks.rows[0].id, {
        destinationLocationId: f.storageLocationId,
        quantity: 3,
        idempotencyKey: (await pool.query(`SELECT "idempotencyKey" FROM putaway_movements WHERE "putawayTaskId" = $1`, [tasks.rows[0].id])).rows[0].idempotencyKey,
      }, f.staffId);
      expect(replay.replayed).toBe(true);
      const balance = await pool.query(`SELECT quantity FROM inventory_location_balances WHERE "locationId" = $1 AND "productVariantId" = $2`, [f.storageLocationId, f.variantId]);
      expect(balance.rows[0].quantity).toBe(3);
    } finally {
      await cleanupFixture(f);
    }
  });

  it("rejects inspection totals beyond the accepted quantity and requires a rejection reason", async () => {
    const f = await createFixture();
    try {
      const receipt = await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 4,
          acceptedQuantity: 4,
          damagedQuantity: 0,
        }],
      }), f.staffId);
      await expect(inspectGoods(receipt.receipt.id, {
        reference: `INSP-${randomUUID()}`,
        idempotencyKey: `inspect-over-${randomUUID()}`,
        lines: [{
          goodsReceiptLineId: receipt.receipt.lines[0].id,
          inspectedQuantity: 5,
          acceptedQuantity: 5,
          rejectedQuantity: 0,
        }],
      }, f.staffId)).rejects.toMatchObject({ statusCode: 409 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("serializes cumulative supplier invoices, prevents duplicate invoice numbers, and audits review decisions", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const { createSupplier, updateSupplier } = await import("../src/modules/warehouse-receiving/supplier.service");
      const { createSupplierInvoice, reviewSupplierInvoice } = await import("../src/modules/warehouse-receiving/supplier-invoice.service");
      const supplier = await createSupplier(f.staffId, {
        code: `SUP-${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Invoice Reconciliation Test Supplier",
        defaultCurrency: "NGN",
        paymentTerms: "Net 30",
      });
      f.supplierId = supplier.id;
      const updatedSupplier = await updateSupplier(f.staffId, supplier.id, {
        contactName: "Accounts Payable Contact",
        email: "ap@supplier.test",
        paymentTerms: "Net 45",
        defaultCurrency: "USD",
      });
      expect(updatedSupplier).toMatchObject({
        contactName: "Accounts Payable Contact",
        email: "ap@supplier.test",
        paymentTerms: "Net 45",
        defaultCurrency: "USD",
      });
      await pool.query(`UPDATE purchase_orders SET "supplierId" = $1 WHERE id = $2`, [supplier.id, f.purchaseOrderId]);

      await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{ purchaseOrderLineId: f.purchaseOrderLineId, deliveredQuantity: 5, acceptedQuantity: 5, damagedQuantity: 0 }],
      }), f.staffId);

      const invoiceInput = (invoiceNumber: string, quantity: number) => ({
        invoiceNumber,
        purchaseOrderId: f.purchaseOrderId,
        invoiceDate: new Date(),
        lines: [{ purchaseOrderLineId: f.purchaseOrderLineId, invoicedQuantity: quantity, invoicedUnitCost: "425.50" }],
      });
      const [first, second] = await Promise.all([
        createSupplierInvoice(invoiceInput(`INV-A-${randomUUID()}`, 3), f.staffId),
        createSupplierInvoice(invoiceInput(`INV-B-${randomUUID()}`, 3), f.staffId),
      ]);
      expect([first.status, second.status].sort()).toEqual(["DRAFT", "VARIANCE"]);
      expect(Number(first.varianceTotal) + Number(second.varianceTotal)).toBe(425.5);

      const allLines = await pool.query(
        `SELECT COALESCE(SUM(l."invoicedQuantity"), 0)::int AS invoiced,
                COALESCE(SUM(l."quantityVariance"), 0)::int AS quantity_variance
         FROM supplier_invoice_lines l
         JOIN supplier_invoices i ON i.id = l."supplierInvoiceId"
         WHERE i."purchaseOrderId" = $1 AND i.status <> 'REJECTED'`,
        [f.purchaseOrderId],
      );
      expect(allLines.rows[0]).toEqual({ invoiced: 6, quantity_variance: 1 });

      const duplicateNumber = first.invoiceNumber;
      await expect(createSupplierInvoice(invoiceInput(duplicateNumber, 1), f.staffId))
        .rejects.toMatchObject({ statusCode: 409 });

      const varianceInvoice = first.status === "VARIANCE" ? first : second;
      const ordinaryInvoice = first.status === "DRAFT" ? first : second;
      const approved = await reviewSupplierInvoice(varianceInvoice.id, "APPROVED", "Approved after supplier variance review", f.staffId);
      expect(approved.status).toBe("APPROVED");
      const rejected = await reviewSupplierInvoice(ordinaryInvoice.id, "REJECTED", "Duplicate supporting paperwork", f.staffId);
      expect(rejected.status).toBe("REJECTED");
      await expect(reviewSupplierInvoice(ordinaryInvoice.id, "APPROVED", "Attempt second review", f.staffId))
        .rejects.toMatchObject({ statusCode: 409 });

      const audit = await pool.query(
        `SELECT action FROM audit_logs WHERE "staffAccountId" = $1 AND entity = 'SupplierInvoice'`,
        [f.staffId],
      );
      expect(audit.rows.map((row: { action: string }) => row.action)).toEqual(expect.arrayContaining([
        "SUPPLIER_INVOICE_RECORDED",
        "SUPPLIER_INVOICE_APPROVED",
        "SUPPLIER_INVOICE_REJECTED",
      ]));
    } finally {
      await cleanupFixture(f);
    }
  });

  it("audits warehouse creation, location creation, and staff assignment changes", async () => {
    const f = await createFixture();
    const warehouseCode = `AUD-${randomUUID().slice(0, 8).toUpperCase()}`;
    let warehouseId = "";
    try {
      const { createWarehouse, createWarehouseLocation } = await import("../src/modules/warehouse-receiving/receiving.service");
      const { setWarehouseStaffAssignment } = await import("../src/modules/warehouse-receiving/warehouse-access.service");
      const warehouse = await createWarehouse({ code: warehouseCode, name: "Audit Test Warehouse" }, f.staffId);
      warehouseId = warehouse.id;
      const location = await createWarehouseLocation(warehouse.id, {
        code: "AUD-STORAGE",
        name: "Audit Storage",
        type: "STORAGE",
      }, f.staffId);
      const assigned = await setWarehouseStaffAssignment(warehouse.id, f.staffId, f.staffId, true);
      expect(assigned.isActive).toBe(true);
      const unassigned = await setWarehouseStaffAssignment(warehouse.id, f.staffId, f.staffId, false);
      expect(unassigned.isActive).toBe(false);

      const audit = await pool.query(
        `SELECT action, entity, "entityId" FROM audit_logs
         WHERE "staffAccountId"=$1 AND (
           ("entity"='Warehouse' AND "entityId"=$2) OR
           ("entity"='WarehouseLocation' AND "entityId"=$3) OR
           ("entity"='WarehouseStaffAssignment' AND "entityId"=$4)
         ) ORDER BY "createdAt"`,
        [f.staffId, warehouse.id, location.id, assigned.id],
      );
      expect(audit.rows.map((row: { action: string }) => row.action)).toEqual(expect.arrayContaining([
        "WAREHOUSE_CREATED",
        "WAREHOUSE_LOCATION_CREATED",
        "WAREHOUSE_STAFF_ASSIGNED",
        "WAREHOUSE_STAFF_UNASSIGNED",
      ]));
    } finally {
      if (warehouseId) {
        await pool.query(`DELETE FROM warehouse_staff_assignments WHERE "warehouseId"=$1`, [warehouseId]);
        await pool.query(`DELETE FROM warehouse_locations WHERE "warehouseId"=$1`, [warehouseId]);
        await pool.query(`DELETE FROM warehouses WHERE id=$1`, [warehouseId]);
      }
      await cleanupFixture(f);
    }
  });

  it("supports partial quarantine release, write-off, and idempotent disposition retries", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const { disposeQuarantine } = await import("../src/modules/warehouse-receiving/receiving.service");
      await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{ purchaseOrderLineId: f.purchaseOrderLineId, deliveredQuantity: 5, acceptedQuantity: 2, damagedQuantity: 3, damageReason: "Damaged packaging" }],
      }), f.staffId);

      const releaseInput = {
        reference: `QREL-${randomUUID()}`,
        idempotencyKey: `qrel-${randomUUID()}`,
        productVariantId: f.variantId,
        warehouseId: f.warehouseId,
        quarantineLocationId: f.quarantineLocationId,
        destinationLocationId: f.storageLocationId,
        type: "RELEASE" as const,
        quantity: 1,
        reason: "Inspection cleared one unit for sale",
      };
      const released = await disposeQuarantine(releaseInput, f.staffId);
      expect(released.replayed).toBe(false);
      const replayedRelease = await disposeQuarantine(releaseInput, f.staffId);
      expect(replayedRelease.replayed).toBe(true);
      expect(replayedRelease.disposition.id).toBe(released.disposition.id);

      let balances = await pool.query(
        `SELECT i.quantity, i."quarantineQuantity",
          (SELECT quantity FROM inventory_location_balances WHERE "locationId"=$2 AND "productVariantId"=$1) AS quarantined,
          (SELECT quantity FROM inventory_location_balances WHERE "locationId"=$3 AND "productVariantId"=$1) AS storage
         FROM inventory i WHERE i."productVariantId"=$1`,
        [f.variantId, f.quarantineLocationId, f.storageLocationId],
      );
      expect(balances.rows[0]).toEqual({ quantity: 1, quarantineQuantity: 2, quarantined: 2, storage: 1 });

      const writeOffInput = {
        reference: `QWO-${randomUUID()}`,
        idempotencyKey: `qwo-${randomUUID()}`,
        productVariantId: f.variantId,
        warehouseId: f.warehouseId,
        quarantineLocationId: f.quarantineLocationId,
        type: "WRITE_OFF" as const,
        quantity: 2,
        reason: "Units failed final quality review",
      };
      const writtenOff = await disposeQuarantine(writeOffInput, f.staffId);
      expect(writtenOff.replayed).toBe(false);
      const replayedWriteOff = await disposeQuarantine(writeOffInput, f.staffId);
      expect(replayedWriteOff.replayed).toBe(true);

      balances = await pool.query(
        `SELECT i.quantity, i."quarantineQuantity",
          (SELECT quantity FROM inventory_location_balances WHERE "locationId"=$2 AND "productVariantId"=$1) AS quarantined
         FROM inventory i WHERE i."productVariantId"=$1`,
        [f.variantId, f.quarantineLocationId],
      );
      expect(balances.rows[0]).toEqual({ quantity: 1, quarantineQuantity: 0, quarantined: 0 });
      const movements = await pool.query(
        `SELECT type, quantity FROM stock_movements WHERE "inventoryId" IN (SELECT id FROM inventory WHERE "productVariantId"=$1) ORDER BY "createdAt"`,
        [f.variantId],
      );
      expect(movements.rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "RECEIVED", quantity: 1 }),
        expect.objectContaining({ type: "LOST", quantity: 2 }),
      ]));
    } finally {
      await cleanupFixture(f);
    }
  });

  it("serializes concurrent quarantine dispositions against the same balance", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const { disposeQuarantine } = await import("../src/modules/warehouse-receiving/receiving.service");
      await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{ purchaseOrderLineId: f.purchaseOrderLineId, deliveredQuantity: 5, acceptedQuantity: 2, damagedQuantity: 3, damageReason: "Quarantine concurrency test" }],
      }), f.staffId);
      const disposition = (suffix: string) => disposeQuarantine({
        reference: `QCON-${suffix}-${randomUUID()}`,
        idempotencyKey: `qcon-${suffix}-${randomUUID()}`,
        productVariantId: f.variantId,
        warehouseId: f.warehouseId,
        quarantineLocationId: f.quarantineLocationId,
        destinationLocationId: f.storageLocationId,
        type: "RELEASE",
        quantity: 2,
        reason: "Concurrent release test",
      }, f.staffId);
      const results = await Promise.allSettled([disposition("A"), disposition("B")]);
      expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
      expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
      const state = await pool.query(
        `SELECT i."quarantineQuantity",
          (SELECT quantity FROM inventory_location_balances WHERE "locationId"=$2 AND "productVariantId"=$1) AS quarantine_balance,
          (SELECT COUNT(*)::int FROM quarantine_dispositions WHERE "productVariantId"=$1) AS dispositions
         FROM inventory i WHERE i."productVariantId"=$1`,
        [f.variantId, f.quarantineLocationId],
      );
      expect(state.rows[0]).toEqual({ quarantineQuantity: 1, quarantine_balance: 1, dispositions: 1 });
    } finally {
      await cleanupFixture(f);
    }
  });

  it("serializes concurrent receipts so cumulative received quantity cannot exceed the PO line", async () => {
    const f = await createFixture({ orderedQuantity: 10 });
    try {
      const first = receiptInput(f, {
        idempotencyKey: `concurrent-a-${randomUUID()}`,
        receiptNumber: `GR-CONCURRENT-A-${randomUUID()}`,
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 7,
          acceptedQuantity: 7,
          damagedQuantity: 0,
        }],
      });
      const second = receiptInput(f, {
        idempotencyKey: `concurrent-b-${randomUUID()}`,
        receiptNumber: `GR-CONCURRENT-B-${randomUUID()}`,
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 7,
          acceptedQuantity: 7,
          damagedQuantity: 0,
        }],
      });

      const results = await Promise.allSettled([
        receiveGoods(f.purchaseOrderId, first, f.staffId),
        receiveGoods(f.purchaseOrderId, second, f.staffId),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);

      const totals = await pool.query(
        `SELECT
          (SELECT COALESCE(SUM("deliveredQuantity"), 0)::int FROM goods_receipt_lines
           WHERE "purchaseOrderLineId" = $1) AS received,
          (SELECT quantity FROM inventory WHERE "productVariantId" = $2) AS quantity,
          (SELECT COUNT(*)::int FROM stock_movements
           WHERE "inventoryId" IN (SELECT id FROM inventory WHERE "productVariantId" = $2)) AS movements`,
        [f.purchaseOrderLineId, f.variantId],
      );
      expect(totals.rows[0]).toEqual({ received: 7, quantity: 0, movements: 1 });
    } finally {
      await cleanupFixture(f);
    }
  });
  it("counts batch-tracked stock by batch and requires an independent stocktake approver", async () => {
    const f = await createFixture({ initialStock: 5 });
    const batchId = randomUUID();
    const approverId = randomUUID();
    let stocktakeId = "";
    try {
      const { createStocktake, getStocktake, recordStocktakeCount, submitStocktake, approveStocktake } =
        await import("../src/modules/inventory/stocktake.service");
      await pool.query('UPDATE categories SET "requiresBatchTracking"=true WHERE id=$1', [f.categoryId]);
      await pool.query(
        `INSERT INTO inventory_batches (id, "productVariantId", "batchNumber", "unitCost", currency, "createdAt", "receivedAt")
         VALUES ($1,$2,$3,425.50,'NGN',NOW(),NOW())`,
        [batchId, f.variantId, `BATCH-${randomUUID()}`],
      );
      await pool.query(
        `INSERT INTO inventory_location_balances (id, "locationId", "productVariantId", quantity, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,5,NOW(),NOW())`,
        [randomUUID(), f.storageLocationId, f.variantId],
      );
      await pool.query(
        `INSERT INTO inventory_batch_location_balances (id, "batchId", "locationId", quantity, "createdAt", "updatedAt")
         VALUES ($1,$2,$3,5,NOW(),NOW())`,
        [randomUUID(), batchId, f.storageLocationId],
      );

      const created = await createStocktake(f.staffId, {
        warehouseId: f.warehouseId,
        reference: `ST-BATCH-${randomUUID()}`,
      });
      stocktakeId = created.id;
      const counting = await getStocktake(f.staffId, stocktakeId);
      expect(counting.lines).toHaveLength(1);
      expect(counting.lines[0].batchId).toBe(batchId);
      expect(counting.lines[0].expectedQuantity).toBeNull();

      await recordStocktakeCount(f.staffId, stocktakeId, counting.lines[0].id, 3);
      await submitStocktake(f.staffId, stocktakeId);
      await expect(approveStocktake(f.staffId, stocktakeId)).rejects.toThrow(/different staff member/i);

      await pool.query(
        `INSERT INTO staff_accounts (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
         VALUES ($1,$2,'Independent','Approver','ACTIVE',NOW(),NOW())`,
        [approverId, `${approverId}@stocktake-approver.test`],
      );
      const approved = await approveStocktake(approverId, stocktakeId);
      expect(approved.status).toBe("COMPLETED");

      const balances = await pool.query(
        `SELECT i.quantity,
          (SELECT quantity FROM inventory_location_balances WHERE "locationId"=$1 AND "productVariantId"=$2) AS location_quantity,
          (SELECT quantity FROM inventory_batch_location_balances WHERE "batchId"=$3 AND "locationId"=$1) AS batch_quantity
         FROM inventory i WHERE i."productVariantId"=$2`,
        [f.storageLocationId, f.variantId, batchId],
      );
      expect(balances.rows[0]).toEqual({ quantity: 3, location_quantity: 3, batch_quantity: 3 });
      const movement = await pool.query(
        `SELECT "movementType", quantity FROM inventory_location_movements
         WHERE "referenceType"='STOCKTAKE' AND "referenceId"=$1`,
        [stocktakeId],
      );
      expect(movement.rows).toEqual([{ movementType: "STOCKTAKE_ADJUSTMENT", quantity: 2 }]);
    } finally {
      if (stocktakeId) await pool.query('DELETE FROM inventory_stocktakes WHERE id=$1', [stocktakeId]);
      await pool.query('DELETE FROM audit_logs WHERE "staffAccountId"=$1', [approverId]);
      await pool.query('DELETE FROM staff_accounts WHERE id=$1', [approverId]);
      await pool.query('DELETE FROM inventory_batch_location_balances WHERE "batchId"=$1', [batchId]);
      await pool.query('DELETE FROM inventory_batches WHERE id=$1', [batchId]);
      await cleanupFixture(f);
    }
  });

  it("tracks serial identities through receiving, putaway and stocktake write-off", async () => {
    const f = await createFixture({ orderedQuantity: 5 });
    const approverId = randomUUID();
    let stocktakeId = "";
    try {
      const { createStocktake, getStocktake, recordStocktakeCount, submitStocktake, approveStocktake } =
        await import("../src/modules/inventory/stocktake.service");
      await pool.query('UPDATE categories SET "requiresSerialTracking"=true WHERE id=$1', [f.categoryId]);
      const receipt = await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 2,
          acceptedQuantity: 2,
          damagedQuantity: 0,
          acceptedSerialNumbers: ["SERIAL-WH-001", "SERIAL-WH-002"],
        }],
      }), f.staffId);
      await inspectGoods(receipt.receipt.id, {
        reference: "SERIAL-INSP-" + randomUUID(),
        idempotencyKey: "serial-inspect-" + randomUUID(),
        lines: [{
          goodsReceiptLineId: receipt.receipt.lines[0].id,
          inspectedQuantity: 2,
          acceptedQuantity: 2,
          rejectedQuantity: 0,
        }],
      }, f.staffId);
      const task = await pool.query(
        'SELECT id FROM putaway_tasks WHERE "goodsReceiptLineId"=$1',
        [receipt.receipt.lines[0].id],
      );
      expect(task.rows).toHaveLength(1);
      await completePutaway(task.rows[0].id, {
        destinationLocationId: f.storageLocationId,
        quantity: 2,
        idempotencyKey: "serial-putaway-" + randomUUID(),
      }, f.staffId);

      const created = await createStocktake(f.staffId, {
        warehouseId: f.warehouseId,
        reference: "ST-SERIAL-" + randomUUID(),
      });
      stocktakeId = created.id;
      const counting = await getStocktake(f.staffId, stocktakeId);
      expect(counting.lines).toHaveLength(1);
      expect(counting.lines[0].batchId).toBeTruthy();
      await recordStocktakeCount(f.staffId, stocktakeId, counting.lines[0].id, 1, undefined, ["SERIAL-WH-001"]);
      await submitStocktake(f.staffId, stocktakeId);

      await pool.query(
        `INSERT INTO staff_accounts (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
         VALUES ($1,$2,'Independent','Serial Approver','ACTIVE',NOW(),NOW())`,
        [approverId, approverId + "@serial-stocktake.test"],
      );
      const approved = await approveStocktake(approverId, stocktakeId);
      expect(approved.status).toBe("COMPLETED");

      const units = await pool.query(
        `SELECT "serialNumber", status, "locationId" FROM inventory_serial_units
         WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual([
        { serialNumber: "SERIAL-WH-001", status: "AVAILABLE", locationId: f.storageLocationId },
        { serialNumber: "SERIAL-WH-002", status: "WRITTEN_OFF", locationId: null },
      ]);
      const batch = await pool.query('SELECT id FROM inventory_batches WHERE "sourceReceiptLineId"=$1', [receipt.receipt.lines[0].id]);
      const balance = await pool.query(
        `SELECT i.quantity,
          (SELECT quantity FROM inventory_batch_location_balances WHERE "batchId"=$1 AND "locationId"=$2) AS batch_quantity
         FROM inventory i WHERE i."productVariantId"=$3`,
        [batch.rows[0].id, f.storageLocationId, f.variantId],
      );
      expect(balance.rows[0]).toEqual({ quantity: 1, batch_quantity: 1 });
    } finally {
      if (stocktakeId) await pool.query('DELETE FROM inventory_stocktakes WHERE id=$1', [stocktakeId]);
      await pool.query('DELETE FROM audit_logs WHERE "staffAccountId"=$1', [approverId]);
      await pool.query('DELETE FROM staff_accounts WHERE id=$1', [approverId]);
      await cleanupFixture(f);
    }
  });

  it("preserves serial identities across warehouse transfer, reservation, picking, and delivery", async () => {
    const f = await createFixture({ orderedQuantity: 2 });
    const destinationWarehouseId = randomUUID();
    const destinationLocationId = randomUUID();
    const orderId = randomUUID();
    const orderItemId = randomUUID();
    let fulfillmentId = "";
    let packageId = "";
    let deliveryId = "";
    let transferId = "";
    const serialNumbers = ["SERIAL-LIFECYCLE-001", "SERIAL-LIFECYCLE-002"];

    try {
      const [
        { createInventoryTransfer, dispatchInventoryTransfer, receiveInventoryTransfer },
        { createInventoryReservation, confirmInventoryReservation },
        { createFulfillment, allocatePackage, updatePackageStatus, pickPackageItem },
        { createDelivery, updateDeliveryStatus },
      ] = await Promise.all([
        import("../src/modules/warehouse-receiving/inventory-transfer.service"),
        import("../src/modules/inventory/inventory-reservation.service"),
        import("../src/modules/fulfillment/fulfillment.service"),
        import("../src/modules/delivery/delivery.service"),
      ]);

      await pool.query('UPDATE categories SET "requiresSerialTracking"=true WHERE id=$1', [f.categoryId]);
      await pool.query(
        `INSERT INTO warehouses (id, code, name, "createdAt", "updatedAt")
         VALUES ($1, $2, 'Serial Lifecycle Destination', NOW(), NOW())`,
        [destinationWarehouseId, `WD-${randomUUID().slice(0, 8).toUpperCase()}`],
      );
      await pool.query(
        `INSERT INTO warehouse_locations (id, "warehouseId", code, name, type, "createdAt", "updatedAt")
         VALUES ($1, $2, 'DEST-STORAGE', 'Destination Storage', 'STORAGE', NOW(), NOW())`,
        [destinationLocationId, destinationWarehouseId],
      );

      const receipt = await receiveGoods(f.purchaseOrderId, receiptInput(f, {
        lines: [{
          purchaseOrderLineId: f.purchaseOrderLineId,
          deliveredQuantity: 2,
          acceptedQuantity: 2,
          damagedQuantity: 0,
          acceptedSerialNumbers: serialNumbers,
        }],
      }), f.staffId);

      await inspectGoods(receipt.receipt.id, {
        reference: `SERIAL-LIFECYCLE-INSP-${randomUUID()}`,
        idempotencyKey: `serial-lifecycle-inspect-${randomUUID()}`,
        lines: [{
          goodsReceiptLineId: receipt.receipt.lines[0].id,
          inspectedQuantity: 2,
          acceptedQuantity: 2,
          rejectedQuantity: 0,
        }],
      }, f.staffId);

      const putaway = await pool.query(
        'SELECT id FROM putaway_tasks WHERE "goodsReceiptLineId"=$1',
        [receipt.receipt.lines[0].id],
      );
      expect(putaway.rows).toHaveLength(1);
      await completePutaway(putaway.rows[0].id, {
        destinationLocationId: f.storageLocationId,
        quantity: 2,
        idempotencyKey: `serial-lifecycle-putaway-${randomUUID()}`,
      }, f.staffId);

      let units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "transferLineId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual(serialNumbers.map((serialNumber) => ({
        serialNumber,
        status: "AVAILABLE",
        locationId: f.storageLocationId,
        transferLineId: null,
      })));

      const transfer = await createInventoryTransfer({
        sourceWarehouseId: f.warehouseId,
        destinationWarehouseId,
        notes: "Serial lifecycle integration test",
        lines: [{
          productVariantId: f.variantId,
          sourceLocationId: f.storageLocationId,
          destinationLocationId,
          quantity: 2,
        }],
      }, f.staffId);
      transferId = transfer.id;

      const dispatched = await dispatchInventoryTransfer(transfer.id, f.staffId);
      expect(dispatched.status).toBe("IN_TRANSIT");
      units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "transferLineId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toHaveLength(2);
      expect(units.rows.every((unit: { status: string; locationId: string | null; transferLineId: string | null }) =>
        unit.status === "IN_TRANSIT" && unit.locationId === null && unit.transferLineId === transfer.lines[0].id,
      )).toBe(true);

      const received = await receiveInventoryTransfer(transfer.id, {
        lines: [{ lineId: transfer.lines[0].id, receivedQuantity: 2 }],
      }, f.staffId);
      expect(received.status).toBe("RECEIVED");
      units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "transferLineId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual(serialNumbers.map((serialNumber) => ({
        serialNumber,
        status: "AVAILABLE",
        locationId: destinationLocationId,
        transferLineId: null,
      })));

      await pool.query(
        `INSERT INTO orders
         (id, "orderNumber", status, subtotal, "totalAmount", "shippingAddress", "createdAt", "updatedAt")
         VALUES ($1, $2, 'PENDING', 2000, 2000, $3, NOW(), NOW())`,
        [orderId, `SERIAL-LIFECYCLE-${orderId}`, JSON.stringify({ fullName: "Serial Lifecycle Customer" })],
      );
      await pool.query(
        `INSERT INTO order_items
         (id, "orderId", "productVariantId", "productName", "variantName", sku, quantity,
          "unitPrice", "totalPrice", "hasWarranty", "warrantyDuration", "createdAt")
         VALUES ($1, $2, $3, 'Serial Lifecycle Product', 'Standard', $4, 2, 1000, 2000, false, NULL, NOW())`,
        [orderItemId, orderId, f.variantId, `SERIAL-${f.variantId}`],
      );

      const inventory = await pool.query(
        'SELECT id FROM inventory WHERE "productVariantId"=$1',
        [f.variantId],
      );
      expect(inventory.rows).toHaveLength(1);
      const reservationResult = await createInventoryReservation({
        orderId,
        inventoryId: inventory.rows[0].id,
        quantity: 2,
      });
      await pool.query(
        `INSERT INTO payments
         (id, "orderId", reference, provider, status, amount, currency, "paidAt", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'PAYSTACK', 'SUCCESS', 2000, 'NGN', NOW(), NOW(), NOW())`,
        [randomUUID(), orderId, `SERIAL-PAY-${randomUUID()}`],
      );
      const confirmed = await confirmInventoryReservation(reservationResult.reservation.id);
      expect(confirmed.reservation?.status).toBe("CONFIRMED");

      units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "reservationId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual(serialNumbers.map((serialNumber) => ({
        serialNumber,
        status: "RESERVED",
        locationId: destinationLocationId,
        reservationId: reservationResult.reservation.id,
      })));

      await pool.query('UPDATE orders SET status = \'CONFIRMED\' WHERE id=$1', [orderId]);
      const fulfillment = await createFulfillment({ orderId });
      fulfillmentId = fulfillment.id;
      const pkg = await allocatePackage(fulfillment.id, {
        items: [{ orderItemId, quantity: 2 }],
      });
      packageId = pkg.id;

      await updatePackageStatus(pkg.id, "PACKING");
      const picked = await pickPackageItem(pkg.items[0].id, {
        locationId: destinationLocationId,
        quantity: 2,
        idempotencyKey: `serial-lifecycle-pick-${randomUUID()}`,
      }, f.staffId);
      expect(picked.replayed).toBe(false);

      units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "reservationId", "packageItemPickId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual(serialNumbers.map((serialNumber) => ({
        serialNumber,
        status: "PICKED",
        locationId: null,
        reservationId: null,
        packageItemPickId: picked.pick.id,
      })));

      await updatePackageStatus(pkg.id, "PACKED");
      await updatePackageStatus(pkg.id, "HANDED_TO_COURIER");
      const delivery = await createDelivery({ packageId: pkg.id });
      deliveryId = delivery.id;
      await updateDeliveryStatus(delivery.id, "ASSIGNED");
      await updateDeliveryStatus(delivery.id, "PICKED_UP");
      await updateDeliveryStatus(delivery.id, "IN_TRANSIT");
      await updateDeliveryStatus(delivery.id, "OUT_FOR_DELIVERY");
      const delivered = await updateDeliveryStatus(delivery.id, "DELIVERED");
      expect(delivered.status).toBe("DELIVERED");

      units = await pool.query(
        `SELECT "serialNumber", status, "locationId", "reservationId", "packageItemPickId"
         FROM inventory_serial_units WHERE "goodsReceiptLineId"=$1 ORDER BY "serialNumber"`,
        [receipt.receipt.lines[0].id],
      );
      expect(units.rows).toEqual(serialNumbers.map((serialNumber) => ({
        serialNumber,
        status: "SOLD",
        locationId: null,
        reservationId: null,
        packageItemPickId: picked.pick.id,
      })));

      const finalState = await pool.query(
        `SELECT t.status AS transfer_status, r.status AS reservation_status,
                p.status AS package_status, d.status AS delivery_status,
                o.status AS order_status, f.status AS fulfillment_status,
                i.quantity AS inventory_quantity, i."reservedQuantity" AS reserved_quantity,
                a.quantity AS allocated_quantity, a."pickedQuantity" AS picked_quantity,
                source.quantity AS source_quantity, destination.quantity AS destination_quantity,
                source_batch.quantity AS source_batch_quantity,
                destination_batch.quantity AS destination_batch_quantity
         FROM inventory_transfers t
         JOIN inventory_reservations r ON r."orderId"=$2
         JOIN inventory i ON i.id=r."inventoryId"
         JOIN inventory_reservation_allocations a ON a."reservationId"=r.id
         JOIN orders o ON o.id=r."orderId"
         JOIN fulfillments f ON f."orderId"=o.id
         JOIN packages p ON p."fulfillmentId"=f.id
         JOIN deliveries d ON d."packageId"=p.id
         LEFT JOIN inventory_location_balances source
           ON source."locationId"=$3 AND source."productVariantId"=i."productVariantId"
         LEFT JOIN inventory_location_balances destination
           ON destination."locationId"=$4 AND destination."productVariantId"=i."productVariantId"
         LEFT JOIN inventory_batch_location_balances source_batch
           ON source_batch."locationId"=$3
          AND source_batch."batchId"=(SELECT id FROM inventory_batches WHERE "sourceReceiptLineId"=$5)
         LEFT JOIN inventory_batch_location_balances destination_batch
           ON destination_batch."locationId"=$4
          AND destination_batch."batchId"=(SELECT id FROM inventory_batches WHERE "sourceReceiptLineId"=$5)
         WHERE t.id=$1`,
        [transfer.id, orderId, f.storageLocationId, destinationLocationId, receipt.receipt.lines[0].id],
      );
      expect(finalState.rows).toHaveLength(1);
      expect(finalState.rows[0]).toMatchObject({
        transfer_status: "RECEIVED",
        reservation_status: "CONFIRMED",
        package_status: "DELIVERED",
        delivery_status: "DELIVERED",
        order_status: "FULFILLED",
        fulfillment_status: "FULFILLED",
        inventory_quantity: 0,
        reserved_quantity: 0,
        allocated_quantity: 2,
        picked_quantity: 2,
      });
      expect(Number(finalState.rows[0].source_quantity ?? 0)).toBe(0);
      expect(Number(finalState.rows[0].destination_quantity ?? 0)).toBe(0);
      expect(Number(finalState.rows[0].source_batch_quantity ?? 0)).toBe(0);
      expect(Number(finalState.rows[0].destination_batch_quantity ?? 0)).toBe(0);
    } finally {
      if (deliveryId) await pool.query('DELETE FROM deliveries WHERE id=$1', [deliveryId]);
      if (packageId) await pool.query('DELETE FROM packages WHERE id=$1', [packageId]);
      if (fulfillmentId) await pool.query('DELETE FROM fulfillments WHERE id=$1', [fulfillmentId]);
      if (orderId) {
        await pool.query('DELETE FROM inventory_reservations WHERE "orderId"=$1', [orderId]);
        await pool.query('DELETE FROM payments WHERE "orderId"=$1', [orderId]);
        await pool.query('DELETE FROM order_items WHERE "orderId"=$1', [orderId]);
        await pool.query('DELETE FROM orders WHERE id=$1', [orderId]);
      }
      if (transferId) await pool.query('DELETE FROM inventory_transfers WHERE id=$1', [transferId]);
      await pool.query('DELETE FROM inventory_location_movements WHERE "productVariantId"=$1', [f.variantId]);
      await pool.query('DELETE FROM inventory_location_balances WHERE "productVariantId"=$1', [f.variantId]);
      await pool.query('DELETE FROM inventory_batch_location_balances WHERE "locationId"=$1', [destinationLocationId]);
      await pool.query('DELETE FROM warehouse_locations WHERE id=$1', [destinationLocationId]);
      await pool.query('DELETE FROM warehouses WHERE id=$1', [destinationWarehouseId]);
      await cleanupFixture(f);
    }
  });

});
