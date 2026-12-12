import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { logger } from "../../config/logger";
import {
  CourierAdapterError,
  getCourierAdapter,
  type CourierAdapter,
  type CourierRecipient,
} from "./courier-adapter";
import { decryptCourierCredentials, type EncryptedCourierCredentialEnvelope } from "./courier-credential-encryption";
import { processCourierWebhook } from "./courier-webhook.service";

const BATCH_SIZE = 10;
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 60 * 60 * 1000;

type ClaimedOperation = { id: string; attemptCount: number; lockedBy: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseRecipient(value: Prisma.JsonValue, email: string | null): CourierRecipient {
  if (!isRecord(value)) throw new CourierAdapterError("Order shipping address is unavailable", { retryable: false });
  for (const field of ["fullName", "phone", "address", "city", "state"] as const) {
    if (typeof value[field] !== "string" || !value[field].trim()) {
      throw new CourierAdapterError("Order shipping address is incomplete", { retryable: false });
    }
  }
  return {
    fullName: value.fullName as string,
    phone: value.phone as string,
    address: value.address as string,
    city: value.city as string,
    state: value.state as string,
    ...(email ? { email } : {}),
    ...(typeof value.postalCode === "string" ? { postalCode: value.postalCode } : {}),
    ...(typeof value.flatSuite === "string" ? { flatSuite: value.flatSuite } : {}),
    ...(typeof value.area === "string" ? { area: value.area } : {}),
    ...(typeof value.nearestLandmark === "string" ? { nearestLandmark: value.nearestLandmark } : {}),
    ...(typeof value.deliveryNote === "string" ? { deliveryNote: value.deliveryNote } : {}),
    ...(value.deliverySpeed === "standard" || value.deliverySpeed === "express"
      ? { deliverySpeed: value.deliverySpeed }
      : {}),
  };
}

function parseDimensions(value: Prisma.JsonValue | null): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter((entry): entry is [string, number] =>
    typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0,
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

async function getAdapterAndCredentials(providerCode: string): Promise<{
  adapter: CourierAdapter;
  credentials: Record<string, string>;
  configuration: Record<string, unknown>;
}> {
  const adapter = getCourierAdapter(providerCode);
  if (!adapter) throw new CourierAdapterError("Courier adapter is not registered for this provider", { retryable: false });
  const provider = await prisma.courierProvider.findUnique({
    where: { code: providerCode },
    select: {
      configuration: true,
      credential: { select: { encryptedCredentials: true } },
    },
  });
  if (!provider) throw new CourierAdapterError("Courier provider configuration was not found", { retryable: false });
  let credentials: Record<string, string> = {};
  if (provider.credential) {
    try {
      credentials = decryptCourierCredentials(
        provider.credential.encryptedCredentials as unknown as EncryptedCourierCredentialEnvelope,
      );
    } catch {
      throw new CourierAdapterError("Courier provider credentials could not be decrypted", { retryable: false });
    }
  }
  return {
    adapter,
    credentials,
    configuration: isRecord(provider.configuration) ? provider.configuration : {},
  };
}

export async function requestCourierShipment(deliveryId: string, idempotencyKey: string) {
  try {
    return await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE`);
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: { package: { include: { fulfillment: { include: { order: true } } } } },
    });
    if (!delivery) throw new AppError("Delivery not found", 404);
    if (delivery.channel !== "EXTERNAL") throw new AppError("Courier shipments can only be created for external deliveries", 409);
    if (!delivery.providerCode) throw new AppError("Select an external courier provider before creating a shipment", 409);
    if (["DELIVERED", "CANCELLED", "RETURNED"].includes(delivery.status)) {
      throw new AppError("A closed delivery cannot be shipped", 409);
    }
    const provider = await tx.courierProvider.findFirst({
      where: { code: delivery.providerCode, isActive: true },
      select: { code: true },
    });
    if (!provider) throw new AppError("Active courier provider not found", 409);
    const adapter = getCourierAdapter(provider.code);
    if (!adapter?.createShipment) throw new AppError("This courier adapter does not support shipment creation", 503);

    const existingByKey = await tx.courierShipment.findUnique({
      where: { idempotencyKey },
      include: { operations: { orderBy: { createdAt: "asc" } } },
    });
    if (existingByKey) {
      if (existingByKey.deliveryId !== deliveryId) throw new AppError("Idempotency key has already been used", 409);
      return { duplicate: true, shipment: existingByKey };
    }
    const activeShipment = await tx.courierShipment.findFirst({
      where: {
        deliveryId,
        status: { in: ["REQUESTED", "CREATING", "CREATED", "CREATION_UNKNOWN", "RECONCILING", "CANCEL_PENDING", "CANCEL_UNKNOWN"] },
      },
    });
    if (activeShipment) throw new AppError("An active courier shipment already exists for this delivery", 409);

    const shipment = await tx.courierShipment.create({
      data: {
        deliveryId,
        providerCode: provider.code,
        idempotencyKey,
        status: "REQUESTED",
        operations: {
          create: {
            operation: "CREATE",
            status: "PENDING",
            requestKey: "CREATE:" + idempotencyKey,
          },
        },
      },
      include: { operations: true },
    });
    return { duplicate: false, shipment };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.courierShipment.findUnique({
        where: { idempotencyKey },
        include: { operations: { orderBy: { createdAt: "asc" } } },
      });
      if (existing) {
        if (existing.deliveryId !== deliveryId) {
          throw new AppError("Idempotency key has already been used", 409);
        }
        return { duplicate: true, shipment: existing };
      }
    }
    throw error;
  }
}

export async function requestCourierTracking(shipmentId: string) {
  return prisma.$transaction(async (tx) => {
    const shipment = await tx.courierShipment.findUnique({ where: { id: shipmentId } });
    if (!shipment) throw new AppError("Courier shipment not found", 404);
    if (!["CREATED", "CANCEL_PENDING", "CANCEL_UNKNOWN"].includes(shipment.status)) {
      throw new AppError("Tracking can only be queried for a created or cancellation-pending shipment", 409);
    }
    const adapter = getCourierAdapter(shipment.providerCode);
    if (!adapter?.getTracking) throw new AppError("This courier adapter does not support tracking queries", 503);
    const operation = await tx.courierShipmentOperation.create({
      data: {
        shipmentId,
        operation: "TRACK",
        status: "PENDING",
        requestKey: "TRACK:" + shipment.id + ":" + randomUUID(),
      },
    });
    return { operation };
  });
}

export async function requestCourierCancellation(shipmentId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM courier_shipments WHERE id = ${shipmentId}::uuid FOR UPDATE`);
    const shipment = await tx.courierShipment.findUnique({
      where: { id: shipmentId },
      include: { delivery: { select: { status: true } } },
    });
    if (!shipment) throw new AppError("Courier shipment not found", 404);
    if (shipment.status === "CANCELLED") throw new AppError("Courier shipment is already cancelled", 409);
    if (["DELIVERED", "CANCELLED", "RETURNED"].includes(shipment.delivery.status)) {
      throw new AppError("A delivered, cancelled, or returned delivery cannot be cancelled with the courier", 409);
    }
    if (shipment.status !== "CREATED") throw new AppError("Only a created courier shipment can be cancelled", 409);
    const adapter = getCourierAdapter(shipment.providerCode);
    if (!adapter?.cancelShipment) throw new AppError("This courier adapter does not support cancellation", 503);
    const operation = await tx.courierShipmentOperation.create({
      data: {
        shipmentId,
        operation: "CANCEL",
        status: "PENDING",
        requestKey: "CANCEL:" + shipment.id + ":" + randomUUID(),
        ...(reason ? { requestPayload: { reason } as Prisma.InputJsonValue } : {}),
      },
    });
    await tx.courierShipment.update({ where: { id: shipment.id }, data: { status: "CANCEL_PENDING" } });
    return { operation };
  });
}


