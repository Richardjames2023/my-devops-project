import { z } from "zod";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { createSupplier, getSupplier, listSuppliers, updateSupplier } from "./supplier.service";

const idSchema = z.object({ supplierId: z.uuid() });
const bodySchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/).optional(),
  name: z.string().trim().min(2).max(180),
  email: z.email().or(z.literal("")).optional(),
  phone: z.string().trim().max(40).optional(),
  contactName: z.string().trim().max(160).optional(),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
  paymentTerms: z.string().trim().max(240).optional(),
  defaultCurrency: z.string().trim().length(3).optional(),
});
function actor(req: AuthenticatedRequest, res: Response) {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({ message: "Staff authentication required" }); return null; }
  return req.user.id;
}
export async function list(req: AuthenticatedRequest, res: Response) {
  res.status(200).json({ suppliers: await listSuppliers(req.query.includeInactive === "true") });
}
export async function get(req: AuthenticatedRequest, res: Response) {
  const parsed=idSchema.safeParse(req.params); if(!parsed.success){res.status(400).json({message:"Invalid supplier ID"});return;}
  res.status(200).json({supplier:await getSupplier(parsed.data.supplierId)});
}
export async function create(req: AuthenticatedRequest, res: Response) {
  const staffId=actor(req,res); if(!staffId)return;
  const parsed=bodySchema.extend({code:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/)}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Validation failed",errors:z.flattenError(parsed.error).fieldErrors});return;}
  res.status(201).json({message:"Supplier created successfully",supplier:await createSupplier(staffId,parsed.data)});
}
export async function update(req: AuthenticatedRequest, res: Response) {
  const staffId=actor(req,res); if(!staffId)return;
  const params=idSchema.safeParse(req.params);
  const body=bodySchema.partial().extend({isActive:z.boolean().optional()}).safeParse(req.body);
  if(!params.success||!body.success){res.status(400).json({message:"Validation failed"});return;}
  res.status(200).json({message:"Supplier updated successfully",supplier:await updateSupplier(staffId,params.data.supplierId,body.data)});
}
