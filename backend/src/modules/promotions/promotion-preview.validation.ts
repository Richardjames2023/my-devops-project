import { z } from "zod";

const money = z.string().trim().regex(/^\\d+(?:\\.\\d{1,2})?$/, "Enter a valid amount with up to two decimal places");

export const promotionPreviewSchema = z.object({
  items: z.array(z.object({
    productId: z.uuid(),
    quantity: z.number().int().positive().max(1000),
  })).min(1).max(100).superRefine((items, ctx) => {
    const ids = items.map(item => item.productId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "Each product may only appear once; combine its quantity", path: [] });
    }
  }),
  deliveryFee: money,
  promotionCode: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).transform(value => value.toUpperCase()).optional(),
});

export type PromotionPreviewInput = z.infer<typeof promotionPreviewSchema>;
