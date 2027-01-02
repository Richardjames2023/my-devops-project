import type { Request, Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import { env } from "../../config/env";
import {
  createDeliveryAgentInvitation, listDeliveryAgentInvitations, revokeDeliveryAgentInvitation,
  exchangeDeliveryAgentInvitation, acceptDeliveryAgentInvitation,
} from "./delivery-agent-invitation.service";

const createSchema = z.object({
  email: z.string().trim().email().max(254),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
}).strict();
const exchangeSchema = z.object({ token: z.string().min(32).max(256) });
const acceptSchema = z.object({
  password: z.string().min(12).max(128),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
}).strict();
const cookieName = "delivery_agent_invitation_session";
const cookiePath = "/api/v1/delivery-agent-auth";
function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
}
function expectedOrigin(): string | null {
  const configuredBase = env.STAFF_INVITATION_ACCEPTANCE_URL ?? env.APP_BASE_URL;
  return configuredBase ? new URL(configuredBase).origin : null;
}
function originAllowed(req: Request): boolean {
  const origin = req.get("origin");
  return Boolean(origin && expectedOrigin() && origin === expectedOrigin());
}
export async function createInvitation(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError("Authentication required", 401);
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const result = await createDeliveryAgentInvitation(req.user.id, parsed.data);
  res.status(201).json({ message: "Delivery partner invitation created", ...result });
}
export async function listInvitations(_req: AuthenticatedRequest, res: Response): Promise<void> {
  res.status(200).json({ invitations: await listDeliveryAgentInvitations() });
}
export async function revokeInvitation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = z.object({ invitationId: z.uuid() }).safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ message: "Invalid invitation ID" }); return; }
  if (!req.user) throw new AppError("Authentication required", 401);
  await revokeDeliveryAgentInvitation(req.user.id, parsed.data.invitationId);
  res.status(200).json({ message: "Delivery partner invitation revoked" });
}
export async function exchangeInvitation(req: Request, res: Response): Promise<void> {
  noStore(res);
  if (!originAllowed(req)) { res.status(403).json({ message: "Invitation request is not allowed" }); return; }
  const parsed = exchangeSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "Invalid or expired invitation" }); return; }
  const result = await exchangeDeliveryAgentInvitation(parsed.data.token);
  res.cookie(cookieName, parsed.data.token, {
    httpOnly: true, secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
    sameSite: env.COOKIE_SAME_SITE, path: cookiePath,
    maxAge: env.STAFF_INVITATION_ACCEPTANCE_SESSION_TTL_MINUTES * 60 * 1000,
  });
  res.status(200).json({ message: "Invitation verified. Complete account setup to continue.", ...result });
}
export async function acceptInvitation(req: Request, res: Response): Promise<void> {
  noStore(res);
  if (!originAllowed(req)) { res.status(403).json({ message: "Invitation request is not allowed" }); return; }
  const token = req.cookies?.[cookieName];
  if (typeof token !== "string" || !token) { res.status(400).json({ message: "Invitation session is invalid or expired" }); return; }
  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const account = await acceptDeliveryAgentInvitation({ ...parsed.data, token });
  res.clearCookie(cookieName, {
    httpOnly: true, secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
    sameSite: env.COOKIE_SAME_SITE, path: cookiePath,
  });
  res.status(201).json({ message: "Delivery partner account activated successfully", account });
}