export async function requestCourierReconciliation(shipmentId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM courier_shipments WHERE id = ${shipmentId}::uuid FOR UPDATE`);
    const shipment = await tx.courierShipment.findUnique({ where: { id: shipmentId } });
    if (!shipment) throw new AppError("Courier shipment not found", 404);
    if (shipment.status !== "CREATION_UNKNOWN") {
      throw new AppError("Only a shipment with an unknown creation outcome can be reconciled", 409);
    }
    const adapter = getCourierAdapter(shipment.providerCode);
    if (!adapter?.reconcileShipment) {
      throw new AppError("This courier adapter does not support shipment reconciliation", 503);
    }
    const operation = await tx.courierShipmentOperation.create({
      data: {
        shipmentId,
        operation: "RECONCILE",
        status: "PENDING",
        requestKey: "RECONCILE:" + shipment.id + ":" + randomUUID(),
      },
    });
    await tx.courierShipment.update({ where: { id: shipment.id }, data: { status: "RECONCILING" } });
    return { operation };
  });
}

async function processCreateOperation(operationId: string, lockedBy: string, shipmentId: string): Promise<void> {
  const shipment = await prisma.courierShipment.findUnique({
    where: { id: shipmentId },
    include: {
      delivery: {
        include: {
          package: {
            include: {
              items: { include: { orderItem: true } },
              fulfillment: { include: { order: true } },
            },
          },
        },
      },
    },
  });
  if (!shipment) throw new Error("Courier shipment not found");
  if (["DELIVERED", "CANCELLED", "RETURNED"].includes(shipment.delivery.status)) {
    throw new CourierAdapterError("Delivery is already closed; courier shipment creation was not attempted", {
      retryable: false,
      outcomeUnknown: false,
    });
  }
  const { adapter, credentials, configuration } = await getAdapterAndCredentials(shipment.providerCode);
  if (!adapter.createShipment) throw new CourierAdapterError("Shipment creation is not supported", { retryable: false });
  await prisma.courierShipment.updateMany({
    where: { id: shipment.id, status: { in: ["REQUESTED", "CREATING"] } },
    data: { status: "CREATING" },
  });

  const pkg = shipment.delivery.package;
  const order = pkg.fulfillment.order;
  const dimensions = parseDimensions(pkg.dimensions);
  const result = await adapter.createShipment({
    idempotencyKey: shipment.idempotencyKey,
    deliveryId: shipment.deliveryId,
    packageId: pkg.id,
    orderReference: order.orderNumber,
    recipient: parseRecipient(order.shippingAddress, order.customerEmail),
    parcel: {
      ...(pkg.weight !== null ? { weight: Number(pkg.weight) } : {}),
      ...(dimensions ? { dimensions } : {}),
      description: pkg.items.map(({ orderItem }) =>
        orderItem.variantName ? orderItem.productName + " - " + orderItem.variantName : orderItem.productName,
      ).join(", ").slice(0, 500),
    },
  }, { credentials, configuration });

  if (!result.shipmentReference?.trim()) {
    throw new CourierAdapterError("Courier response did not include a shipment reference", { retryable: false, outcomeUnknown: true });
  }

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM courier_shipments WHERE id = ${shipment.id}::uuid FOR UPDATE`);
    await tx.courierShipment.update({
      where: { id: shipment.id },
      data: {
        status: "CREATED",
        providerShipmentReference: result.shipmentReference,
        ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        ...(result.trackingUrl ? { trackingUrl: result.trackingUrl } : {}),
        ...(result.labelUrl ? { labelUrl: result.labelUrl } : {}),
        ...(result.rawStatus ? { lastKnownRawStatus: result.rawStatus } : {}),
      },
    });
    if (!shipment.delivery.externalReference || shipment.delivery.externalReferenceSource !== "MANUAL") {
      await tx.delivery.update({
        where: { id: shipment.deliveryId },
        data: { externalReference: result.shipmentReference, externalReferenceSource: "COURIER_API" },
      });
    }


    await tx.deliveryTrackingEvent.createMany({
      data: [{
        deliveryId: shipment.deliveryId,
        source: "COURIER_API",
        externalEventId: "shipment-created:" + shipment.id,
        deduplicationKey: "courier-shipment-created:" + shipment.id,
        rawStatus: result.rawStatus ?? "shipment_created",
        occurredAt: new Date(),
        payload: {
          shipmentId: shipment.id,
          providerShipmentReference: result.shipmentReference,
          ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        } as Prisma.InputJsonValue,
      }],
      skipDuplicates: true,
    });
    await tx.courierShipmentOperation.updateMany({
      where: { id: operationId, status: "PROCESSING", lockedBy },
      data: {
        status: "SUCCEEDED",
        completedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        resultPayload: {
          shipmentReference: result.shipmentReference,
          ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        } as Prisma.InputJsonValue,
      },
    });
  });
}

