import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { z } from "zod";
import { createInventorySchema } from "./inventory.validation";
import {
  createInventory,
  expireStaleInventoryReservations,
  getStockAvailabilityReport,
  getReplenishmentReport,\n  getInventoryExpiryReport,
} from "./inventory.service";

export async function create(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const result = createInventorySchema.safeParse(req.body);

  if (!result.success) {
    const { fieldErrors } = z.flattenError(result.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });
    return;
  }

  const inventory = await createInventory(result.data);

  res.status(201).json({
    message: "Inventory created successfully",
    inventory,
  });
}

export async function expireStaleReservations(
  _req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const result = await expireStaleInventoryReservations();

  res.status(200).json({
    message: "Stale inventory reservations processed",
    ...result,
  });
}


export async function availability(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = z.object({ warehouseId: z.uuid().optional() }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid warehouse filter" });
    return;
  }
  res.status(200).json({ items: await getStockAvailabilityReport(req.user.id, parsed.data.warehouseId) });
}

export async function replenishment(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = z.object({ warehouseId: z.uuid().optional() }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid warehouse filter" });
    return;
  }
  res.status(200).json({ items: await getReplenishmentReport(req.user.id, parsed.data.warehouseId) });
}


export async function expiryReport(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = z.object({ warehouseId: z.uuid().optional() }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid warehouse filter" });
    return;
  }
  res.status(200).json({ items: await getInventoryExpiryReport(req.user.id, parsed.data.warehouseId) });
}
