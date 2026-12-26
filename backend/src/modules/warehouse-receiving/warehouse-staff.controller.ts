import { z } from "zod";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import { setWarehouseStaffAssignment } from "./warehouse-access.service";

const paramsSchema=z.object({warehouseId:z.uuid(),staffAccountId:z.uuid()});
const bodySchema=z.object({isActive:z.boolean()});
export async function updateWarehouseStaffAssignment(req:AuthenticatedRequest,res:Response):Promise<void>{
  if(req.user?.identityType!=="STAFF") throw new AppError("Staff authentication is required",403);
  const params=paramsSchema.safeParse(req.params);
  const body=bodySchema.safeParse(req.body);
  if(!params.success||!body.success){res.status(400).json({message:"Validation failed"});return;}
  const assignment=await setWarehouseStaffAssignment(params.data.warehouseId,params.data.staffAccountId,req.user.id,body.data.isActive);
  res.status(200).json({message:"Warehouse staff assignment updated",assignment});
}
