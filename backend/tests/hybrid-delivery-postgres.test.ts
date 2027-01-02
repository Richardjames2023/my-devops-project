import { randomUUID } from "node:crypto";
import { createDeliveryTrackingSession, revokeDeliveryTrackingSession, revokeAllDeliveryTrackingSessions, authenticateDeliveryTrackingToken } from "../src/modules/delivery-agent-auth/delivery-tracking-session.service";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
const parsedUrl = new URL(databaseUrl);
if (parsedUrl.pathname !== "/shop_db_test") {
  throw new Error("Safety check failed: hybrid delivery tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const { default: prisma, disconnectDatabase } = await import("../src/infrastructure/prisma/client");
const {
  createCourierProvider,
  listCourierProviders,
  updateCourierProvider,
  recordDeliveryTrackingEvent,
  recordAssignedAgentLocation,
  listDeliveryTrackingEvents,
} = await import("../src/modules/delivery/hybrid-delivery.service");
const { processCourierWebhook } = await import("../src/modules/delivery/courier-webhook.service");
const { getGuestOrderDeliveryTracking } = await import("../src/modules/delivery/delivery-tracking.service");
const { hashGuestOrderAccessToken } = await import("../src/modules/orders/guest-order-access");
const { assignDelivery, updateDeliveryStatus, createDeliveryAttempt, listAssignedDeliveries } = await import("../src/modules/delivery/delivery.service");
const { staffRecordTrackingEventSchema, agentLocationUpdateSchema } = await import("../src/modules/delivery/hybrid-delivery.validation");
const {
  requestCourierShipment,
  requestCourierTracking,
  requestCourierCancellation,
  requestCourierReconciliation,
  processCourierShipmentOperationsBatch,
} = await import("../src/modules/delivery/courier-shipment.service");
await import("../src/modules/delivery/sandbox-courier-adapter");

let sandboxProviderCreated = false;

const fixture = {
  categoryId: randomUUID(),
  productId: randomUUID(),
  variantId: randomUUID(),
  orderId: randomUUID(),
  orderItemId: randomUUID(),
  fulfillmentId: randomUUID(),
  packageId: randomUUID(),
  deliveryId: randomUUID(),
  secondPackageId: randomUUID(),
  secondDeliveryId: randomUUID(),
};

const providerCode = `test-courier-${randomUUID().slice(0, 8)}`;

async function createFixture() {
  await pool.query(
    `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, NOW(), NOW())`,
    [fixture.categoryId, "Hybrid Delivery Test", `hybrid-delivery-${fixture.categoryId}`],
  );
  await pool.query(
    `INSERT INTO products (id, "categoryId", name, slug, "basePrice", "createdAt", "updatedAt")
     VALUES ($1, $2, 'Hybrid Test Product', $3, 10000, NOW(), NOW())`,
    [fixture.productId, fixture.categoryId, `hybrid-product-${fixture.productId}`],
  );
  await pool.query(
    `INSERT INTO product_variants (id, "productId", sku, name, price, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, 'Test Variant', 10000, NOW(), NOW())`,
    [fixture.variantId, fixture.productId, `HYBRID-${fixture.variantId}`],
  );
  await pool.query(
    `INSERT INTO orders (id, "orderNumber", status, subtotal, "totalAmount", "shippingAddress", "createdAt", "updatedAt")
     VALUES ($1, $2, 'CONFIRMED', 20000, 20000, $3, NOW(), NOW())`,
    [fixture.orderId, `HYBRID-${fixture.orderId}`, JSON.stringify({
      fullName: "Hybrid Test Customer",
      phone: "+2348000000000",
      address: "1 Test Street",
      city: "Abuja",
      state: "FCT",
      postalCode: "900001",
    })],
  );
  await pool.query(
    `INSERT INTO order_items (id, "orderId", "productVariantId", "productName", "variantName", sku,
       quantity, "unitPrice", "totalPrice", "createdAt")
     VALUES ($1, $2, $3, 'Hybrid Test Product', 'Test Variant', $4, 2, 10000, 20000, NOW())`,
    [fixture.orderItemId, fixture.orderId, fixture.variantId, `HYBRID-${fixture.variantId}`],
  );
  await pool.query(
    `INSERT INTO fulfillments (id, "orderId", status, "createdAt", "updatedAt")
     VALUES ($1, $2, 'PROCESSING', NOW(), NOW())`,
    [fixture.fulfillmentId, fixture.orderId],
  );
  for (const [packageId, deliveryId] of [
    [fixture.packageId, fixture.deliveryId],
    [fixture.secondPackageId, fixture.secondDeliveryId],
  ]) {
    await pool.query(
      `INSERT INTO packages (id, "fulfillmentId", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'IN_TRANSIT', NOW(), NOW())`,
      [packageId, fixture.fulfillmentId],
    );
    await pool.query(
      `INSERT INTO package_items (id, "packageId", "orderItemId", quantity, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 1, NOW(), NOW())`,
      [randomUUID(), packageId, fixture.orderItemId],
    );
    await pool.query(
      `INSERT INTO deliveries (id, "packageId", status, channel)
       VALUES ($1, $2, 'IN_TRANSIT', 'INTERNAL')`,
      [deliveryId, packageId],
    );
  }
}

async function cleanupFixture() {
  await pool.query(`DELETE FROM delivery_tracking_events WHERE "deliveryId" = ANY($1::uuid[])`, [
    [fixture.deliveryId, fixture.secondDeliveryId],
  ]);
  await pool.query(`DELETE FROM deliveries WHERE id = ANY($1::uuid[])`, [
    [fixture.deliveryId, fixture.secondDeliveryId],
  ]);
  await pool.query(`DELETE FROM package_items WHERE "packageId" = ANY($1::uuid[])`, [
    [fixture.packageId, fixture.secondPackageId],
  ]);
  await pool.query(`DELETE FROM packages WHERE id = ANY($1::uuid[])`, [
    [fixture.packageId, fixture.secondPackageId],
  ]);
  await pool.query(`DELETE FROM fulfillments WHERE id = $1`, [fixture.fulfillmentId]);
  await pool.query(`DELETE FROM order_items WHERE id = $1`, [fixture.orderItemId]);
  await pool.query(`DELETE FROM orders WHERE id = $1`, [fixture.orderId]);
  await pool.query(`DELETE FROM product_variants WHERE id = $1`, [fixture.variantId]);
  await pool.query(`DELETE FROM products WHERE id = $1`, [fixture.productId]);
  await pool.query(`DELETE FROM categories WHERE id = $1`, [fixture.categoryId]);
  await pool.query(`DELETE FROM courier_providers WHERE code = $1`, [providerCode]);
  if (sandboxProviderCreated) {
    await pool.query(`DELETE FROM courier_providers WHERE code = 'sandbox'`);
  }
}

describe("PostgreSQL hybrid delivery foundation", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }
    await createFixture();
  });

  afterAll(async () => {
    try {
      await cleanupFixture();
    } finally {
      await disconnectDatabase();
      await pool.end();
    }
  });

  it("creates, lists, and updates courier providers", async () => {
    const created = await createCourierProvider({
      code: providerCode,
      displayName: "Hybrid Test Courier",
      coverageAreas: ["Lagos", "Abuja"],
      supportsWebhooks: true,
      supportsLiveTrack: false,
      configuration: { pickupAddress: { city: "Abuja", state: "FCT" }, serviceLevel: "standard" },
    });
    expect(created.code).toBe(providerCode);
    expect(created.configuration).toMatchObject({ serviceLevel: "standard" });
    expect((await listCourierProviders()).some((provider) => provider.code === providerCode)).toBe(true);

    const updated = await updateCourierProvider(providerCode, {
      isActive: false,
      supportsLiveTrack: true,
      configuration: { pickupAddress: { city: "Lagos", state: "Lagos" } },
    });
    expect(updated.configuration).toMatchObject({ pickupAddress: { city: "Lagos" } });
    expect(updated.isActive).toBe(false);
    expect(updated.supportsLiveTrack).toBe(true);
    expect((await listCourierProviders()).some((provider) => provider.code === providerCode)).toBe(false);
    expect((await listCourierProviders(true)).some((provider) => provider.code === providerCode)).toBe(true);
  });

  it("records courier webhooks and synchronizes external delivery status idempotently", async () => {
    await updateCourierProvider(providerCode, { isActive: true, supportsWebhooks: true });
    await pool.query(
      `UPDATE packages SET "trackingNumber" = $2 WHERE id = $1`,
      [fixture.packageId, `TRACK-${fixture.deliveryId}`],
    );
    await pool.query(
      `UPDATE deliveries SET channel = 'EXTERNAL', "providerCode" = $2 WHERE id = $1`,
      [fixture.deliveryId, providerCode],
    );

    const event = {
      eventId: `courier-event-${randomUUID()}`,
      trackingNumber: `TRACK-${fixture.deliveryId}`,
      status: "out for delivery",
      occurredAt: new Date().toISOString(),
    };
    const first = await processCourierWebhook(providerCode, event, "OUT_FOR_DELIVERY");
    expect(first).toMatchObject({ duplicate: false, deliveryStatus: "OUT_FOR_DELIVERY", statusApplied: true });

    const progressEvent = await prisma.notificationOutbox.findFirst({
      where: { eventType: "delivery.progress", aggregateId: fixture.deliveryId },
    });
    expect(progressEvent?.payload).toMatchObject({
      deliveryId: fixture.deliveryId,
      previousStatus: "IN_TRANSIT",
      status: "OUT_FOR_DELIVERY",
    });

    const duplicate = await processCourierWebhook(providerCode, event, "OUT_FOR_DELIVERY");
    expect(duplicate.duplicate).toBe(true);
    const delivery = await prisma.delivery.findUnique({ where: { id: fixture.deliveryId } });
    expect(delivery?.status).toBe("OUT_FOR_DELIVERY");

    await pool.query(
      `UPDATE deliveries SET channel = 'INTERNAL', "providerCode" = NULL WHERE id = $1`,
      [fixture.deliveryId],
    );
    await pool.query(`UPDATE packages SET "trackingNumber" = NULL WHERE id = $1`, [fixture.packageId]);
    await pool.query(`UPDATE deliveries SET status = 'IN_TRANSIT' WHERE id = $1`, [fixture.deliveryId]);
  });

  it("queues, creates, tracks, and cancels a sandbox courier shipment", async () => {
    const existingSandbox = await prisma.courierProvider.findUnique({ where: { code: "sandbox" } });
    if (!existingSandbox) {
      await createCourierProvider({
        code: "sandbox",
        displayName: "Sandbox Courier",
        coverageAreas: ["Abuja"],
        supportsWebhooks: true,
        supportsLiveTrack: true,
      });
      sandboxProviderCreated = true;
    } else {
      await updateCourierProvider("sandbox", { isActive: true, supportsWebhooks: true, supportsLiveTrack: true });
    }

    await pool.query(
      `UPDATE deliveries SET channel = 'EXTERNAL', "providerCode" = 'sandbox',
        "externalReference" = 'MANUAL-REFERENCE', "externalReferenceSource" = 'MANUAL'
       WHERE id = $1`,
      [fixture.deliveryId],
    );
    const idempotencyKey = "sandbox-create-" + randomUUID();
    const [queued, duplicateRequest] = await Promise.all([
      requestCourierShipment(fixture.deliveryId, idempotencyKey),
      requestCourierShipment(fixture.deliveryId, idempotencyKey),
    ]);
    expect([queued.duplicate, duplicateRequest.duplicate].sort()).toEqual([false, true]);
    expect(queued.shipment.id).toBe(duplicateRequest.shipment.id);
    expect(queued.shipment.status).toBe("REQUESTED");

    const createdBatch = await processCourierShipmentOperationsBatch();
    expect(createdBatch).toMatchObject({ claimed: 1, succeeded: 1, failed: 0 });
    const created = await prisma.courierShipment.findUnique({
      where: { id: queued.shipment.id },
      include: { operations: true },
    });
    expect(created).toMatchObject({
      status: "CREATED",
      providerCode: "sandbox",
    });
    expect(created?.providerShipmentReference).toMatch(/^SBX-SHIP-/);
    expect(created?.trackingNumber).toMatch(/^SBX-TRACK-/);
    expect(created?.trackingNumberSource).toBe("COURIER_API");
    expect(created?.operations[0]?.status).toBe("SUCCEEDED");

    await prisma.courierShipment.update({
      where: { id: queued.shipment.id },
      data: { status: "CREATION_UNKNOWN" },
    });
    const reconciliation = await requestCourierReconciliation(queued.shipment.id);
    expect(reconciliation.operation.operation).toBe("RECONCILE");
    const reconciliationBatch = await processCourierShipmentOperationsBatch();
    expect(reconciliationBatch).toMatchObject({ claimed: 1, succeeded: 1, failed: 0 });
    expect((await prisma.courierShipment.findUnique({ where: { id: queued.shipment.id } }))?.status)
      .toBe("CREATED");

    await prisma.courierShipment.update({
      where: { id: queued.shipment.id },
      data: { status: "CANCEL_UNKNOWN" },
    });
    const trackingQuery = await requestCourierTracking(queued.shipment.id);
    expect(trackingQuery.operation.status).toBe("PENDING");
    const trackingBatch = await processCourierShipmentOperationsBatch();
    expect(trackingBatch).toMatchObject({ claimed: 1, succeeded: 1, failed: 0 });
    expect(await prisma.deliveryTrackingEvent.findFirst({
      where: { deliveryId: fixture.deliveryId, source: "COURIER_API", rawStatus: "in_transit" },
    })).not.toBeNull();
    expect((await prisma.courierShipment.findUnique({ where: { id: queued.shipment.id } }))?.status)
      .toBe("CREATED");
    const packageAfterTracking = await prisma.package.findUnique({ where: { id: fixture.packageId } });
    expect(packageAfterTracking?.trackingNumberSource).toBe("COURIER_API");

    const cancellation = await requestCourierCancellation(queued.shipment.id, "Integration test");
    expect(cancellation.operation.status).toBe("PENDING");
    const cancellationBatch = await processCourierShipmentOperationsBatch();
    expect(cancellationBatch).toMatchObject({ claimed: 1, succeeded: 1, failed: 0 });
    const cancelled = await prisma.courierShipment.findUnique({ where: { id: queued.shipment.id } });
    expect(cancelled?.status).toBe("CANCELLED");
    const delivery = await prisma.delivery.findUnique({ where: { id: fixture.deliveryId } });
    expect(delivery?.status).toBe("CANCELLED");

    await pool.query(
      `UPDATE deliveries SET channel = 'INTERNAL', "providerCode" = NULL, status = 'IN_TRANSIT' WHERE id = $1`,
      [fixture.deliveryId],
    );
  });


  it("assigns internal deliveries to a separate delivery partner identity and enforces ownership", async () => {
    const account = await prisma.deliveryAgentAccount.create({
      data: {
        email: `assignment-agent-${randomUUID()}@example.test`,
        firstName: "Assigned",
        lastName: "Partner",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        profile: { create: { agentCode: `ASG-${randomUUID().slice(0, 12)}` } },
      },
    });
    try {
      await pool.query(
        `UPDATE deliveries SET channel = 'INTERNAL', status = 'PENDING',
          "assignedStaffAccountId" = NULL, "assignedDeliveryAgentAccountId" = NULL WHERE id = $1`,
        [fixture.deliveryId],
      );
      const assigned = await assignDelivery(fixture.deliveryId, account.id);
      expect(assigned.assignedDeliveryAgentAccountId).toBe(account.id);
      expect(assigned.assignedStaffAccountId).toBeNull();
      expect((await listAssignedDeliveries(account.id)).map((item) => item.id)).toContain(fixture.deliveryId);
      await expect(updateDeliveryStatus(fixture.deliveryId, "PICKED_UP", {
        deliveryAgentAccountId: randomUUID(), canManageAllDeliveries: false,
      })).rejects.toMatchObject({ statusCode: 404 });
      const progressed = await updateDeliveryStatus(fixture.deliveryId, "PICKED_UP", {
        deliveryAgentAccountId: account.id, canManageAllDeliveries: false,
      });
      expect(progressed.status).toBe("PICKED_UP");
      const attempt = await createDeliveryAttempt(fixture.deliveryId, { status: "CUSTOMER_UNAVAILABLE" }, {
        deliveryAgentAccountId: account.id, canManageAllDeliveries: false,
      });
      expect(attempt.attempt.status).toBe("CUSTOMER_UNAVAILABLE");
    } finally {
      await prisma.notificationOutbox.deleteMany({
        where: { aggregateId: fixture.deliveryId, eventType: { in: ["delivery.assigned", "delivery.progress"] } },
      });
      await pool.query(
        `UPDATE deliveries SET status = 'IN_TRANSIT', "assignedStaffAccountId" = NULL,
          "assignedDeliveryAgentAccountId" = NULL WHERE id = $1`,
        [fixture.deliveryId],
      );
      await prisma.deliveryAgentAccount.delete({ where: { id: account.id } });
    }
  });

  it("prevents delivery partner assignment to an external delivery", async () => {
    await pool.query(`UPDATE deliveries SET channel = 'EXTERNAL' WHERE id = $1`, [fixture.deliveryId]);
    await expect(assignDelivery(fixture.deliveryId, randomUUID())).rejects.toMatchObject({
      statusCode: 409,
      message: "Delivery partners can only be assigned to internal deliveries",
    });
    await pool.query(`UPDATE deliveries SET channel = 'INTERNAL' WHERE id = $1`, [fixture.deliveryId]);
  });

  it("does not allow staff requests to impersonate courier or system events", () => {
    const base = { rawStatus: "picked_up", occurredAt: new Date().toISOString() };
    expect(staffRecordTrackingEventSchema.safeParse({ ...base, source: "INTERNAL_AGENT" }).success).toBe(true);
    expect(staffRecordTrackingEventSchema.safeParse({ ...base, source: "STAFF" }).success).toBe(true);
    expect(staffRecordTrackingEventSchema.safeParse({ ...base, source: "COURIER_WEBHOOK" }).success).toBe(false);
    expect(staffRecordTrackingEventSchema.safeParse({ ...base, source: "SYSTEM" }).success).toBe(false);
  });

  it("prevents internal status updates and attempts on external deliveries", async () => {
    await pool.query("UPDATE deliveries SET channel = 'EXTERNAL' WHERE id = $1", [fixture.deliveryId]);
    await expect(updateDeliveryStatus(fixture.deliveryId, "OUT_FOR_DELIVERY")).rejects.toMatchObject({ statusCode: 409 });
    await expect(createDeliveryAttempt(fixture.deliveryId, { status: "CUSTOMER_UNAVAILABLE" })).rejects.toMatchObject({ statusCode: 409 });
    await pool.query("UPDATE deliveries SET channel = 'INTERNAL' WHERE id = $1", [fixture.deliveryId]);
  });

  it("validates GPS fixes and rejects location updates from unassigned staff", async () => {
    const location = {
      deduplicationKey: `agent-gps-${randomUUID()}`,
      occurredAt: new Date().toISOString(),
      latitude: 9.0765,
      longitude: 7.3986,
      accuracyMeters: 12,
    };
    expect(agentLocationUpdateSchema.safeParse(location).success).toBe(true);
    expect(agentLocationUpdateSchema.safeParse({ ...location, latitude: 91 }).success).toBe(false);
    expect(agentLocationUpdateSchema.safeParse({ ...location, longitude: 181 }).success).toBe(false);
    expect(agentLocationUpdateSchema.safeParse({ ...location, accuracyMeters: -1 }).success).toBe(false);

    await pool.query(
      `UPDATE deliveries SET channel = 'INTERNAL', status = 'IN_TRANSIT', "assignedStaffAccountId" = NULL, "assignedDeliveryAgentAccountId" = NULL WHERE id = $1`,
      [fixture.deliveryId],
    );
    await expect(
      recordAssignedAgentLocation(fixture.deliveryId, randomUUID(), location),
    ).rejects.toMatchObject({ statusCode: 404, message: "Delivery not found" });
  });


  it("records GPS fixes only for the assigned external delivery partner identity", async () => {
    const account = await prisma.deliveryAgentAccount.create({
      data: {
        email: `gps-agent-${randomUUID()}@example.test`,
        firstName: "GPS",
        lastName: "Agent",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        profile: { create: { agentCode: `GPS-${randomUUID().slice(0, 12)}` } },
      },
    });
    const location = {
      deduplicationKey: `assigned-agent-gps-${randomUUID()}`,
      occurredAt: new Date().toISOString(),
      latitude: 9.0765,
      longitude: 7.3986,
      accuracyMeters: 10,
    };
    try {
      await pool.query(
        `UPDATE deliveries SET channel = 'INTERNAL', status = 'IN_TRANSIT',
          "assignedStaffAccountId" = NULL, "assignedDeliveryAgentAccountId" = $2 WHERE id = $1`,
        [fixture.deliveryId, account.id],
      );
      const result = await recordAssignedAgentLocation(fixture.deliveryId, account.id, location);
      expect(result.duplicate).toBe(false);
      expect(result.event.source).toBe("INTERNAL_AGENT");
      await expect(recordAssignedAgentLocation(fixture.deliveryId, randomUUID(), {
        ...location, deduplicationKey: `unassigned-${randomUUID()}`,
      })).rejects.toMatchObject({ statusCode: 404 });
    } finally {
      await prisma.deliveryTrackingEvent.deleteMany({ where: { deliveryId: fixture.deliveryId, deduplicationKey: location.deduplicationKey } });
      await pool.query(`UPDATE deliveries SET "assignedDeliveryAgentAccountId" = NULL WHERE id = $1`, [fixture.deliveryId]);
      await prisma.deliveryAgentAccount.delete({ where: { id: account.id } });
    }
  });

  it("rejects tracking event sources that do not match the delivery channel", async () => {
    await expect(recordDeliveryTrackingEvent(fixture.deliveryId, {
      source: "COURIER_WEBHOOK",
      rawStatus: "picked_up",
      occurredAt: new Date().toISOString(),
    })).rejects.toMatchObject({ statusCode: 409 });

    await pool.query(`UPDATE deliveries SET channel = 'EXTERNAL' WHERE id = $1`, [fixture.deliveryId]);
    await expect(recordDeliveryTrackingEvent(fixture.deliveryId, {
      source: "INTERNAL_AGENT",
      rawStatus: "picked_up",
      occurredAt: new Date().toISOString(),
    })).rejects.toMatchObject({ statusCode: 409 });
    await pool.query(`UPDATE deliveries SET channel = 'INTERNAL' WHERE id = $1`, [fixture.deliveryId]);
  });

  it("deduplicates tracking events by external event ID and deduplication key", async () => {
    await pool.query(`UPDATE deliveries SET channel = 'EXTERNAL' WHERE id = $1`, [fixture.deliveryId]);
    const input = {
      source: "COURIER_WEBHOOK" as const,
      externalEventId: "provider-event-001",
      deduplicationKey: `hybrid-event-${randomUUID()}`,
      rawStatus: "in_transit",
      normalizedStatus: "IN_TRANSIT" as const,
      occurredAt: new Date().toISOString(),
      payload: { source: "integration-test" },
    };
    const first = await recordDeliveryTrackingEvent(fixture.deliveryId, input);
    const duplicate = await recordDeliveryTrackingEvent(fixture.deliveryId, input);
    expect(first.duplicate).toBe(false);
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.event.id).toBe(first.event.id);

    const externalIdOnly = {
      ...input,
      externalEventId: "provider-event-002",
      deduplicationKey: `hybrid-event-${randomUUID()}`,
    };
    const externalIdFirst = await recordDeliveryTrackingEvent(fixture.deliveryId, externalIdOnly);
    const externalIdDuplicate = await recordDeliveryTrackingEvent(fixture.deliveryId, {
      ...externalIdOnly,
      deduplicationKey: `hybrid-event-${randomUUID()}`,
    });
    expect(externalIdFirst.duplicate).toBe(false);
    expect(externalIdDuplicate.duplicate).toBe(true);
    expect(externalIdDuplicate.event.id).toBe(externalIdFirst.event.id);

    const events = await listDeliveryTrackingEvents(fixture.deliveryId);
    expect(events.filter((event) => event.externalEventId === input.externalEventId)).toHaveLength(1);
    expect(events.filter((event) => event.externalEventId === "provider-event-002")).toHaveLength(1);
    await pool.query(`UPDATE deliveries SET channel = 'INTERNAL' WHERE id = $1`, [fixture.deliveryId]);
  });

  it("returns duplicate results when concurrent requests race on event uniqueness", async () => {
    await pool.query("UPDATE deliveries SET channel = 'EXTERNAL' WHERE id = $1", [fixture.deliveryId]);
    const input = {
      source: "COURIER_WEBHOOK" as const,
      externalEventId: `concurrent-${randomUUID()}`,
      deduplicationKey: `concurrent-key-${randomUUID()}`,
      rawStatus: "in_transit",
      occurredAt: new Date().toISOString(),
    };
    const results = await Promise.all([
      recordDeliveryTrackingEvent(fixture.deliveryId, input),
      recordDeliveryTrackingEvent(fixture.deliveryId, input),
    ]);
    expect(results.filter((result) => !result.duplicate)).toHaveLength(1);
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
    expect(results[0].event.id).toBe(results[1].event.id);
    await pool.query("UPDATE deliveries SET channel = 'INTERNAL' WHERE id = $1", [fixture.deliveryId]);
  });

  it("rejects reuse of a deduplication key across different deliveries", async () => {
    const key = `cross-delivery-${randomUUID()}`;
    await recordDeliveryTrackingEvent(fixture.deliveryId, {
      source: "INTERNAL_AGENT",
      deduplicationKey: key,
      rawStatus: "driver_assigned",
      occurredAt: new Date().toISOString(),
    });
    await expect(recordDeliveryTrackingEvent(fixture.secondDeliveryId, {
      source: "INTERNAL_AGENT",
      deduplicationKey: key,
      rawStatus: "driver_assigned",
      occurredAt: new Date().toISOString(),
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates, validates, expires, and revokes scoped GPS tracking sessions", async () => {
    const account = await prisma.deliveryAgentAccount.create({
      data: {
        email: `tracking-session-${randomUUID()}@example.test`,
        firstName: "Tracking",
        lastName: "Agent",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        profile: { create: { agentCode: `TRK-${randomUUID().slice(0, 12)}` } },
      },
    });
    const otherAccount = await prisma.deliveryAgentAccount.create({
      data: {
        email: `other-tracking-session-${randomUUID()}@example.test`,
        firstName: "Other",
        lastName: "Agent",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        profile: { create: { agentCode: `OTR-${randomUUID().slice(0, 12)}` } },
      },
    });

    try {
      await pool.query(
        `UPDATE deliveries SET channel = 'INTERNAL', status = 'IN_TRANSIT',
          "assignedStaffAccountId" = NULL, "assignedDeliveryAgentAccountId" = $2 WHERE id = $1`,
        [fixture.deliveryId, account.id],
      );

      const issued = await createDeliveryTrackingSession(account.id, fixture.deliveryId);
      expect(issued.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
      expect(issued.deliveryId).toBe(fixture.deliveryId);
      expect(issued.expiresAt.getTime()).toBeGreaterThan(Date.now());
      const persisted = await prisma.deliveryAgentTrackingSession.findUniqueOrThrow({
        where: { id: issued.id },
      });
      expect(persisted.tokenHash).not.toBe(issued.token);
      expect(persisted.tokenHash).toMatch(/^[a-f0-9]{64}$/);

      await expect(authenticateDeliveryTrackingToken(issued.token, fixture.deliveryId))
        .resolves.toMatchObject({ id: issued.id, accountId: account.id });
      await expect(authenticateDeliveryTrackingToken(issued.token, fixture.secondDeliveryId))
        .rejects.toMatchObject({ statusCode: 401 });
      await expect(createDeliveryTrackingSession(otherAccount.id, fixture.deliveryId))
        .rejects.toMatchObject({ statusCode: 404 });

      await revokeDeliveryTrackingSession(account.id, issued.id);
      await expect(authenticateDeliveryTrackingToken(issued.token, fixture.deliveryId))
        .rejects.toMatchObject({ statusCode: 401 });
      // Revoking the same owned session is intentionally idempotent.
      await expect(revokeDeliveryTrackingSession(account.id, issued.id)).resolves.toBeUndefined();
      await expect(revokeDeliveryTrackingSession(otherAccount.id, issued.id))
        .rejects.toMatchObject({ statusCode: 404 });

      const expired = await createDeliveryTrackingSession(account.id, fixture.deliveryId);
      await prisma.deliveryAgentTrackingSession.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      await expect(authenticateDeliveryTrackingToken(expired.token, fixture.deliveryId))
        .rejects.toMatchObject({ statusCode: 401 });

      const revokedByAccount = await createDeliveryTrackingSession(account.id, fixture.deliveryId);
      await revokeAllDeliveryTrackingSessions(account.id);
      await expect(authenticateDeliveryTrackingToken(revokedByAccount.token, fixture.deliveryId))
        .rejects.toMatchObject({ statusCode: 401 });

      const reassigned = await createDeliveryTrackingSession(account.id, fixture.deliveryId);
      await pool.query(
        `UPDATE deliveries SET "assignedDeliveryAgentAccountId" = $2 WHERE id = $1`,
        [fixture.deliveryId, otherAccount.id],
      );
      await expect(authenticateDeliveryTrackingToken(reassigned.token, fixture.deliveryId))
        .rejects.toMatchObject({ statusCode: 401 });
    } finally {
      await pool.query(
        `UPDATE deliveries SET "assignedDeliveryAgentAccountId" = NULL WHERE id = $1`,
        [fixture.deliveryId],
      );
      await prisma.deliveryAgentAccount.deleteMany({
        where: { id: { in: [account.id, otherAccount.id] } },
      });
    }
  });

  it("includes tracking event history in guest order tracking only with valid guest access", async () => {
    // Earlier tests deliberately create tracking events for this shared fixture.
    // Isolate this assertion to the event created below.
    await pool.query(`DELETE FROM delivery_tracking_events WHERE "deliveryId" = $1`, [fixture.deliveryId]);
    const token = randomUUID().replace(/-/g, "").repeat(2);
    await pool.query(
      `UPDATE orders SET "guestAccessTokenHash" = $2,
        "guestAccessTokenExpiresAt" = NOW() + INTERVAL '1 day'
       WHERE id = $1`,
      [fixture.orderId, hashGuestOrderAccessToken(token)],
    );
    await recordDeliveryTrackingEvent(fixture.deliveryId, {
      source: "INTERNAL_AGENT",
      rawStatus: "package_received",
      normalizedStatus: "IN_TRANSIT",
      occurredAt: new Date().toISOString(),
    });

    const tracking = await getGuestOrderDeliveryTracking(fixture.orderId, token);
    expect(tracking.id).toBe(fixture.orderId);
    expect(tracking.createdAt).toBeInstanceOf(Date);
    expect(tracking.payments).toEqual([]);
    expect(tracking.returnRequests).toEqual([]);
    expect(tracking.refunds).toEqual([]);
    expect(tracking.fulfillment?.packages).toHaveLength(2);
    const delivery = tracking.fulfillment?.packages.find((pkg) => pkg.id === fixture.packageId)?.delivery;
    expect(delivery?.trackingEvents).toHaveLength(1);
    expect(delivery?.trackingEvents[0]).toMatchObject({
      source: "INTERNAL_AGENT",
      rawStatus: "package_received",
      normalizedStatus: "IN_TRANSIT",
    });

    await expect(getGuestOrderDeliveryTracking(fixture.orderId, "0".repeat(64))).rejects.toThrow("Order not found");
  });
});
