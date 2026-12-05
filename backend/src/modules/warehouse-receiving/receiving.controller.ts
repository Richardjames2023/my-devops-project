import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { amendPurchaseOrderToleranceSchema, createPurchaseOrderSchema, receiveGoodsSchema, registerBarcodeSchema } from "./receiving.validation";
import { amendPurchaseOrderTolerance, createPurchaseOrder, issuePurchaseOrder, listPurchaseOrders, lookupReceivingBarcode, receiveGoods, registerVariantBarcode } from "./receiving.service";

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
  if (status !== undefined && !["DRAFT", "OPEN", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"].includes(String(status))) {
    res.status(400).json({ message: "Invalid purchase order status" });
    return;
  }
  const orders = await listPurchaseOrders(status as "DRAFT" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | undefined);
  res.status(200).json({ purchaseOrders: orders });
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
  const barcode = await registerVariantBarcode(variantId.data, body.data);
  res.status(201).json({ barcode });
}
