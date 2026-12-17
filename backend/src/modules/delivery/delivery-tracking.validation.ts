import { z } from "zod";

export const updateDeliveryTrackingSchema = z.object({
  trackingNumber: z.string().trim().min(1).max(100),
  provider: z.string().trim().min(1).max(100).optional(),
  channel: z.enum(["INTERNAL", "EXTERNAL"]).optional(),
  providerCode: z.string().trim().min(2).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i).nullable().optional(),
  externalReference: z.string().trim().min(1).max(200).optional(),
});

export type UpdateDeliveryTrackingInput = z.infer<
  typeof updateDeliveryTrackingSchema
>;
