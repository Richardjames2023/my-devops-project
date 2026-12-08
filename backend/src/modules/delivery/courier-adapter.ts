import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const courierWebhookEnvelopeSchema = z.object({
  eventId: z.string().trim().min(1).max(191),
  trackingNumber: z.string().trim().min(1).max(191),
  status: z.string().trim().min(1).max(100),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().nonnegative().optional(),
  }).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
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

export interface CourierAdapter {
  readonly code: string;
  verifyWebhook(rawBody: Buffer, signature: string | undefined, secret: string): boolean;
  parseWebhook(rawBody: Buffer): CourierWebhookEvent;
  normalizeStatus(rawStatus: string): NormalizedCourierStatus | undefined;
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
// Real courier adapters should be registered with their own signature and payload rules.
registerCourierAdapter(new GenericHmacCourierAdapter("generic"));
