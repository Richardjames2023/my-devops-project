import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    socialAccount: { findUnique: vi.fn(), create: vi.fn() },
    user: { findUnique: vi.fn() },
    role: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  ensureVerification: vi.fn(),
  googleVerify: vi.fn(),
  hashPassword: vi.fn(),
  generateAccessToken: vi.fn(),
  generateRefreshToken: vi.fn(),
  hashRefreshToken: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({ default: mocks.prisma }));
vi.mock("../src/modules/auth/auth.service", () => ({
  ensureCustomerEmailVerification: mocks.ensureVerification,
}));
vi.mock("../src/config/env", () => ({
  env: {
    GOOGLE_CLIENT_ID: "google-client-id",
    FACEBOOK_APP_ID: "facebook-app-id",
    FACEBOOK_APP_SECRET: "facebook-app-secret",
  },
}));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return mocks.googleVerify(...args);
    }
  },
}));
vi.mock("../src/common/utils/password", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("../src/common/utils/jwt", () => ({ generateAccessToken: mocks.generateAccessToken }));
vi.mock("../src/common/utils/refreshToken", () => ({
  generateRefreshToken: mocks.generateRefreshToken,
  hashRefreshToken: mocks.hashRefreshToken,
}));
vi.mock("../src/config/auth", () => ({ REFRESH_TOKEN_EXPIRES_IN_DAYS: 30 }));

import {
  authenticateWithFacebook,
  authenticateWithGoogle,
  linkFacebookIdentity,
} from "../src/modules/auth/social-auth.service";

const unverifiedCustomer = {
  id: "customer-1",
  email: "ada@example.com",
  emailVerified: false,
  isActive: true,
  userRoles: [{ role: { name: "CUSTOMER" } }],
};

function response(payload: unknown) {
  return { ok: true, json: async () => payload };
}

describe("social authentication email verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hashPassword.mockResolvedValue("hashed-random-password");
    mocks.generateAccessToken.mockReturnValue("access-token");
    mocks.generateRefreshToken.mockReturnValue("refresh-token");
    mocks.hashRefreshToken.mockReturnValue("hashed-refresh-token");
    mocks.ensureVerification.mockResolvedValue(undefined);
    mocks.prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback({
        user: { create: vi.fn().mockResolvedValue({ id: "customer-1" }) },
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a Facebook customer as verification-pending and queues verification", async () => {
    mocks.prisma.socialAccount.findUnique.mockResolvedValue(null);
    mocks.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(unverifiedCustomer);
    mocks.prisma.role.findUnique.mockResolvedValue({ id: "customer-role" });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({
        data: { is_valid: true, app_id: "facebook-app-id", user_id: "facebook-user-1" },
      }))
      .mockResolvedValueOnce(response({
        id: "facebook-user-1",
        email: "ada@example.com",
        first_name: "Ada",
        last_name: "Lovelace",
      })));

    const result = await authenticateWithFacebook("f".repeat(80));

    expect(result).toMatchObject({
      verificationRequired: true,
      email: "ada@example.com",
    });
    expect(result).not.toHaveProperty("accessToken");
    expect(result).not.toHaveProperty("refreshToken");
    expect(mocks.ensureVerification).toHaveBeenCalledWith("customer-1");
  });

  it("does not issue a session when an existing Facebook identity is still unverified", async () => {
    mocks.prisma.socialAccount.findUnique.mockResolvedValue({ userId: "customer-1" });
    mocks.prisma.user.findUnique.mockResolvedValue(unverifiedCustomer);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({
        data: { is_valid: true, app_id: "facebook-app-id", user_id: "facebook-user-1" },
      }))
      .mockResolvedValueOnce(response({
        id: "facebook-user-1",
        email: "ada@example.com",
        first_name: "Ada",
        last_name: "Lovelace",
      })));

    const result = await authenticateWithFacebook("f".repeat(80));

    expect(result).toMatchObject({ verificationRequired: true });
    expect(result).not.toHaveProperty("accessToken");
    expect(mocks.ensureVerification).toHaveBeenCalledWith("customer-1");
  });

  it("rejects Google identities without Google's explicit verified-email claim", async () => {
    mocks.googleVerify.mockResolvedValue({
      getPayload: () => ({
        sub: "google-user-1",
        email: "ada@example.com",
        email_verified: false,
      }),
    });

    await expect(authenticateWithGoogle("g".repeat(100)))
      .rejects.toThrow("Google did not provide a verified email address");
    expect(mocks.prisma.socialAccount.findUnique).not.toHaveBeenCalled();
  });
  it("issues a full session for a Google identity with an explicit verified email", async () => {
    const verifiedCustomer = {
      id: "customer-1",
      email: "ada@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
      phone: null,
      emailVerified: true,
      isActive: true,
      sessionVersion: 0,
      userRoles: [{ role: { name: "CUSTOMER", permissions: [] } }],
    };
    mocks.googleVerify.mockResolvedValue({
      getPayload: () => ({
        sub: "google-user-1",
        email: "ada@example.com",
        email_verified: true,
        given_name: "Ada",
        family_name: "Lovelace",
      }),
    });
    mocks.prisma.socialAccount.findUnique.mockResolvedValue(null);
    mocks.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(verifiedCustomer)
      .mockResolvedValueOnce(verifiedCustomer);
    mocks.prisma.role.findUnique.mockResolvedValue({ id: "customer-role" });
    mocks.prisma.$transaction
      .mockImplementationOnce(async (callback: (tx: unknown) => unknown) =>
        callback({ user: { create: vi.fn().mockResolvedValue({ id: "customer-1" }) } }),
      )
      .mockImplementationOnce(async (callback: (tx: unknown) => unknown) =>
        callback({
          $executeRaw: vi.fn(),
          user: { findUnique: vi.fn().mockResolvedValue({ isActive: true, emailVerified: true, sessionVersion: 0 }) },
          refreshToken: { create: vi.fn() },
        }),
      );

    const result = await authenticateWithGoogle("g".repeat(100));

    expect(result).toMatchObject({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      user: { email: "ada@example.com", emailVerified: true },
    });
    expect(mocks.ensureVerification).not.toHaveBeenCalled();
  });

  it("allows a signed-in customer to link a Facebook identity without trusting its email claim", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({
      id: "customer-1",
      isActive: true,
      userRoles: [{ role: { name: "CUSTOMER" } }],
    });
    mocks.prisma.socialAccount.findUnique.mockResolvedValue({ userId: "customer-1" });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({
        data: { is_valid: true, app_id: "facebook-app-id", user_id: "facebook-user-2" },
      }))
      .mockResolvedValueOnce(response({
        id: "facebook-user-2",
        email: "a-different-facebook-email@example.com",
        first_name: "Ada",
        last_name: "Lovelace",
      })));

    await expect(linkFacebookIdentity("customer-1", "f".repeat(80))).resolves.toBeUndefined();
    expect(mocks.prisma.socialAccount.create).not.toHaveBeenCalled();
  });

  it("rejects linking a Facebook identity already owned by another customer", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({
      id: "customer-1",
      isActive: true,
      userRoles: [{ role: { name: "CUSTOMER" } }],
    });
    mocks.prisma.socialAccount.findUnique.mockResolvedValue({ userId: "another-customer" });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({
        data: { is_valid: true, app_id: "facebook-app-id", user_id: "facebook-user-2" },
      }))
      .mockResolvedValueOnce(response({
        id: "facebook-user-2",
        email: "ada@example.com",
        first_name: "Ada",
        last_name: "Lovelace",
      })));

    await expect(linkFacebookIdentity("customer-1", "f".repeat(80)))
      .rejects.toThrow("This provider identity is already linked to another account");
    expect(mocks.prisma.socialAccount.create).not.toHaveBeenCalled();
  });

});
