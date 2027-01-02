import { z } from "zod";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { createInventoryTransfer, dispatchInventoryTransfer, receiveInventoryTransfer, listInventoryTransfers } from "./inventory-transfer.service";
import { AppError } from "../../common/errors/AppError";

const createSchema=z.object({
  sourceWarehouseId:z.uuid(),
  destinationWarehouseId:z.uuid(),
  notes:z.string().trim().max(1000).optional(),
  lines:z.array(z.object({
    productVariantId:z.uuid(),
    sourceLocationId:z.uuid(),
    destinationLocationId:z.uuid(),
    quantity:z.number().int().positive().max(1_000_000),
  })).min(1).max(100),
});
const receiveSchema=z.object({
  lines:z.array(z.object({
    lineId:z.uuid(),
    receivedQuantity:z.number().int().positive().max(1_000_000),
  })).min(1).max(100),
});
function staffId(req:AuthenticatedRequest):string {
  if(req.user?.identityType!=="STAFF") throw new AppError("Staff authentication is required",403);
  return req.user.id;
}
export async function listTransfers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const transfers = await listInventoryTransfers(staffId(req));
  res.status(200).json({ transfers });
}
export async function createTransfer(req:AuthenticatedRequest,res:Response):Promise<void>{
  const parsed=createSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({message:"Validation failed",errors:z.flattenError(parsed.error).fieldErrors});return;}
  const transfer=await createInventoryTransfer(parsed.data,staffId(req));
  res.status(201).json({message:"Inventory transfer created",transfer});
}
export async function dispatchTransfer(req:AuthenticatedRequest,res:Response):Promise<void>{
  const id=z.uuid().safeParse(req.params.transferId);
  if(!id.success){res.status(400).json({message:"Invalid transfer ID"});return;}
  const transfer=await dispatchInventoryTransfer(id.data,staffId(req));
  res.status(200).json({message:"Inventory transfer dispatched",transfer});
}
export async function receiveTransfer(req:AuthenticatedRequest,res:Response):Promise<void>{
  const id=z.uuid().safeParse(req.params.transferId);
  const parsed=receiveSchema.safeParse(req.body);
  if(!id.success||!parsed.success){res.status(400).json({message:"Validation failed"});return;}
  const transfer=await receiveInventoryTransfer(id.data,parsed.data,staffId(req));
  res.status(200).json({message:"Inventory transfer receipt recorded",transfer});
}