async function processTrackOperation(operationId: string, lockedBy: string, shipmentId: string): Promise<void> {
  const shipment = await prisma.courierShipment.findUnique({
    where: { id: shipmentId },
    include: { delivery: true },
  });
  if (!shipment) throw new Error("Courier shipment not found");
  const { adapter, credentials, configuration } = await getAdapterAndCredentials(shipment.providerCode);
  if (!adapter.getTracking) throw new CourierAdapterError("Tracking queries are not supported", { retryable: false });
  const result = await adapter.getTracking({
    ...(shipment.providerShipmentReference ? { shipmentReference: shipment.providerShipmentReference } : {}),
    ...(shipment.trackingNumber ? { trackingNumber: shipment.trackingNumber } : {}),
  }, { credentials, configuration });
  const trackingNumber = shipment.trackingNumber ?? undefined;
  const shipmentReference = shipment.providerShipmentReference ?? shipment.delivery.externalReference ?? undefined;
  if (!trackingNumber && !shipmentReference && result.events.length) {
    throw new Error("Courier shipment has no reference for event matching");
  }
  for (const event of result.events) {
    if (!trackingNumber && !shipmentReference) break;
    const eventId = event.eventId ?? "poll:" + shipment.id + ":" + event.occurredAt + ":" + event.status;
    await processCourierWebhook(
      shipment.providerCode,
      {
        eventId,
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(shipmentReference ? { shipmentReference } : {}),
        status: event.status,
        occurredAt: event.occurredAt,
        ...(event.location ? { location: event.location } : {}),
        ...(event.metadata ? { metadata: event.metadata } : {}),
      },
      adapter.normalizeStatus(event.status),
      "COURIER_API",
    );
  }
  await prisma.courierShipmentOperation.updateMany({
    where: { id: operationId, status: "PROCESSING", lockedBy },
    data: {
      status: "SUCCEEDED",
      completedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: null,
      resultPayload: { eventCount: result.events.length } as Prisma.InputJsonValue,
    },
  });
}

