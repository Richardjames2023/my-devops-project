import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { amendPurchaseOrderToleranceSchema, cancelPurchaseOrderSchema, updatePurchaseOrderSchema, completePutawaySchema, createPurchaseOrderSchema, createWarehouseLocationSchema, createWarehouseSchema, updateWarehouseSchema, updateWarehouseLocationSchema, inspectGoodsSchema, receiveGoodsSchema, quarantineDispositionSchema, registerBarcodeSchema } from "./receiving.validation";
import { amendPurchaseOrderTolerance, approvePurchaseOrder, cancelPurchaseOrder, updatePurchaseOrder, completePutaway, createPurchaseOrder, createWarehouse, createWarehouseLocation, updateWarehouse, updateWarehouseLocation, listWarehouseDirectory, getPurchaseOrder, inspectGoods, issuePurchaseOrder, listGoodsInspections, listGoodsReceipts, listPurchasableVariants, listPurchaseOrders, listPutawayTasks, listWarehouses, lookupReceivingBarcode, receiveGoods, listQuarantineBalances, listQuarantineDestinations, disposeQuarantine, registerVariantBarcode } from "./receiving.service";

const idSchema = z.string().uuid();

export async function createOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createPurchaseOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const order = await createPurchaseOrder(parsed.data, req.user!.id);
  res.status(201).json({ purchaseOrder: order });
}

export async function listOrders(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = req.query.status;
  if (status !== undefined && !["DRAFT", "APPROVED", "OPEN", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"].includes(String(status))) {
    res.status(400).json({ message: "Invalid purchase order status" });
    return;
  }
  const orders = await listPurchaseOrders(status as "DRAFT" | "APPROVED" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | undefined);
  res.status(200).json({ purchaseOrders: orders });
}

export async function updateOrder(req:AuthenticatedRequest,res:Response):Promise<void>{
 const order=idSchema.safeParse(req.params.purchaseOrderId);const body=updatePurchaseOrderSchema.safeParse(req.body);
 if(!order.success||!body.success){res.status(400).json({message:"Validation failed",errors:body.success?{}:z.flattenError(body.error).fieldErrors});return;}
 const purchaseOrder=await updatePurchaseOrder(order.data,body.data,req.user!.id);res.status(200).json({purchaseOrder});
}
export async function approveOrder(req:AuthenticatedRequest,res:Response):Promise<void>{
 const order=idSchema.safeParse(req.params.purchaseOrderId);if(!order.success){res.status(400).json({message:"Invalid purchase order ID"});return;}
 const purchaseOrder=await approvePurchaseOrder(order.data,req.user!.id);res.status(200).json({purchaseOrder});
}
export async function cancelOrder(req:AuthenticatedRequest,res:Response):Promise<void>{
 const order=idSchema.safeParse(req.params.purchaseOrderId);const body=cancelPurchaseOrderSchema.safeParse(req.body);
 if(!order.success||!body.success){res.status(400).json({message:"Validation failed",errors:body.success?{}:z.flattenError(body.error).fieldErrors});return;}
 const purchaseOrder=await cancelPurchaseOrder(order.data,body.data.reason,req.user!.id);res.status(200).json({purchaseOrder});
}

export async function getOrder(req:AuthenticatedRequest,res:Response):Promise<void>{
 const order=idSchema.safeParse(req.params.purchaseOrderId);if(!order.success){res.status(400).json({message:"Invalid purchase order ID"});return;}
 const purchaseOrder=await getPurchaseOrder(order.data);res.status(200).json({purchaseOrder});
}
export async function issueOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const order = idSchema.safeParse(req.params.purchaseOrderId);
  if (!order.success) {
    res.status(400).json({ message: "A valid purchase order ID is required" });
    return;
  }
  const purchaseOrder = await issuePurchaseOrder(order.data, req.user!.id);
  res.status(200).json({ purchaseOrder });
}

export async function amendOrderTolerance(req: AuthenticatedRequest, res: Response): Promise<void> {
  const order = idSchema.safeParse(req.params.purchaseOrderId);
  const body = amendPurchaseOrderToleranceSchema.safeParse(req.body);
  if (!order.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: body.success ? {} : z.flattenError(body.error).fieldErrors,
    });
    return;
  }
  const purchaseOrder = await amendPurchaseOrderTolerance(order.data, body.data, req.user!.id);
  res.status(200).json({ purchaseOrder });
}

export async function scanBarcode(req: AuthenticatedRequest, res: Response): Promise<void> {
  const order = idSchema.safeParse(req.params.purchaseOrderId);
  const barcode = z.string().trim().min(1).max(64).safeParse(req.query.barcode);
  if (!order.success || !barcode.success) {
    res.status(400).json({ message: "A valid purchase order ID and barcode are required" });
    return;
  }
  const product = await lookupReceivingBarcode(order.data, barcode.data);
  res.status(200).json({ product });
}

export async function postReceipt(req: AuthenticatedRequest, res: Response): Promise<void> {
  const order = idSchema.safeParse(req.params.purchaseOrderId);
  const body = receiveGoodsSchema.safeParse(req.body);
  if (!order.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: body.success ? {} : z.flattenError(body.error).fieldErrors,
    });
    return;
  }
  const result = await receiveGoods(order.data, body.data, req.user!.id, {
    ...(req.ip ? { ipAddress: req.ip } : {}),
    ...(req.get("user-agent") ? { userAgent: req.get("user-agent")! } : {}),
  });
  res.status(result.replayed ? 200 : 201).json(result);
}

