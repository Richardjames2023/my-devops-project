import { z } from "zod";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { approveStocktake, createStocktake, getStocktake, listStocktakes, recordStocktakeCount, submitStocktake } from "./stocktake.service";

function actor(req: AuthenticatedRequest, res: Response) {
  if (!req.user || req.user.identityType !== "STAFF") { res.status(401).json({message:"Staff authentication required"}); return null; }
  return req.user.id;
}
export async function list(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const warehouseId=typeof req.query.warehouseId==="string"?req.query.warehouseId:undefined;
  res.status(200).json({stocktakes:await listStocktakes(staffId,warehouseId)});
}
export async function get(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const p=z.object({stocktakeId:z.uuid()}).safeParse(req.params); if(!p.success){res.status(400).json({message:"Invalid stocktake ID"});return;}
  res.status(200).json({stocktake:await getStocktake(staffId,p.data.stocktakeId)});
}
export async function create(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const p=z.object({warehouseId:z.uuid(),reference:z.string().trim().min(2).max(80),notes:z.string().trim().max(1000).optional()}).safeParse(req.body);
  if(!p.success){res.status(400).json({message:"Validation failed",errors:z.flattenError(p.error).fieldErrors});return;}
  res.status(201).json({message:"Stocktake created",stocktake:await createStocktake(staffId,p.data)});
}
export async function count(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const p=z.object({stocktakeId:z.uuid(),lineId:z.uuid()}).safeParse(req.params);
  const b=z.object({countedQuantity:z.number().int().min(0).max(1000000),countedSerialNumbers:z.array(z.string().trim().min(1).max(120)).max(10000).optional(),notes:z.string().trim().max(500).optional()}).safeParse(req.body);
  if(!p.success||!b.success){res.status(400).json({message:"Validation failed"});return;}
  res.status(200).json({line:await recordStocktakeCount(staffId,p.data.stocktakeId,p.data.lineId,b.data.countedQuantity,b.data.notes,b.data.countedSerialNumbers)});
}
export async function submit(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const p=z.object({stocktakeId:z.uuid()}).safeParse(req.params);if(!p.success){res.status(400).json({message:"Invalid stocktake ID"});return;}
  res.status(200).json({stocktake:await submitStocktake(staffId,p.data.stocktakeId)});
}
export async function approve(req: AuthenticatedRequest,res: Response) {
  const staffId=actor(req,res);if(!staffId)return;
  const p=z.object({stocktakeId:z.uuid()}).safeParse(req.params);if(!p.success){res.status(400).json({message:"Invalid stocktake ID"});return;}
  res.status(200).json({stocktake:await approveStocktake(staffId,p.data.stocktakeId)});
}
