import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import {
  getAgentVehicleDocumentUrlForOwner,
  getAgentVehicleDocumentUrlForReviewer,
  uploadAgentVehicleDocumentForOwner,
} from "./agent-vehicle-document.service";

const paramsSchema = z.object({
  vehicleId: z.uuid("Invalid vehicle ID"),
  documentType: z.enum(["registration", "insurance", "roadworthiness"]),
});

function requireDeliveryAgent(req: AuthenticatedRequest): string {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    throw new AppError("Delivery partner authentication required", 401);
  }
  return req.user.id;
}

export async function uploadMyAgentVehicleDocumentController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const deliveryAgentAccountId = requireDeliveryAgent(req);
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const result = await uploadAgentVehicleDocumentForOwner(
    deliveryAgentAccountId,
    parsed.data.vehicleId,
    parsed.data.documentType,
    req.file,
  );
  res.status(201).json({ message: "Vehicle document uploaded securely", ...result });
}

export async function getMyAgentVehicleDocumentController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const deliveryAgentAccountId = requireDeliveryAgent(req);
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const document = await getAgentVehicleDocumentUrlForOwner(
    deliveryAgentAccountId,
    parsed.data.vehicleId,
    parsed.data.documentType,
  );
  res.status(200).json({ message: "Vehicle document access link created", document });
}

function requireStaff(req: AuthenticatedRequest): string {
  if (!req.user || req.user.identityType !== "STAFF") throw new AppError("Staff authentication required", 401);
  return req.user.id;
}

export async function getAgentVehicleDocumentForReviewController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  requireStaff(req);
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const document = await getAgentVehicleDocumentUrlForReviewer(
    parsed.data.vehicleId,
    parsed.data.documentType,
  );
  res.status(200).json({ message: "Vehicle document access link created", document });
}
