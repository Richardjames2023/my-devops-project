import { z } from "zod";

const productSlugSchema = z
  .string()
  .trim()
  .min(1, "Product slug is required")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug must contain only lowercase letters, numbers, and hyphens",
  );

const priceSchema = z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Invalid price format");

const productSpecificationsSchema = z.array(z.object({
  name: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(300),
})).max(40).default([]);

export const createProductSchema = z
  .object({
    categoryId: z.uuid("Invalid category ID"),
    name: z.string().trim().min(1, "Product name is required"),
    slug: productSlugSchema,
    shortDescription: z.string().trim().max(320).nullable().optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    seoTitle: z.string().trim().max(70).nullable().optional(),
    seoDescription: z.string().trim().max(180).nullable().optional(),
    specifications: productSpecificationsSchema,
    basePrice: priceSchema,
    compareAtPrice: priceSchema.nullable().optional(),
    hasWarranty: z.boolean().default(false),
    warrantyDuration: z.number().int().positive().optional(),
    warrantyTerms: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.compareAtPrice != null && Number(data.compareAtPrice) <= Number(data.basePrice)) {
      ctx.addIssue({ code: "custom", path: ["compareAtPrice"], message: "Original price must be greater than the selling price." });
    }
    if (data.hasWarranty && data.warrantyDuration === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["warrantyDuration"],
        message: "Warranty duration is required when warranty is enabled",
      });
    }

    if (
      !data.hasWarranty &&
      (data.warrantyDuration !== undefined || data.warrantyTerms !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["hasWarranty"],
        message:
          "Warranty duration and terms cannot be supplied when warranty is disabled",
      });
    }
  });

export const updateProductSchema = z
  .object({
    categoryId: z.uuid("Invalid category ID").optional(),
    name: z.string().trim().min(1, "Product name is required").optional(),
    slug: productSlugSchema.optional(),
    shortDescription: z.string().trim().max(320).nullable().optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    seoTitle: z.string().trim().max(70).nullable().optional(),
    seoDescription: z.string().trim().max(180).nullable().optional(),
    specifications: productSpecificationsSchema.optional(),
    basePrice: priceSchema.optional(),
    compareAtPrice: priceSchema.nullable().optional(),
    hasWarranty: z.boolean().optional(),
    warrantyDuration: z.number().int().positive().nullable().optional(),
    warrantyTerms: z.string().trim().min(1).nullable().optional(),
  })
  .refine((data) => data.compareAtPrice == null || data.basePrice === undefined || Number(data.compareAtPrice) > Number(data.basePrice), {
    path: ["compareAtPrice"],
    message: "Original price must be greater than the selling price.",
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one product field must be provided",
  });

export const productStatusSchema = z.object({
  isActive: z.boolean(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
