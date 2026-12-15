import type { Response } from "express";
import { z } from "zod";
import {
  allocatePackageSchema,
  createFulfillmentSchema,
  updatePackageStatusSchema,
} from "./fulfillment.validation";
import {
  allocatePackage,
  createFulfillment,
  listReadyOrders,
  listFulfillmentWorkQueue,
  updatePackageStatus,
  pickPackageItem,
} from "./fulfillment.service";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { reconcileLegacyLocationAllocations } from "../inventory/inventory-location-reconciliation.service";

const packageIdSchema = z.object({
  packageId: z.uuid("Invalid package ID"),
});
const fulfillmentIdSchema = z.object({
  fulfillmentId: z.uuid("Invalid fulfillment ID"),
});

export async function listReady(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  const orders = await listReadyOrders();
  res.status(200).json({ orders });
}

export async function create(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = createFulfillmentSchema.safeParse(req.body);
  if (!result.success) {
    const { fieldErrors } = z.flattenError(result.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  const fulfillment = await createFulfillment(result.data);
  res.status(201).json({ message: "Fulfillment created successfully", fulfillment });
}

export async function allocate(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const paramsResult = fulfillmentIdSchema.safeParse(req.params);
  if (!paramsResult.success) {
    const { fieldErrors } = z.flattenError(paramsResult.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }
  const bodyResult = allocatePackageSchema.safeParse(req.body);
  if (!bodyResult.success) {
    const { fieldErrors } = z.flattenError(bodyResult.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  const pkg = await allocatePackage(paramsResult.data.fulfillmentId, bodyResult.data);
  res.status(201).json({ message: "Package allocated successfully", package: pkg });
}

export async function updateStatus(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const paramsResult = packageIdSchema.safeParse(req.params);
  if (!paramsResult.success) {
    const { fieldErrors } = z.flattenError(paramsResult.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }
  const bodyResult = updatePackageStatusSchema.safeParse(req.body);
  if (!bodyResult.success) {
    const { fieldErrors } = z.flattenError(bodyResult.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  const pkg = await updatePackageStatus(paramsResult.data.packageId, bodyResult.data.status);
  res.status(200).json({ message: "Package status updated successfully", package: pkg });
}


const pickSchema=z.object({
  locationId:z.uuid(),
  quantity:z.number().int().positive().max(1_000_000),
  idempotencyKey:z.string().trim().min(8).max(120),
});
const packageItemIdSchema=z.object({packageItemId:z.uuid()});
export async function pickItem(req:AuthenticatedRequest,res:Response):Promise<void>{
  const params=packageItemIdSchema.safeParse(req.params);
  const body=pickSchema.safeParse(req.body);
  if(!params.success||!body.success){
    res.status(400).json({message:"Validation failed"});
    return;
  }
  if(req.user?.identityType!=="STAFF"){
    res.status(403).json({message:"Staff authentication is required"});
    return;
  }
  const result=await pickPackageItem(params.data.packageItemId,body.data,req.user.id);
  res.status(200).json({message:"Package item pick recorded",...result});
}

export async function listWorkQueue(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (req.user?.identityType !== "STAFF") {
    res.status(403).json({ message: "Staff authentication is required" });
    return;
  }
  const warehouseIdResult = req.query.warehouseId
    ? z.uuid().safeParse(req.query.warehouseId)
    : { success: true as const, data: undefined };
  if (!warehouseIdResult.success) {
    res.status(400).json({ message: "Invalid warehouseId" });
    return;
  }
  const result = await listFulfillmentWorkQueue(req.user.id, warehouseIdResult.data);
  res.status(200).json(result);
}


export async function reconcileWorkQueueReservations(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (req.user?.identityType !== "STAFF") {
    res.status(403).json({ message: "Staff authentication is required" });
    return;
  }
  const parsed = z.object({ orderIds: z.array(z.uuid()).min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const results = await reconcileLegacyLocationAllocations(req.user.id, parsed.data.orderIds);
  const reconciled = results.filter((item) => item.status === "reconciled").length;
  const failed = results.filter((item) => item.status === "failed").length;
  res.status(failed > 0 ? 207 : 200).json({
    message: "Eligible legacy reservation allocations processed",
    reconciled,
    failed,
    results,
  });
}
