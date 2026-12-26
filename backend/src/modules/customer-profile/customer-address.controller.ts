import type { Response } from "express";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { createCustomerAddress, deleteCustomerAddress, listCustomerAddresses, updateCustomerAddress } from "./customer-address.service";

const addressSchema = z.object({
  label: z.string().trim().min(1).max(80),
  fullName: z.string().trim().min(1).max(160),
  phone: z.string().trim().min(1).max(40),
  address: z.string().trim().min(1).max(500),
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120),
  postalCode: z.string().trim().min(1).max(24),
  nearestLandmark: z.string().trim().max(200).optional(),
  isDefault: z.boolean().optional(),
});

function customerId(req: AuthenticatedRequest): string {
  if (!req.user) throw new AppError("Authentication required", 401);
  return req.user.id;
}

function addressId(req: AuthenticatedRequest): string | null {
  const parsed = z.uuid().safeParse(req.params.addressId);
  return parsed.success ? parsed.data : null;
}

export async function listAddresses(req: AuthenticatedRequest, res: Response): Promise<void> {
  const addresses = await listCustomerAddresses(customerId(req));
  res.status(200).json({ message: "Customer addresses retrieved successfully", addresses });
}

export async function createAddress(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const address = await createCustomerAddress(customerId(req), { ...parsed.data, nearestLandmark: parsed.data.nearestLandmark ?? undefined, isDefault: parsed.data.isDefault ?? undefined });
  res.status(201).json({ message: "Address created successfully", address });
}

export async function updateAddress(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = addressId(req);
  if (!id) { res.status(400).json({ message: "Invalid address ID" }); return; }
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const address = await updateCustomerAddress(customerId(req), id, { ...parsed.data, nearestLandmark: parsed.data.nearestLandmark ?? undefined, isDefault: parsed.data.isDefault ?? undefined });
  res.status(200).json({ message: "Address updated successfully", address });
}

export async function removeAddress(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = addressId(req);
  if (!id) { res.status(400).json({ message: "Invalid address ID" }); return; }
  const result = await deleteCustomerAddress(customerId(req), id);
  res.status(200).json({ message: "Address deleted successfully", ...result });
}
