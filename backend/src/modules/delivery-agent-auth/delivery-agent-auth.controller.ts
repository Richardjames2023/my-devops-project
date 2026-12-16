import type { Request, Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import {
  loginDeliveryAgent, refreshDeliveryAgentAccessToken, revokeDeliveryAgentRefreshToken,
  getDeliveryAgentAuthProfile,
} from "./delivery-agent-auth.service";
import { createDeliveryTrackingSession, revokeDeliveryTrackingSession } from "./delivery-tracking-session.service";
import {
  DELIVERY_AGENT_REFRESH_COOKIE, setDeliveryAgentRefreshCookie, clearDeliveryAgentRefreshCookie,
} from "./delivery-agent-auth-cookie";

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});
function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
}
export async function login(req: Request, res: Response): Promise<void> {
  noStore(res);
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const session = await loginDeliveryAgent(parsed.data);
  setDeliveryAgentRefreshCookie(res, session.refreshToken);
  const { refreshToken: _refreshToken, ...safeSession } = session;
  res.status(200).json(safeSession);
}
export async function refresh(req: Request, res: Response): Promise<void> {
  noStore(res);
  const token = req.cookies?.[DELIVERY_AGENT_REFRESH_COOKIE];
  if (typeof token !== "string" || !token) {
    clearDeliveryAgentRefreshCookie(res);
    res.status(401).json({ message: "Your delivery partner session has expired. Please sign in again." });
    return;
  }
  try {
    const session = await refreshDeliveryAgentAccessToken(token);
    setDeliveryAgentRefreshCookie(res, session.refreshToken);
    res.status(200).json({ accessToken: session.accessToken });
  } catch (error) {
    clearDeliveryAgentRefreshCookie(res);
    throw error;
  }
}
export async function logout(req: Request, res: Response): Promise<void> {
  noStore(res);
  const token = req.cookies?.[DELIVERY_AGENT_REFRESH_COOKIE];
  if (typeof token === "string" && token) await revokeDeliveryAgentRefreshToken(token);
  clearDeliveryAgentRefreshCookie(res);
  res.status(204).send();
}
export async function me(req: AuthenticatedRequest, res: Response): Promise<void> {
  noStore(res);
  if (!req.user) { res.status(401).json({ message: "Authentication required" }); return; }
  const account = await getDeliveryAgentAuthProfile(req.user.id);
  res.status(200).json({ message: "Delivery partner profile retrieved successfully", account });
}

const trackingSessionSchema = z.object({ deliveryId: z.uuid() });
export async function createTrackingSession(req: AuthenticatedRequest, res: Response): Promise<void> {
  noStore(res);
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const parsed = trackingSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const session = await createDeliveryTrackingSession(req.user.id, parsed.data.deliveryId);
  res.status(201).json({ session });
}
export async function deleteTrackingSession(req: AuthenticatedRequest, res: Response): Promise<void> {
  noStore(res);
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const parsed = z.uuid().safeParse(req.params.sessionId);
  if (!parsed.success) { res.status(400).json({ message: "Invalid tracking session ID" }); return; }
  await revokeDeliveryTrackingSession(req.user.id, parsed.data);
  res.status(204).send();
}
