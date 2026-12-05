import type { Request, Response } from "express";
import { googleCredentialSchema, facebookAccessTokenSchema } from "./social-auth.validation";
import { authenticateWithFacebook, authenticateWithGoogle, linkFacebookIdentity, linkGoogleIdentity } from "./social-auth.service";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { mergeGuestCartIntoUserCart } from "../cart/cart.service";
import { GUEST_SESSION_COOKIE, clearGuestSessionCookie } from "../guest-session/guest-session.cookie";
import { getValidGuestSession, revokeGuestSession } from "../guest-session/guest-session.service";
import { setCustomerRefreshCookie } from "./customer-refresh-cookie";


async function mergeGuestCart(req: Request, res: Response, userId: string) {
  const token = req.cookies?.[GUEST_SESSION_COOKIE];
  if (typeof token !== "string" || !token) return;
  const session = await getValidGuestSession(token);
  if (!session) { clearGuestSessionCookie(res); return; }
  await mergeGuestCartIntoUserCart(userId, session.id);
  await revokeGuestSession(token);
  clearGuestSessionCookie(res);
}

export async function googleSignIn(req: Request, res: Response): Promise<void> {
  const parsed = googleCredentialSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "A valid Google credential is required" }); return; }
  const result = await authenticateWithGoogle(parsed.data.credential);
  if ("verificationRequired" in result) {
    res.status(202).json(result);
    return;
  }

  await mergeGuestCart(req, res, result.user.id);
  setCustomerRefreshCookie(res, result.refreshToken);
  const { refreshToken: _refreshToken, ...session } = result;
  res.status(200).json(session);
}

export async function facebookSignIn(req: Request, res: Response): Promise<void> {
  const parsed = facebookAccessTokenSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "A valid Facebook access token is required" }); return; }
  const result = await authenticateWithFacebook(parsed.data.accessToken);
  if ("verificationRequired" in result) {
    res.status(202).json(result);
    return;
  }

  await mergeGuestCart(req, res, result.user.id);
  setCustomerRefreshCookie(res, result.refreshToken);
  const { refreshToken: _refreshToken, ...session } = result;
  res.status(200).json(session);
}

export async function linkGoogle(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = googleCredentialSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "A valid Google credential is required" }); return; }
  if (!req.user) { res.status(401).json({ message: "Authentication required" }); return; }
  await linkGoogleIdentity(req.user.id, parsed.data.credential);
  res.status(200).json({ message: "Google account linked successfully" });
}

export async function linkFacebook(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = facebookAccessTokenSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "A valid Facebook access token is required" }); return; }
  if (!req.user) { res.status(401).json({ message: "Authentication required" }); return; }
  await linkFacebookIdentity(req.user.id, parsed.data.accessToken);
  res.status(200).json({ message: "Facebook account linked successfully" });
}
