import type { Request, Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { completeStaffInvitationSchema, exchangeStaffInvitationSchema, staffLoginSchema, staffRefreshSchema, staffForgotPasswordSchema, staffResetPasswordSchema } from "./staff.validation";
import { acceptStaffInvitation, exchangeStaffInvitationToken, getStaffProfile, loginStaff, refreshStaffAccessToken, revokeStaffRefreshToken, requestStaffPasswordReset, resetStaffPassword } from "./staff.service";
import { env } from "../../config/env";
import { STAFF_REFRESH_COOKIE, setStaffRefreshCookie, clearStaffRefreshCookie } from "./staff-refresh-cookie";

const invitationSessionCookie = "staff_invitation_session";
const invitationSessionCookiePath = "/api/v1/staff-auth";

function expectedInvitationOrigin(): string | null {
  const configured = env.STAFF_INVITATION_ACCEPTANCE_URL ??
    (env.APP_BASE_URL ? new URL("/staff/accept-invitation", env.APP_BASE_URL).toString() : undefined);
  if (!configured) return null;
  return new URL(configured).origin;
}

function setInvitationNoStoreHeaders(res: Response): void {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
}

function hasExpectedInvitationOrigin(req: Request): boolean {
  const origin = req.get("origin");
  const expected = expectedInvitationOrigin();
  return Boolean(origin && expected && origin === expected);
}

export async function exchangeInvitation(req: Request, res: Response): Promise<void> {
  setInvitationNoStoreHeaders(res);
  if (!hasExpectedInvitationOrigin(req)) {
    res.status(403).json({ message: "Invitation request is not allowed" });
    return;
  }
  const parsed = exchangeStaffInvitationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid or expired invitation" });
    return;
  }

  const session = await exchangeStaffInvitationToken(parsed.data.token);
  res.cookie(invitationSessionCookie, session.sessionToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.COOKIE_SAME_SITE,
    path: invitationSessionCookiePath,
    expires: session.expiresAt,
  });
  res.status(200).json({
    message: "Invitation verified. Complete staff account setup to continue.",
    expiresAt: session.expiresAt,
    invitation: session.invitation,
  });
}

export async function acceptInvitation(req: Request, res: Response): Promise<void> {
  setInvitationNoStoreHeaders(res);
  if (!hasExpectedInvitationOrigin(req)) {
    res.status(403).json({ message: "Invitation request is not allowed" });
    return;
  }
  const sessionToken = req.cookies?.[invitationSessionCookie];
  if (typeof sessionToken !== "string" || !sessionToken) {
    res.status(400).json({ message: "Invitation session is invalid or expired" });
    return;
  }
  const parsed = completeStaffInvitationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const staff = await acceptStaffInvitation({ ...parsed.data, sessionToken });
  res.clearCookie(invitationSessionCookie, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.COOKIE_SAME_SITE,
    path: invitationSessionCookiePath,
  });
  res.status(201).json({ message: "Staff account activated successfully", staff });
}
export async function login(req: Request, res: Response): Promise<void> {
  const parsed = staffLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const session = await loginStaff(parsed.data, {
    ...(req.ip ? { ipAddress: req.ip } : {}),
    ...(req.get("user-agent") ? { userAgent: req.get("user-agent")! } : {}),
  });
  setStaffRefreshCookie(res, session.refreshToken);
  const { refreshToken: _refreshToken, ...safeSession } = session;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.status(200).json(safeSession);
}
export async function refresh(req: Request, res: Response): Promise<void> {
  const parsed = staffRefreshSchema.safeParse({ refreshToken: req.cookies?.[STAFF_REFRESH_COOKIE] });
  if (!parsed.success) {
    clearStaffRefreshCookie(res);
    res.status(401).json({ message: "Your staff session has expired. Please sign in again." });
    return;
  }
  try {
    const session = await refreshStaffAccessToken(parsed.data);
    setStaffRefreshCookie(res, session.refreshToken);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ accessToken: session.accessToken });
  } catch (error) {
    clearStaffRefreshCookie(res);
    throw error;
  }
}
export async function logout(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[STAFF_REFRESH_COOKIE];
  if (typeof token === "string" && token.length > 0) {
    await revokeStaffRefreshToken(token, {
      ...(req.ip ? { ipAddress: req.ip } : {}),
      ...(req.get("user-agent") ? { userAgent: req.get("user-agent")! } : {}),
    });
  }
  clearStaffRefreshCookie(res);
  res.status(204).send();
}
export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const parsed = staffForgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "A valid work email address is required" });
    return;
  }
  await requestStaffPasswordReset(parsed.data.email);
  res.status(200).json({
    message: "If an eligible staff account exists for this email, password reset instructions will be sent.",
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const parsed = staffResetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  await resetStaffPassword(parsed.data);
  clearStaffRefreshCookie(res);
  res.status(200).json({ message: "Staff password reset successfully. Please sign in with your new password." });
}

export async function me(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) { res.status(401).json({ message: "Authentication required" }); return; }
  const staff = await getStaffProfile(req.user.id);
  res.status(200).json({ message: "Staff profile retrieved successfully", staff });
}
