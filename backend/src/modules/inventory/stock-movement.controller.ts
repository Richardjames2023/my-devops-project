import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import {
  adjustStockSchema,
  createStockMovementSchema,
} from "./stock-movement.validation";
import {
  adjustStock,
  createStockMovement,\n  listInventoryMovementHistory,
} from "./stock-movement.service";

export async function create(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const result = createStockMovementSchema.safeParse(req.body);

  if (!result.success) {
    const { fieldErrors } = z.flattenError(result.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });
    return;
  }

  if (!req.user || req.user.identityType !== "STAFF") {
    throw new AppError("A staff account is required", 403);
  }
  const resultData = await createStockMovement(result.data, req.user.id);

  res.status(201).json({
    message: "Stock movement created successfully",
    ...resultData,
  });
}

export async function adjust(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    throw new AppError("A staff account is required", 403);
  }

  const result = adjustStockSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(result.error).fieldErrors,
    });
    return;
  }

  const resultData = await adjustStock(result.data, req.user.id, {
    ...(req.ip ? { ipAddress: req.ip } : {}),
    ...(req.get("user-agent")
      ? { userAgent: req.get("user-agent")! }
      : {}),
  });

  res.status(200).json({
    message: "Inventory stock adjusted successfully",
    ...resultData,
  });
}

export async function list(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    throw new AppError("A staff account is required", 403);
  }
  const parsed = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    productVariantId: z.uuid().optional(),
    warehouseId: z.uuid().optional(),
    movementType: z.string().trim().min(1).max(40).optional(),
    reference: z.string().trim().min(1).max(120).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  }).refine(value => !value.from || !value.to || value.from <= value.to, {
    message: "The start date must be before the end date",
    path: ["from"],
  }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const result = await listInventoryMovementHistory({ ...parsed.data, staffAccountId: req.user.id });
  res.status(200).json(result);
}
