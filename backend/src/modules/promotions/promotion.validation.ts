import { z } from "zod";

const money = z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid amount with up to two decimal places");
const ids = z.array(z.uuid()).max(500).default([]);

const fields = {
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  applicationMethod: z.enum(["AUTOMATIC", "CODE"]),
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).transform(v => v.toUpperCase()).nullable().optional(),
  discountType: z.enum(["PERCENTAGE", "FIXED_AMOUNT", "FREE_DELIVERY"]),
  discountValue: money.nullable().optional(),
  maxDiscountAmount: money.nullable().optional(),
  minimumSubtotal: money.default("0"),
  minimumQuantity: z.number().int().positive().nullable().optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  perCustomerLimit: z.number().int().positive().nullable().optional(),
  priority: z.number().int().min(-1000).max(1000).default(0),
  isFeatured: z.boolean().default(false),
  storefrontPriority: z.number().int().min(-1000).max(1000).default(0),
  isStackable: z.boolean().default(false),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  status: z.enum(["DRAFT", "SCHEDULED", "ACTIVE", "PAUSED", "ENDED"]).default("DRAFT"),
  productIds: ids,
  categoryIds: ids,
};

function refinePromotion(value: {
  applicationMethod?: "AUTOMATIC" | "CODE" | undefined;
  code?: string | null | undefined;
  discountType?: "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_DELIVERY" | undefined;
  discountValue?: string | null | undefined;
  maxDiscountAmount?: string | null | undefined;
  startsAt?: string | undefined;
  endsAt?: string | undefined;
}, ctx: z.RefinementCtx) {
  if (value.applicationMethod === "CODE" && !value.code) {
    ctx.addIssue({ code: "custom", path: ["code"], message: "A code is required for code-based promotions" });
  }
  if (value.applicationMethod === "AUTOMATIC" && value.code) {
    ctx.addIssue({ code: "custom", path: ["code"], message: "Automatic promotions cannot have a code" });
  }
  if (value.discountType === "FREE_DELIVERY" && value.discountValue != null) {
    ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Free delivery does not use a discount value" });
  }
  if (value.discountType !== undefined && value.discountType !== "FREE_DELIVERY") {
    const amount = Number(value.discountValue);
    if (value.discountValue == null || !Number.isFinite(amount) || amount <= 0 ||
      (value.discountType === "PERCENTAGE" && amount > 100)) {
      ctx.addIssue({ code: "custom", path: ["discountValue"], message: value.discountType === "PERCENTAGE" ? "Percentage must be greater than 0 and at most 100" : "Discount amount must be greater than zero" });
    }
  }
  if (value.maxDiscountAmount != null && Number(value.maxDiscountAmount) <= 0) {
    ctx.addIssue({ code: "custom", path: ["maxDiscountAmount"], message: "Maximum discount must be greater than zero" });
  }
  if (value.startsAt && value.endsAt && new Date(value.endsAt) <= new Date(value.startsAt)) {
    ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End date must be later than start date" });
  }
}

const promotionObjectSchema = z.object(fields);
export const createPromotionSchema = promotionObjectSchema.superRefine(refinePromotion);
export const updatePromotionSchema = promotionObjectSchema.partial()
  .refine(value => Object.keys(value).length > 0, "At least one field must be provided")
  .superRefine(refinePromotion);

export const listPromotionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["DRAFT", "SCHEDULED", "ACTIVE", "PAUSED", "ENDED"]).optional(),
  applicationMethod: z.enum(["AUTOMATIC", "CODE"]).optional(),
});

export type CreatePromotionInput = z.infer<typeof createPromotionSchema>;
export type UpdatePromotionInput = z.infer<typeof updatePromotionSchema>;
