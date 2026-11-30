import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { env } from "../../config/env";
import { hashPassword } from "../../common/utils/password";
import { generateAccessToken } from "../../common/utils/jwt";
import { generateRefreshToken, hashRefreshToken } from "../../common/utils/refreshToken";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";
import { ensureCustomerEmailVerification } from "./auth.service";

type Provider = "GOOGLE" | "FACEBOOK";
type Profile = { provider: Provider; providerUserId: string; email: string; firstName: string; lastName: string; emailVerified: boolean };
type FacebookDebugResponse = {
  data?: { is_valid?: boolean; app_id?: string; user_id?: string };
};
type FacebookProfileResponse = {
  id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
};

const googleClient = new OAuth2Client();

async function verifyGoogleCredential(credential: string): Promise<Profile> {
  if (!env.GOOGLE_CLIENT_ID) throw new AppError("Google sign-in is not configured", 503);
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new AppError("Invalid Google credential", 401);
  }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new AppError("Google did not provide a verified email address", 401);
  }
  const names = (payload.name ?? "").trim().split(/\s+/);
  return {
    provider: "GOOGLE",
    providerUserId: payload.sub,
    email: payload.email.toLowerCase(),
    firstName: payload.given_name ?? names[0] ?? "Customer",
    lastName: payload.family_name ?? names.slice(1).join(" ") ?? "",
    emailVerified: payload.email_verified === true,
  };
}

