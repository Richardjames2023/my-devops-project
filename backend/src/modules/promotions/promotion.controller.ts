import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import { createPromotionSchema, listPromotionsQuerySchema, updatePromotionSchema } from "./promotion.validation";
import { createPromotion, getPromotion, listPromotions, listStorefrontPromotions, retirePromotion, updatePromotion } from "./promotion.service";
import { promotionPreviewSchema } from "./promotion-preview.validation";
import { previewPromotion } from "./promotion-preview.service";

function staffActor(req: AuthenticatedRequest): string {
  if (!req.user || req.user.identityType !== "STAFF") throw new AppError("Staff authentication required", 401);
  return req.user.id;
}
function metadata(req: AuthenticatedRequest) {
  const userAgent = req.get("user-agent");
  return { ...(req.ip ? { ipAddress: req.ip } : {}), ...(userAgent ? { userAgent } : {}) };
}
export async function storefront(_req: AuthenticatedRequest, res: Response): Promise<void> {\n  const promotions = await listStorefrontPromotions();\n  res.status(200).json({ message: "Storefront promotions retrieved successfully", promotions });\n}\n\nexport async function create(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createPromotionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const promotion = await createPromotion(parsed.data, staffActor(req), metadata(req));
  res.status(201).json({ message: "Promotion created successfully", promotion });
}
export async function list(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = listPromotionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  res.status(200).json({ message: "Promotions retrieved successfully", ...await listPromotions({
    page: parsed.data.page,
    limit: parsed.data.limit,
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.applicationMethod !== undefined ? { applicationMethod: parsed.data.applicationMethod } : {}),
  }) });
}
export async function getById(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = z.object({ promotionId: z.uuid() }).safeParse(req.params);
  if (!parsed.success) throw new AppError("Invalid promotion ID", 400);
  res.status(200).json({ message: "Promotion retrieved successfully", promotion: await getPromotion(parsed.data.promotionId) });
}
export async function update(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = z.object({ promotionId: z.uuid() }).safeParse(req.params);
  const body = updatePromotionSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: {
      ...(!params.success ? z.flattenError(params.error).fieldErrors : {}),
      ...(!body.success ? z.flattenError(body.error).fieldErrors : {}),
    } });
    return;
  }
  const promotion = await updatePromotion(params.data.promotionId, body.data, staffActor(req), metadata(req));
  res.status(200).json({ message: "Promotion updated successfully", promotion });
}

export async function preview(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = promotionPreviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const result = await previewPromotion(parsed.data, staffActor(req));
  res.status(200).json({ message: "Promotion preview calculated successfully", preview: result });
}


export async function retire(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = z.object({ promotionId: z.uuid() }).safeParse(req.params);
  if (!parsed.success) throw new AppError("Invalid promotion ID", 400);
  const promotion = await retirePromotion(parsed.data.promotionId, staffActor(req), metadata(req));
  res.status(200).json({ message: "Promotion retired successfully", promotion });
}