export async function registerBarcode(req: AuthenticatedRequest, res: Response): Promise<void> {
  const variantId = idSchema.safeParse(req.params.variantId);
  const body = registerBarcodeSchema.safeParse(req.body);
  if (!variantId.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: body.success ? {} : z.flattenError(body.error).fieldErrors,
    });
    return;
  }
  const barcode = await registerVariantBarcode(variantId.data, body.data, req.user!.id);
  res.status(201).json({ barcode });
}


export async function postInspection(req: AuthenticatedRequest, res: Response): Promise<void> {
  const receipt = idSchema.safeParse(req.params.goodsReceiptId);
  const body = inspectGoodsSchema.safeParse(req.body);
  if (!receipt.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: body.success ? {} : z.flattenError(body.error).fieldErrors });
    return;
  }
  const result = await inspectGoods(receipt.data, body.data, req.user!.id);
  res.status(result.replayed ? 200 : 201).json(result);
}

export async function getPutawayTasks(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({ message: "Staff authentication required" }); return; }
  const status = req.query.status;
  if (status !== undefined && !["PENDING", "IN_PROGRESS", "PARTIALLY_COMPLETED", "COMPLETED", "CANCELLED"].includes(String(status))) {
    res.status(400).json({ message: "Invalid putaway status" });
    return;
  }
  const tasks = await listPutawayTasks(req.user.id, status as "PENDING" | "IN_PROGRESS" | "PARTIALLY_COMPLETED" | "COMPLETED" | "CANCELLED" | undefined);
  res.status(200).json({ putawayTasks: tasks });
}

export async function postPutaway(req: AuthenticatedRequest, res: Response): Promise<void> {
  const task = idSchema.safeParse(req.params.taskId);
  const body = completePutawaySchema.safeParse(req.body);
  if (!task.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: body.success ? {} : z.flattenError(body.error).fieldErrors });
    return;
  }
  const result = await completePutaway(task.data, body.data, req.user!.id);
  res.status(result.replayed ? 200 : 201).json(result);
}


export async function getWarehouses(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({ message: "Staff authentication required" }); return; }
  const warehouses = await listWarehouses(req.user.id);
  res.status(200).json({ warehouses });
}


export async function getWarehouseDirectory(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({ message: "Staff authentication required" }); return; }
  res.status(200).json({ warehouses: await listWarehouseDirectory(req.user.id) });
}

export async function patchWarehouse(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = idSchema.safeParse(req.params.warehouseId);
  const body = updateWarehouseSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: body.success ? {} : z.flattenError(body.error).fieldErrors });
    return;
  }
  res.status(200).json({ warehouse: await updateWarehouse(params.data, body.data, req.user!.id) });
}

export async function patchWarehouseLocation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const warehouse = idSchema.safeParse(req.params.warehouseId);
  const location = idSchema.safeParse(req.params.locationId);
  const body = updateWarehouseLocationSchema.safeParse(req.body);
  if (!warehouse.success || !location.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: body.success ? {} : z.flattenError(body.error).fieldErrors });
    return;
  }
  res.status(200).json({ location: await updateWarehouseLocation(warehouse.data, location.data, body.data, req.user!.id) });
}

export async function postWarehouse(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = createWarehouseSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(body.error).fieldErrors });
    return;
  }
  const warehouse = await createWarehouse(body.data, req.user!.id);
  res.status(201).json({ warehouse });
}

export async function postWarehouseLocation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const warehouse = idSchema.safeParse(req.params.warehouseId);
  const body = createWarehouseLocationSchema.safeParse(req.body);
  if (!warehouse.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: body.success ? {} : z.flattenError(body.error).fieldErrors });
    return;
  }
  const { parentId, ...locationInput } = body.data;
  const location = await createWarehouseLocation(warehouse.data, {
    ...locationInput,
    ...(parentId !== undefined ? { parentId } : {}),
  }, req.user!.id);
  res.status(201).json({ location });
}

export async function getGoodsReceipts(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({ message: "Staff authentication required" }); return; }
  const receipts = await listGoodsReceipts(req.user.id);
  res.status(200).json({ goodsReceipts: receipts });
}


export async function getGoodsInspections(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const result = await listGoodsInspections(req.user.id);
  res.status(200).json(result);
}

export async function getPurchasableVariants(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const variants = await listPurchasableVariants();
  res.status(200).json({ variants });
}

export async function getQuarantineBalances(req:AuthenticatedRequest,res:Response):Promise<void>{
 if(!req.user||req.user.identityType!=="STAFF"){res.status(401).json({message:"Staff authentication required"});return;}
 res.status(200).json({quarantineBalances:await listQuarantineBalances(req.user.id)});
}
export async function postQuarantineDisposition(req:AuthenticatedRequest,res:Response):Promise<void>{
 const body=quarantineDispositionSchema.safeParse(req.body);
 if(!body.success){res.status(400).json({message:"Validation failed",errors:z.flattenError(body.error).fieldErrors});return;}
 const result=await disposeQuarantine(body.data,req.user!.id);
 res.status(result.replayed?200:201).json(result);
}
export async function getQuarantineDestinations(req:AuthenticatedRequest,res:Response):Promise<void>{if(!req.user||req.user.identityType!=="STAFF"){res.status(401).json({message:"Staff authentication required"});return;}res.status(200).json({locations:await listQuarantineDestinations(req.user.id)});}
