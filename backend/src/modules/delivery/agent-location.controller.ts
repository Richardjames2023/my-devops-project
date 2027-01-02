import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import { agentLocationUpdateSchema } from "./agent-location.validation";
import { recordAgentDeliveryLocation } from "./agent-location.service";

const deliveryIdSchema = z.uuid("Invalid delivery ID");

export async function recordMyDeliveryLocationController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const deliveryId = deliveryIdSchema.safeParse(req.params.deliveryId);
  const body = agentLocationUpdateSchema.safeParse(req.body);

  if (!deliveryId.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!deliveryId.success ? { deliveryId: ["Invalid delivery ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }

  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    throw new AppError("Delivery partner authentication required", 401);
  }

  const trackingSessionId = (req as AuthenticatedRequest & { deliveryTrackingSessionId?: string }).deliveryTrackingSessionId;
  const result = await recordAgentDeliveryLocation(
    deliveryId.data,
    req.user.id,
    body.data,
    trackingSessionId,
  );

  res.status(201).json({
    message: "Delivery location recorded successfully",
    ...result,
  });
}