async function processCancelOperation(
  operationId: string,
  lockedBy: string,
  shipmentId: string,
  requestPayload: Prisma.JsonValue,
): Promise<void> {
  const shipment = await prisma.courierShipment.findUnique({
    where: { id: shipmentId },
    include: { delivery: true },
  });
  if (!shipment) throw new Error("Courier shipment not found");
  if (["DELIVERED", "RETURNED", "CANCELLED"].includes(shipment.delivery.status)) {
    throw new CourierAdapterError("Delivery is already closed; courier cancellation was not attempted", {
      retryable: false,
      outcomeUnknown: false,
    });
  }
  const { adapter, credentials, configuration } = await getAdapterAndCredentials(shipment.providerCode);
  if (!adapter.cancelShipment) throw new CourierAdapterError("Shipment cancellation is not supported", { retryable: false });
  const reason = isRecord(requestPayload) && typeof requestPayload.reason === "string"
    ? requestPayload.reason
    : undefined;
  const result = await adapter.cancelShipment({
    shipmentReference: shipment.providerShipmentReference ?? shipment.delivery.externalReference ?? "",
    ...(shipment.trackingNumber ? { trackingNumber: shipment.trackingNumber } : {}),
    ...(reason ? { reason } : {}),
  }, { credentials, configuration });
  if (!result.cancelled) {
    throw new CourierAdapterError("Courier has not confirmed cancellation", { retryable: false, outcomeUnknown: true });
  }

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM deliveries WHERE id = ${shipment.deliveryId}::uuid FOR UPDATE`);
    const delivery = await tx.delivery.findUnique({ where: { id: shipment.deliveryId } });
    if (!delivery || ["DELIVERED", "RETURNED"].includes(delivery.status)) {
      throw new AppError("A delivered or returned shipment cannot be cancelled", 409);
    }
    await tx.courierShipment.update({ where: { id: shipment.id }, data: { status: "CANCELLED" } });
    await tx.delivery.update({ where: { id: delivery.id }, data: { status: "CANCELLED" } });
    await tx.deliveryTrackingEvent.createMany({
      data: [{
        deliveryId: delivery.id,
        source: "COURIER_API",
        externalEventId: "shipment-cancelled:" + shipment.id,
        deduplicationKey: "courier-shipment-cancelled:" + shipment.id,
        rawStatus: result.rawStatus ?? "cancelled",
        normalizedStatus: "CANCELLED",
        occurredAt: new Date(),
      }],
      skipDuplicates: true,
    });
    await tx.courierShipmentOperation.updateMany({
      where: { id: operationId, status: "PROCESSING", lockedBy },
      data: { status: "SUCCEEDED", completedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null },
    });
  });
}

async function processReconcileOperation(
  operationId: string,
  lockedBy: string,
  shipmentId: string,
): Promise<void> {
  const shipment = await prisma.courierShipment.findUnique({
    where: { id: shipmentId },
    include: {
      delivery: {
        include: {
          package: {
            include: {
              items: { include: { orderItem: true } },
              fulfillment: { include: { order: true } },
            },
          },
        },
      },
    },
  });
  if (!shipment) throw new Error("Courier shipment not found");
  const { adapter, credentials, configuration } = await getAdapterAndCredentials(shipment.providerCode);
  if (!adapter.reconcileShipment) {
    throw new CourierAdapterError("Shipment reconciliation is not supported", { retryable: false });
  }

  const pkg = shipment.delivery.package;
  const order = pkg.fulfillment.order;
  const result = await adapter.reconcileShipment({
    idempotencyKey: shipment.idempotencyKey,
    deliveryId: shipment.deliveryId,
    packageId: pkg.id,
    orderReference: order.orderNumber,
  }, { credentials, configuration });

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM courier_shipments WHERE id = ${shipment.id}::uuid FOR UPDATE`);
    if (!result) {
      await tx.courierShipment.update({
        where: { id: shipment.id },
        data: { status: "FAILED", lastKnownRawStatus: "reconciliation_not_found" },
      });
      await tx.courierShipmentOperation.updateMany({
        where: { id: operationId, status: "PROCESSING", lockedBy },
        data: {
          status: "SUCCEEDED",
          completedAt: new Date(),
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          resultPayload: { found: false } as Prisma.InputJsonValue,
        },
      });
      return;
    }

    if (!result.shipmentReference?.trim()) {
      throw new CourierAdapterError("Reconciliation response did not include a shipment reference", {
        retryable: false,
        outcomeUnknown: true,
      });
    }

    await tx.courierShipment.update({
      where: { id: shipment.id },
      data: {
        status: "CREATED",
        providerShipmentReference: result.shipmentReference,
        ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        ...(result.trackingUrl ? { trackingUrl: result.trackingUrl } : {}),
        ...(result.labelUrl ? { labelUrl: result.labelUrl } : {}),
        ...(result.rawStatus ? { lastKnownRawStatus: result.rawStatus } : {}),
      },
    });
    if (!shipment.delivery.externalReference || shipment.delivery.externalReferenceSource !== "MANUAL") {
      await tx.delivery.update({
        where: { id: shipment.deliveryId },
        data: { externalReference: result.shipmentReference, externalReferenceSource: "COURIER_API" },
      });
    }
    await tx.deliveryTrackingEvent.createMany({
      data: [{
        deliveryId: shipment.deliveryId,
        source: "COURIER_API",
        externalEventId: "shipment-reconciled:" + shipment.id,
        deduplicationKey: "courier-shipment-reconciled:" + shipment.id,
        rawStatus: result.rawStatus ?? "shipment_reconciled",
        occurredAt: new Date(),
        payload: {
          shipmentId: shipment.id,
          providerShipmentReference: result.shipmentReference,
          ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        } as Prisma.InputJsonValue,
      }],
      skipDuplicates: true,
    });
    await tx.courierShipmentOperation.updateMany({
      where: { id: operationId, status: "PROCESSING", lockedBy },
      data: {
        status: "SUCCEEDED",
        completedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        resultPayload: {
          found: true,
          shipmentReference: result.shipmentReference,
          ...(result.trackingNumber ? { trackingNumber: result.trackingNumber, trackingNumberSource: "COURIER_API" } : {}),
        } as Prisma.InputJsonValue,
      },
    });
  });
}

