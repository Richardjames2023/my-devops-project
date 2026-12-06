import type { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError";
import { replaceProductConfigurationSchema } from "./product-configuration.validation";
import { getProductConfiguration, replaceProductConfiguration } from "./product-configuration.service";

const productIdSchema = z.uuid("Invalid product ID");

function parseProductId(value: unknown): string {
  const parsed = productIdSchema.safeParse(value);
  if (!parsed.success) throw new AppError("Invalid product ID", 400);
  return parsed.data;
}

export async function getConfiguration(req: Request, res: Response): Promise<void> {
  const configuration = await getProductConfiguration(parseProductId(req.params.productId));
  res.status(200).json({ message: "Product configuration retrieved successfully", configuration });
}

export async function replaceConfiguration(req: Request, res: Response): Promise<void> {
  const productId = parseProductId(req.params.productId);
  const parsed = replaceProductConfigurationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }
  const configuration = await replaceProductConfiguration(productId, parsed.data);
  res.status(200).json({ message: "Product configuration saved successfully", configuration });
}