async function verifyFacebookCredential(accessToken: string): Promise<Profile> {
  if (!env.FACEBOOK_APP_ID || !env.FACEBOOK_APP_SECRET) {
    throw new AppError("Facebook sign-in is not configured", 503);
  }
  const appToken = `${env.FACEBOOK_APP_ID}|${env.FACEBOOK_APP_SECRET}`;
  const debugUrl = new URL("https://graph.facebook.com/v27.0/debug_token");
  debugUrl.searchParams.set("input_token", accessToken);
  debugUrl.searchParams.set("access_token", appToken);
  let debug: FacebookDebugResponse;
  try {
    const response = await fetch(debugUrl, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Token inspection failed");
    debug = await response.json() as FacebookDebugResponse;
  } catch {
    throw new AppError("Unable to verify Facebook credential", 502);
  }
  const token = debug?.data;
  if (!token?.is_valid || token.app_id !== env.FACEBOOK_APP_ID || typeof token.user_id !== "string") {
    throw new AppError("Invalid Facebook credential", 401);
  }

  const profileUrl = new URL("https://graph.facebook.com/v27.0/me");
  profileUrl.searchParams.set("fields", "id,first_name,last_name,name,email");
  profileUrl.searchParams.set("access_token", accessToken);
  let profile: FacebookProfileResponse;
  try {
    const response = await fetch(profileUrl, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Profile request failed");
    profile = await response.json() as FacebookProfileResponse;
  } catch {
    throw new AppError("Unable to retrieve Facebook profile", 502);
  }
  const email = typeof profile.email === "string" ? profile.email.trim() : "";
  if (profile.id !== token.user_id || !z.string().email().safeParse(email).success) {
    throw new AppError("Facebook must provide an email address to create or access your account", 400);
  }
  const fallbackNames = String(profile.name ?? "").trim().split(/\s+/);
  return {
    provider: "FACEBOOK",
    providerUserId: profile.id,
    email: email.toLowerCase(),
    firstName: profile.first_name ?? fallbackNames[0] ?? "Customer",
    lastName: profile.last_name ?? fallbackNames.slice(1).join(" "),
    // Meta's email field is returned only when the email permission is granted.
    emailVerified: false,
  };
}

async function issueCustomerSession(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  if (!user || !user.isActive) throw new AppError("Account is inactive or unavailable", 403);
  if (!user.emailVerified) throw new AppError("Please verify your email address before logging in", 403);
  const roles = user.userRoles.map(({ role }) => role.name);
  if (!roles.includes("CUSTOMER")) throw new AppError("This identity is not a customer account", 403);
  const permissions = [...new Set(user.userRoles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.name)))];
  const accessToken = generateAccessToken({ sub: user.id, identityType: "CUSTOMER", sessionVersion: user.sessionVersion, roles, permissions });
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}::text, 0))`;
    const current = await tx.user.findUnique({ where: { id: user.id }, select: { isActive: true, emailVerified: true, sessionVersion: true } });
    if (!current?.isActive) throw new AppError("Account is inactive", 403);
    if (!current.emailVerified) throw new AppError("Please verify your email address before logging in", 403);
    if (current.sessionVersion !== user.sessionVersion) throw new AppError("Account security state changed. Please try again.", 401);
    await tx.refreshToken.create({ data: { userId: user.id, familyId: crypto.randomUUID(), tokenHash: hashRefreshToken(refreshToken), expiresAt } });
  });
  return {
    accessToken,
    refreshToken,
    user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, phone: user.phone, emailVerified: user.emailVerified, roles, permissions },
  };
}

export async function authenticateWithGoogle(credential: string) {
  return authenticateProvider(await verifyGoogleCredential(credential));
}

export async function authenticateWithFacebook(accessToken: string) {
  return authenticateProvider(await verifyFacebookCredential(accessToken));
}

async function completeProviderAuthentication(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      isActive: true,
      userRoles: { select: { role: { select: { name: true } } } },
    },
  });
  if (!user || !user.isActive) throw new AppError("Account is inactive or unavailable", 403);
  if (!user.userRoles.some(({ role }) => role.name === "CUSTOMER")) {
    throw new AppError("This identity is not a customer account", 403);
  }
  if (!user.emailVerified) {
    await ensureCustomerEmailVerification(user.id);
    return {
      verificationRequired: true as const,
      email: user.email,
      message: "Your account has been created. Please check your email for a verification link before signing in.",
    };
  }
  return issueCustomerSession(user.id);
}

async function authenticateProvider(profile: Profile) {
  const existingIdentity = await prisma.socialAccount.findUnique({
    where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
    select: { userId: true },
  });
  if (existingIdentity) return completeProviderAuthentication(existingIdentity.userId);

  const existingEmail = await prisma.user.findUnique({ where: { email: profile.email }, select: { id: true } });
  if (existingEmail) {
    throw new AppError("An account already exists with this email. Sign in using your existing method. For security, social sign-in will not merge accounts automatically.", 409);
  }
  const role = await prisma.role.findUnique({ where: { name: "CUSTOMER" }, select: { id: true } });
  if (!role) throw new AppError("Customer role is not configured", 500, false);
  const randomPassword = crypto.randomBytes(48).toString("base64url");
  const passwordHash = await hashPassword(randomPassword);
  let userId: string;
  try {
    const user = await prisma.$transaction(async (tx) => tx.user.create({
      data: {
        email: profile.email,
        passwordHash,
        firstName: profile.firstName || "Customer",
        lastName: profile.lastName || "",
        emailVerified: profile.emailVerified,
        userRoles: { create: { roleId: role.id } },
        socialAccounts: { create: { provider: profile.provider, providerUserId: profile.providerUserId } },
      },
      select: { id: true },
    }));
    userId = user.id;
  } catch (error) {
    const racedIdentity = await prisma.socialAccount.findUnique({
      where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
      select: { userId: true },
    });
    if (racedIdentity) return completeProviderAuthentication(racedIdentity.userId);
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new AppError("An account already exists with this email. Sign in using your existing method; social identities are not merged automatically.", 409);
    }
    throw error;
  }
  return completeProviderAuthentication(userId);
}

export async function linkGoogleIdentity(userId: string, credential: string): Promise<void> {
  await linkProviderIdentity(userId, await verifyGoogleCredential(credential));
}

export async function linkFacebookIdentity(userId: string, accessToken: string): Promise<void> {
  await linkProviderIdentity(userId, await verifyFacebookCredential(accessToken));
}

async function linkProviderIdentity(userId: string, profile: Profile): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, isActive: true, userRoles: { select: { role: { select: { name: true } } } } },
  });
  if (!user?.isActive || !user.userRoles.some(({ role }) => role.name === "CUSTOMER")) {
    throw new AppError("Customer account is unavailable", 401);
  }

  // Linking requires an authenticated customer session and proof of control
  // of the provider identity. Facebook's email claim is not an ownership proof.
  const existing = await prisma.socialAccount.findUnique({
    where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
    select: { userId: true },
  });
  if (existing) {
    if (existing.userId === userId) return;
    throw new AppError("This provider identity is already linked to another account", 409);
  }

  try {
    await prisma.socialAccount.create({
      data: { userId, provider: profile.provider, providerUserId: profile.providerUserId },
    });
  } catch (error) {
    const raced = await prisma.socialAccount.findUnique({
      where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
      select: { userId: true },
    });
    if (raced?.userId === userId) return;
    if (raced || (typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) {
      throw new AppError("This provider identity is already linked to another account", 409);
    }
    throw error;
  }
}
