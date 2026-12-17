import { z } from "zod";

const priceSchema = z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Invalid price format");

const optionSchema = z.object({
  name: z.string().trim().min(1).max(100),
  isRequired: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
  values: z.array(z.object({
    value: z.string().trim().min(1).max(120),
    label: z.string().trim().min(1).max(120),
    sortOrder: z.number().int().min(0).default(0),
  })).min(1).max(50),
});

const variantSelectionSchema = z.object({
  variantId: z.uuid(),
  selections: z.array(z.object({
    optionName: z.string().trim().min(1).max(100),
    value: z.string().trim().min(1).max(120),
  })),
});

const customizationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(["TEXT", "SELECT", "BOOLEAN"]),
  isRequired: z.boolean().default(false),
  priceAdjustment: priceSchema.default("0"),
  minLength: z.number().int().min(0).max(500).nullable().optional(),
  maxLength: z.number().int().min(0).max(500).nullable().optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  options: z.array(z.object({
    label: z.string().trim().min(1).max(120),
    value: z.string().trim().min(1).max(120),
    priceAdjustment: priceSchema.default("0"),
    sortOrder: z.number().int().min(0).default(0),
  })).max(50).default([]),
}).superRefine((item, ctx) => {
  if (item.type === "SELECT" && item.options.length === 0) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "Select customisations require at least one option" });
  }
  if (item.type !== "SELECT" && item.options.length > 0) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "Only select customisations can define choices" });
  }
  if (item.type !== "TEXT" && (item.minLength != null || item.maxLength != null)) {
    ctx.addIssue({ code: "custom", path: ["minLength"], message: "Length limits are only valid for text customisations" });
  }
  if (item.minLength != null && item.maxLength != null && item.minLength > item.maxLength) {
    ctx.addIssue({ code: "custom", path: ["minLength"], message: "Minimum length cannot exceed maximum length" });
  }
});

export const replaceProductConfigurationSchema = z.object({
  options: z.array(optionSchema).max(10).default([]),
  variants: z.array(variantSelectionSchema).default([]),
  customizations: z.array(customizationSchema).max(20).default([]),
}).superRefine((input, ctx) => {
  const optionNames = input.options.map((option) => option.name.toLowerCase());
  if (new Set(optionNames).size !== optionNames.length) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "Option names must be unique" });
  }
  const customizationNames = input.customizations.map((item) => item.name.toLowerCase());
  if (new Set(customizationNames).size !== customizationNames.length) {
    ctx.addIssue({ code: "custom", path: ["customizations"], message: "Customisation names must be unique" });
  }
  for (const option of input.options) {
    const values = option.values.map((item) => item.value.toLowerCase());
    if (new Set(values).size !== values.length) {
      ctx.addIssue({ code: "custom", path: ["options"], message: `Values for "${option.name}" must be unique` });
    }
  }
});

export type ReplaceProductConfigurationInput = z.infer<typeof replaceProductConfigurationSchema>;
