import { z } from "zod";

const providerCode = z.string().trim().min(2).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i).transform((value) => value.toLowerCase());
const deliveryId = z.uuid("Invalid delivery ID");
function containsSecretLikeKey(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsSecretLikeKey);
  return Object.entries(value).some(([key, nested]) =>
    /secret|token|password|api[-_]?key|credential|authorization/i.test(key) ||
    containsSecretLikeKey(nested),
  );
}

const providerConfiguration = z.record(z.string(), z.unknown()).refine(
  (value) => !containsSecretLikeKey(value),
  "Do not store secrets in provider configuration; use the encrypted credentials endpoint",
);

export const createCourierProviderSchema = z.object({
  code: providerCode,
  displayName: z.string().trim().min(2).max(120),
  coverageAreas: z.array(z.string().trim().min(1).max(120)).max(250).default([]),
  supportsWebhooks: z.boolean().default(false),
  supportsLiveTrack: z.boolean().default(false),
  configuration: providerConfiguration.optional(),
});

export const updateCourierProviderSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  coverageAreas: z.array(z.string().trim().min(1).max(120)).max(250).optional(),
  supportsWebhooks: z.boolean().optional(),
  supportsLiveTrack: z.boolean().optional(),
  configuration: providerConfiguration.optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

export const courierProviderCredentialsSchema = z.object({
  credentials: z.record(
    z.string().trim().min(1).max(80),
    z.string().min(1).max(4096),
  ).refine((value) => Object.keys(value).length > 0, "At least one credential is required"),
});

export const recordTrackingEventSchema = z.object({
  source: z.enum(["INTERNAL_AGENT", "COURIER_WEBHOOK", "STAFF", "SYSTEM"]),
  externalEventId: z.string().trim().min(1).max(191).optional(),
  deduplicationKey: z.string().trim().min(1).max(191).optional(),
  rawStatus: z.string().trim().min(1).max(100),
  normalizedStatus: z.enum([
    "PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY",
    "DELIVERED", "FAILED", "CANCELLED", "RETURNED",
  ]).optional(),
  occurredAt: z.iso.datetime({ offset: true }),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().nonnegative().optional(),
  }).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

// Trusted integration/system sources are accepted by the service, but not by the staff HTTP endpoint.
export const staffRecordTrackingEventSchema = recordTrackingEventSchema.extend({
  source: z.enum(["INTERNAL_AGENT", "STAFF"]),
});

export const agentLocationUpdateSchema = z.object({
  deduplicationKey: z.string().trim().min(16).max(191),
  occurredAt: z.iso.datetime({ offset: true }),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().max(10000).optional(),
}).strict();

export type AgentLocationUpdateInput = z.infer<typeof agentLocationUpdateSchema>;

export const deliveryEventsParamsSchema = z.object({ deliveryId });

export const courierShipmentParamsSchema = z.object({ deliveryId });
export const courierShipmentIdParamsSchema = z.object({ shipmentId: z.uuid("Invalid courier shipment ID") });
export const requestCourierShipmentSchema = z.object({
  // Keep the prefixed operation key within the database's 191-character limit.
  idempotencyKey: z.string().trim().min(16).max(150),
});
export const cancelCourierShipmentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type CreateCourierProviderInput = z.infer<typeof createCourierProviderSchema>;
export type UpdateCourierProviderInput = z.infer<typeof updateCourierProviderSchema>;
export type RecordTrackingEventInput = z.infer<typeof recordTrackingEventSchema>;
