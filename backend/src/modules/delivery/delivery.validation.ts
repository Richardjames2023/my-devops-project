import { z } from "zod";

export const createDeliverySchema = z.object({
  packageId: z.uuid("Invalid package ID"),
});

export const assignDeliverySchema = z.object({
  staffAccountId: z.uuid("Invalid staff account ID"),
});

export const updateDeliveryStatusSchema = z.object({
  status: z.enum([
    "ASSIGNED",
    "PICKED_UP",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "FAILED",
    "CANCELLED",
    "RETURNED",
  ]),
});

const deliveryLocationSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
});

export const createDeliveryAttemptSchema = z.object({
  status: z.enum([
    "SUCCESSFUL",
    "CUSTOMER_UNAVAILABLE",
    "WRONG_ADDRESS",
    "REFUSED",
    "DAMAGED_PACKAGE",
    "OTHER",
  ]),
  notes: z.string().trim().optional(),
  location: deliveryLocationSchema.optional(),
});

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type UpdateDeliveryStatusInput = z.infer<
  typeof updateDeliveryStatusSchema
>;
export type CreateDeliveryAttemptInput = z.infer<
  typeof createDeliveryAttemptSchema
>;
export const dispatchQueueQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  status: z.enum([
    "PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY",
    "DELIVERED", "FAILED", "CANCELLED", "RETURNED",
  ]).optional(),
  channel: z.enum(["INTERNAL", "EXTERNAL"]).optional(),
});


export const updateDeliveryAgentProfileSchema = z.object({
  phone: z.string().trim().min(7).max(30).nullable().optional(),
  photoUrl: z.url().nullable().optional(),
  emergencyContactName: z.string().trim().min(2).max(160).nullable().optional(),
  emergencyContactPhone: z.string().trim().min(7).max(30).nullable().optional(),
  emergencyContactRelationship: z.string().trim().max(80).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one profile field must be provided",
});


const deliveryHubFields = {
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/, "Hub code may contain letters, numbers, and hyphens only"),
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().max(500).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  country: z.string().trim().min(2).max(100).optional(),
};

export const createDeliveryHubSchema = z.object(deliveryHubFields).strict();
export const updateDeliveryHubSchema = z.object({
  code: deliveryHubFields.code.optional(),
  name: deliveryHubFields.name.optional(),
  address: deliveryHubFields.address,
  city: deliveryHubFields.city,
  state: deliveryHubFields.state,
  country: deliveryHubFields.country,
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one delivery hub field must be provided",
});
