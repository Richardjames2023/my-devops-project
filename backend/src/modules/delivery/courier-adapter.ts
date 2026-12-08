import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const courierWebhookEnvelopeSchema = z.object({
  eventId: z.string().trim().min(1).max(191),
  trackingNumber: z.string().trim().min(1).max(191).optional(),
  shipmentReference: z.string().trim().min(1).max(191).optional(),
  status: z.string().trim().min(1).max(100),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().nonnegative().optional(),
  }).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).refine((event) => Boolean(event.trackingNumber || event.shipmentReference), {
  message: "A tracking number or courier shipment reference is required",
});

export type CourierWebhookEvent = z.infer<typeof courierWebhookEnvelopeSchema>;
export type NormalizedCourierStatus =
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "FAILED"
  | "CANCELLED"
  | "RETURNED";

export interface CourierRecipient {
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
  state: string;
  postalCode?: string;
  country?: string;
  flatSuite?: string;
  area?: string;
  nearestLandmark?: string;
  deliveryNote?: string;
  deliverySpeed?: "standard" | "express";
}

export interface CourierParcel {
  weight?: number;
  dimensions?: Record<string, number>;
  description?: string;
}

export interface CreateCourierShipmentInput {
  /** Stable key reused for every retry of the same logical shipment request. */
  idempotencyKey: string;
  /** Internal references are useful for provider-side reconciliation. */
  deliveryId: string;
  packageId: string;
  orderReference: string;
  recipient: CourierRecipient;
  parcel: CourierParcel;
}

export interface CreateCourierShipmentResult {
  shipmentReference: string;
  trackingNumber?: string;
  trackingUrl?: string;
  labelUrl?: string;
  rawStatus?: string;
}

export interface ReconcileCourierShipmentInput {
  idempotencyKey: string;
  deliveryId: string;
  packageId: string;
  orderReference: string;
}

export interface GetCourierTrackingInput {
  shipmentReference?: string;
  trackingNumber?: string;
}

export interface CourierTrackingSnapshotEvent {
  eventId?: string;
  status: string;
  occurredAt: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  };
  metadata?: Record<string, unknown>;
}

export interface GetCourierTrackingResult {
  events: CourierTrackingSnapshotEvent[];
}

export interface CancelCourierShipmentInput {
  shipmentReference: string;
  trackingNumber?: string;
  reason?: string;
}

export interface CancelCourierShipmentResult {
  cancelled: boolean;
  rawStatus?: string;
}

export interface CourierAdapterContext {
  /** Decrypted only in memory immediately before an outbound provider request. */
  credentials: Record<string, string>;
  /** Non-secret provider settings such as pickup location and service options. */
  configuration: Record<string, unknown>;
}

export class CourierAdapterError extends Error {
  constructor(
    message: string,
    readonly options: { retryable: boolean; outcomeUnknown?: boolean; code?: string },
  ) {
    super(message);
    this.name = "CourierAdapterError";
  }
}

export interface CourierAdapter {
  readonly code: string;
  verifyWebhook(rawBody: Buffer, signature: string | undefined, secret: string): boolean;
  parseWebhook(rawBody: Buffer): CourierWebhookEvent;
  normalizeStatus(rawStatus: string): NormalizedCourierStatus | undefined;

  /**
   * Outbound capabilities are optional because some providers only support
   * webhooks or tracking. Callers must check for the capability explicitly;
   * they must never silently substitute another provider's adapter.
   */
  createShipment?(input: CreateCourierShipmentInput, context: CourierAdapterContext): Promise<CreateCourierShipmentResult>;
  getTracking?(input: GetCourierTrackingInput, context: CourierAdapterContext): Promise<GetCourierTrackingResult>;
  /** Look up a possibly-created shipment by the original client idempotency key. */
  reconcileShipment?(input: ReconcileCourierShipmentInput, context: CourierAdapterContext): Promise<CreateCourierShipmentResult | null>;
  cancelShipment?(input: CancelCourierShipmentInput, context: CourierAdapterContext): Promise<CancelCourierShipmentResult>;
}

const statusAliases: Record<string, NormalizedCourierStatus> = {
  PICKED_UP: "PICKED_UP",
  COLLECTED: "PICKED_UP",
  IN_TRANSIT: "IN_TRANSIT",
  INTRANSIT: "IN_TRANSIT",
  SHIPPED: "IN_TRANSIT",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  OUTFORDELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  SUCCESSFUL: "DELIVERED",
  FAILED: "FAILED",
  DELIVERY_FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  CANCELED: "CANCELLED",
  RETURNED: "RETURNED",
};

export class GenericHmacCourierAdapter implements CourierAdapter {
  constructor(readonly code: string) {}

  verifyWebhook(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
    if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
    const supplied = Buffer.from(signature.slice(7), "hex");
    const expected = createHmac("sha256", secret).update(rawBody).digest();
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }

  parseWebhook(rawBody: Buffer): CourierWebhookEvent {
    let value: unknown;
    try {
      value = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new Error("Invalid courier webhook JSON");
    }
    return courierWebhookEnvelopeSchema.parse(value);
  }

  normalizeStatus(rawStatus: string): NormalizedCourierStatus | undefined {
    const key = rawStatus.trim().toUpperCase().replace(/[\s-]+/g, "_");
    return statusAliases[key] ?? statusAliases[key.replace(/_/g, "")];
  }
}

const adapters = new Map<string, CourierAdapter>();

export function registerCourierAdapter(adapter: CourierAdapter): void {
  const code = adapter.code.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(code)) {
    throw new Error("Invalid courier adapter code");
  }
  if (adapters.has(code)) throw new Error(`Courier adapter already registered: ${code}`);
  adapters.set(code, adapter);
}

export function getCourierAdapter(code: string): CourierAdapter | undefined {
  return adapters.get(code.toLowerCase());
}

// This generic adapter is a transport contract for sandbox/mock providers.
// Real courier adapters must be registered with their own signature and payload rules.
registerCourierAdapter(new GenericHmacCourierAdapter("generic"));
