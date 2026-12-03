import type { Request, Response } from "express";
import { z } from "zod";

import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  resendVerificationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "./auth.validation";

import { registerUser, loginUser, refreshAccessToken, revokeCustomerRefreshToken, verifyCustomerEmail, resendCustomerEmailVerification, requestCustomerPasswordReset, resetCustomerPassword } from "./auth.service";

import { mergeGuestCartIntoUserCart } from "../cart/cart.service";

import {
  GUEST_SESSION_COOKIE,
  clearGuestSessionCookie,
} from "../guest-session/guest-session.cookie";

import {
  getValidGuestSession,
  revokeGuestSession,
} from "../guest-session/guest-session.service";
import prisma from "../../infrastructure/prisma/client";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { verifyCustomerRegistrationTurnstile } from "../security/turnstile.service";
import { CUSTOMER_REFRESH_COOKIE, setCustomerRefreshCookie, clearCustomerRefreshCookie } from "./customer-refresh-cookie";

function maskPhoneNumber(phone: string | null): string | null {
  if (!phone) {
    return phone;
  }

  // Keep the international prefix and final four digits visible for recognition.
  if (phone.length <= 8) {
    return "*".repeat(phone.length);
  }

  return `${phone.slice(0, 4)}${"*".repeat(phone.length - 8)}${phone.slice(-4)}`;
}

async function mergeGuestCartIfPresent(
  req: Request,
  res: Response,
  userId: string,
): Promise<void> {
  const guestToken = req.cookies?.[GUEST_SESSION_COOKIE];

  if (typeof guestToken !== "string" || !guestToken) {
    return;
  }

  const guestSession = await getValidGuestSession(guestToken);

  if (!guestSession) {
    clearGuestSessionCookie(res);
    return;
  }

  await mergeGuestCartIntoUserCart(userId, guestSession.id);
  await revokeGuestSession(guestToken);
  clearGuestSessionCookie(res);
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = registerSchema.safeParse(req.body);

  if (!result.success) {
    const { fieldErrors } = z.flattenError(result.error);
    res.status(400).json({ message: "Validation failed", errors: fieldErrors });
    return;
  }

  // A filled honeypot is treated as automated abuse. Never create an account.
  const body = req.body && typeof req.body === "object"
    ? (req.body as Record<string, unknown>)
    : {};
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    res.status(400).json({ message: "Unable to complete registration. Please try again." });
    return;
  }

  const token = body.turnstileToken;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    res.status(400).json({ message: "Please complete the security check." });
    return;
  }

  await verifyCustomerRegistrationTurnstile(token, req.ip);
  const user = await registerUser(result.data);

  res.status(201).json({
    message: "Account created. Please check your email for a verification link before logging in.",
    user,
  });
}

export async function resendVerificationEmail(req: Request, res: Response): Promise<void> {
  const parsed = resendVerificationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "A valid email address is required" });
    return;
  }
  await resendCustomerEmailVerification(parsed.data.email);
  res.status(200).json({ message: "If an unverified account exists for this email, a verification link will be sent." });
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const parsed = z.object({ token: z.string().min(32).max(256) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "A valid verification token is required" });
    return;
  }
  await verifyCustomerEmail(parsed.data.token);
  res.status(200).json({ message: "Email address verified successfully. You can now log in." });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "A valid email address is required" });
    return;
  }

  await requestCustomerPasswordReset(parsed.data.email);
  res.status(200).json({
    message: "If an eligible account exists for this email, password reset instructions will be sent.",
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  await resetCustomerPassword(parsed.data);
  res.status(200).json({ message: "Password reset successfully. Please log in with your new password." });
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = loginSchema.safeParse(req.body);

  if (!result.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const resultData = await loginUser(result.data);
  await mergeGuestCartIfPresent(req, res, resultData.user.id);
  setCustomerRefreshCookie(res, resultData.refreshToken);
  const { refreshToken: _refreshToken, ...session } = resultData;
  res.status(200).json(session);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const refreshToken = req.cookies?.[CUSTOMER_REFRESH_COOKIE] ??
    (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
  const result = refreshTokenSchema.safeParse({ refreshToken });

  if (!result.success) {
    clearCustomerRefreshCookie(res);
    res.status(401).json({ message: "Your session has expired. Please sign in again." });
    return;
  }

  try {
    const resultData = await refreshAccessToken(result.data);
    setCustomerRefreshCookie(res, resultData.refreshToken);
    res.status(200).json({ accessToken: resultData.accessToken });
  } catch (error) {
    clearCustomerRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[CUSTOMER_REFRESH_COOKIE];
  if (typeof token === "string" && token.length > 0) {
    await revokeCustomerRefreshToken(token);
  }
  clearCustomerRefreshCookie(res);
  res.status(204).send();
}

export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      emailVerified: true,
      isActive: true,
      createdAt: true,
    },
  });

  if (!user || !user.isActive) {
    res.status(401).json({ message: "Authenticated user is unavailable" });
    return;
  }

  // Roles and permissions remain server-side authorization data. The customer
  // profile endpoint returns only fields needed to render the account UI.
  const { isActive: _isActive, ...profile } = user;
  res.status(200).json({
    message: "Profile retrieved successfully",
    user: { ...profile, phone: maskPhoneNumber(profile.phone) },
  });
}
