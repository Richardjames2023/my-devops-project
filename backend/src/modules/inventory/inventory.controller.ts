import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { z } from "zod";
import { reconcileLegacyLocationAllocations } from "./inventory-location-reconciliation.service";
import { createInventorySchema } from "./inventory.validation";
import {
  createInventory,
  updateInventoryThreshold,
  expireStaleInventoryReservations,
  getStockAvailabilityReport,
  getReplenishmentReport,
  getInventoryExpiryReport,
  listInventorySerialUnits,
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

export async function updateThreshold(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const params = z.object({ inventoryId: z.uuid() }).safeParse(req.params);
  const body = z.object({
    lowStockThreshold: z.number().int().min(0).max(1_000_000),
  }).safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed" });
    return;
  }
  const inventory = await updateInventoryThreshold(
    params.data.inventoryId,
    body.data.lowStockThreshold,
  );
  res.status(200).json({ message: "Low-stock threshold updated", inventory });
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

export async function serialRegistry(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    warehouseId: z.uuid().optional(),
    status: z.enum(["RECEIVING", "RESERVED", "IN_TRANSIT", "AVAILABLE", "QUARANTINED", "PICKED", "SOLD", "WRITTEN_OFF"]).optional(),
    search: z.string().trim().min(1).max(120).optional(),
  }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid serial registry filters", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  res.status(200).json(await listInventorySerialUnits({ ...parsed.data, staffAccountId: req.user.id }));
}


export async function reconcileLegacyLocationAllocationsController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = z.object({ orderIds: z.array(z.uuid()).min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }
  const results = await reconcileLegacyLocationAllocations(req.user.id, parsed.data.orderIds);
  const reconciled = results.filter((item) => item.status === "reconciled").length;
  const failed = results.filter((item) => item.status === "failed").length;
  res.status(failed > 0 ? 207 : 200).json({
    message: "Legacy warehouse location allocation reconciliation completed",
    reconciled,
    failed,
    results,
  });
}
