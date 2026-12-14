import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import { assignStaffOrderSchema, staffOrderHoldSchema, staffOrderListQuerySchema, staffOrderNoteSchema } from "./staff-order.validation";
import { addStaffOrderNote, assignStaffOrder, getStaffOrder, listStaffOrders, setStaffOrderHold } from "./staff-order.service";

const orderIdSchema = z.uuid("Invalid order ID");

export async function list(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const result = staffOrderListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(result.error).fieldErrors,
    });
    return;
  }

  const resultSet = await listStaffOrders(result.data);
  res.status(200).json({
    message: "Orders retrieved successfully",
    ...resultSet,
  });
}

export async function get(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const orderIdResult = orderIdSchema.safeParse(req.params.orderId);
  if (!orderIdResult.success) {
    throw new AppError("Invalid order ID", 400);
  }

  const order = await getStaffOrder(orderIdResult.data);
  res.status(200).json({
    message: "Order retrieved successfully",
    order,
  });
}


function requireStaff(req: AuthenticatedRequest): string {
  if (!req.user || req.user.identityType !== "STAFF") throw new AppError("Staff authentication is required", 403);
  return req.user.id;
}

export async function assign(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = orderIdSchema.safeParse(req.params.orderId);
  const body = assignStaffOrderSchema.safeParse(req.body);
  if (!id.success) throw new AppError("Invalid order ID", 400);
  if (!body.success) { res.status(400).json({ message: "Validation failed", errors: z.flattenError(body.error).fieldErrors }); return; }
  const order = await assignStaffOrder(id.data, body.data.staffAccountId, requireStaff(req));
  res.status(200).json({ message: "Order assignment updated", order });
}

export async function hold(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = orderIdSchema.safeParse(req.params.orderId);
  const body = staffOrderHoldSchema.safeParse(req.body);
  if (!id.success) throw new AppError("Invalid order ID", 400);
  if (!body.success) { res.status(400).json({ message: "Validation failed", errors: z.flattenError(body.error).fieldErrors }); return; }
  const order = await setStaffOrderHold(id.data, body.data.reason, requireStaff(req));
  res.status(200).json({ message: body.data.reason ? "Order placed on hold" : "Order hold released", order });
}

export async function note(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = orderIdSchema.safeParse(req.params.orderId);
  const body = staffOrderNoteSchema.safeParse(req.body);
  if (!id.success) throw new AppError("Invalid order ID", 400);
  if (!body.success) { res.status(400).json({ message: "Validation failed", errors: z.flattenError(body.error).fieldErrors }); return; }
  const auditLog = await addStaffOrderNote(id.data, body.data.note, requireStaff(req));
  res.status(201).json({ message: "Internal order note added", auditLog });
}