async function recordOperationFailure(
  operation: ClaimedOperation,
  shipmentId: string,
  operationType: "CREATE" | "TRACK" | "CANCEL" | "RECONCILE",
  error: unknown,
): Promise<void> {
  const adapterError = error instanceof CourierAdapterError ? error : undefined;
  const outcomeUnknown = adapterError
    ? adapterError.options.outcomeUnknown === true
    : operationType !== "TRACK";
  const retryable = adapterError ? adapterError.options.retryable : operationType === "TRACK";
  const terminal = !retryable || operation.attemptCount >= MAX_ATTEMPTS;
  const delay = Math.min(15_000 * 2 ** Math.max(0, operation.attemptCount - 1), MAX_BACKOFF_MS);
  const status = outcomeUnknown ? "UNKNOWN" : terminal ? "DEAD" : "RETRY";
  const safeMessage = outcomeUnknown
    ? "Provider outcome is unknown; manual reconciliation is required"
    : adapterError?.options.code
      ? "Courier provider operation failed (" + adapterError.options.code + ")"
      : "Courier provider operation failed";

  await prisma.$transaction(async (tx) => {
    await tx.courierShipmentOperation.updateMany({
      where: { id: operation.id, status: "PROCESSING", lockedBy: operation.lockedBy },
      data: {
        status,
        availableAt: new Date(Date.now() + delay),
        lockedAt: null,
        lockedBy: null,
        lastError: safeMessage,
      },
    });
    if (["CREATE", "RECONCILE"].includes(operationType) && (status === "UNKNOWN" || status === "DEAD")) {
      await tx.courierShipment.update({
        where: { id: shipmentId },
        data: { status: status === "UNKNOWN" || operationType === "RECONCILE" ? "CREATION_UNKNOWN" : "FAILED" },
      });
    } else if (operationType === "CANCEL" && (status === "UNKNOWN" || status === "DEAD")) {
      await tx.courierShipment.update({
        where: { id: shipmentId },
        data: { status: status === "UNKNOWN" ? "CANCEL_UNKNOWN" : "CREATED" },
      });
    }
  });
  logger.warn("Courier shipment operation did not complete", {
    operationId: operation.id,
    operationType,
    outcome: status,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
}

export async function processCourierShipmentOperationsBatch(): Promise<{
  claimed: number;
  succeeded: number;
  failed: number;
}> {
  const workerId = randomUUID();

  // A stale create/cancel request may have reached the courier before the
  // process died. Never replay it automatically: mark it unknown for reconciliation.
  const staleOperations = await prisma.$queryRaw<Array<{ shipmentId: string; operation: "CREATE" | "CANCEL" | "RECONCILE" }>>`
    UPDATE courier_shipment_operations
    SET status = 'UNKNOWN',
        "lockedAt" = NULL,
        "lockedBy" = NULL,
        "lastError" = 'Worker lease expired; provider outcome requires reconciliation',
        "updatedAt" = NOW()
    WHERE status = 'PROCESSING'
      AND operation IN ('CREATE', 'CANCEL', 'RECONCILE')
      AND "lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond')
    RETURNING "shipmentId", operation
  `;
  for (const stale of staleOperations) {
    if (stale.operation === "CREATE" || stale.operation === "RECONCILE" || stale.operation === "CANCEL") {
      await prisma.courierShipment.update({
        where: { id: stale.shipmentId },
        data: { status: stale.operation === "CANCEL" ? "CANCEL_UNKNOWN" : "CREATION_UNKNOWN" },
      });
    }
  }

  const operations = await prisma.$queryRaw<ClaimedOperation[]>`
    WITH candidates AS (
      SELECT id
      FROM courier_shipment_operations
      WHERE (
        (status IN ('PENDING', 'RETRY') AND "availableAt" <= NOW())
        OR (status = 'PROCESSING' AND operation = 'TRACK' AND "lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond'))
      )
      ORDER BY "availableAt" ASC, "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT ${BATCH_SIZE}
    )
    UPDATE courier_shipment_operations AS operation
    SET status = 'PROCESSING',
        "attemptCount" = operation."attemptCount" + 1,
        "lockedAt" = NOW(),
        "lockedBy" = ${workerId},
        "updatedAt" = NOW()
    FROM candidates
    WHERE operation.id = candidates.id
    RETURNING operation.id, operation."attemptCount", operation."lockedBy"
  `;

  let succeeded = 0;
  let failed = 0;
  for (const operation of operations) {
    const record = await prisma.courierShipmentOperation.findUnique({
      where: { id: operation.id },
      select: { shipmentId: true, operation: true, requestPayload: true },
    });
    if (!record) continue;
    try {
      if (record.operation === "CREATE") {
        await processCreateOperation(operation.id, operation.lockedBy, record.shipmentId);
      } else if (record.operation === "TRACK") {
        await processTrackOperation(operation.id, operation.lockedBy, record.shipmentId);
      } else if (record.operation === "CANCEL") {
        await processCancelOperation(operation.id, operation.lockedBy, record.shipmentId, record.requestPayload ?? {});
      } else {
        await processReconcileOperation(operation.id, operation.lockedBy, record.shipmentId);
      }
      succeeded += 1;
    } catch (error) {
      failed += 1;
      await recordOperationFailure(operation, record.shipmentId, record.operation, error);
    }
  }
  return { claimed: operations.length, succeeded, failed };
}


export async function getCourierShipmentOperations(shipmentId: string) {
  const shipment = await prisma.courierShipment.findUnique({
    where: { id: shipmentId },
    select: {
      id: true,
      deliveryId: true,
      providerCode: true,
      providerShipmentReference: true,
      trackingNumber: true,
      trackingNumberSource: true,
      trackingUrl: true,
      status: true,
      lastKnownRawStatus: true,
      createdAt: true,
      updatedAt: true,
      operations: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          operation: true,
          status: true,
          attemptCount: true,
          availableAt: true,
          lastError: true,
          resultPayload: true,
          completedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
  if (!shipment) throw new AppError("Courier shipment not found", 404);
  return shipment;
}
