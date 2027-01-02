import type { NextFunction, Response } from "express";
import { AppError } from "../../common/errors/AppError";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { authenticateDeliveryTrackingToken } from "../delivery-agent-auth/delivery-tracking-session.service";

export type DeliveryTrackingRequest = AuthenticatedRequest & {
  deliveryTrackingSessionId?: string;
};

export async function requireDeliveryTrackingToken(
  req: DeliveryTrackingRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const tokenHeader = req.headers["x-delivery-tracking-token"];
    const authorization = req.headers.authorization;
    if (authorization || Array.isArray(tokenHeader) || typeof tokenHeader !== "string" ||
        !/^[A-Za-z0-9_-]{40,}$/.test(tokenHeader)) {
      throw new AppError("A valid delivery tracking credential is required", 401);
    }

    const deliveryId = req.params.deliveryId;
    if (typeof deliveryId !== "string") throw new AppError("Invalid delivery ID", 400);

    const session = await authenticateDeliveryTrackingToken(tokenHeader, deliveryId);
    req.user = {
      id: session.accountId,
      identityType: "DELIVERY_AGENT",
      roles: ["DELIVERY_AGENT"],
      permissions: [],
      sessionVersion: session.sessionVersion,
    };
    req.deliveryTrackingSessionId = session.id;
    next();
  } catch (error) {
    next(error);
  }
}
