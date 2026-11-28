import type { Request, Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { isValidGuestOrderAccessToken } from "../orders/guest-order-access";
import { getReturnEligibility } from "./return-eligibility.service";

const orderParamsSchema = z.object({
  orderId: z.uuid("Invalid order ID"),
});

export async function getMineEligibility(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  const params = orderParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(params.error).fieldErrors,
    });
    return;
  }
  const eligibility = await getReturnEligibility(params.data.orderId, {
    userId: req.user.id,
  });
  res.status(200).json({
    message: "Return eligibility retrieved successfully",
    ...eligibility,
  });
}

export async function getGuestEligibility(
  req: Request,
  res: Response,
): Promise<void> {
  const params = orderParamsSchema.safeParse(req.params);
  const token = req.get("x-guest-order-token");
  if (!params.success || !isValidGuestOrderAccessToken(token)) {
    res.status(404).json({ message: "Order not found" });
    return;
  }
  const eligibility = await getReturnEligibility(params.data.orderId, {
    guestAccessToken: token,
  });
  res.status(200).json({
    message: "Guest return eligibility retrieved successfully",
    ...eligibility,
  });
}
