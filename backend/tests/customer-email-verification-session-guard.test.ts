import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findUnique: vi.fn() },
  },
  hashRefreshToken: vi.fn(),
  generateAccessToken: vi.fn(),
  generateRefreshToken: vi.fn(),
  verifyPassword: vi.fn(),
  hashPassword: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({ default: mocks.prisma }));
vi.mock("../src/common/utils/refreshToken", () => ({
  hashRefreshToken: mocks.hashRefreshToken,
  generateAccessToken: mocks.generateAccessToken,
  generateRefreshToken: mocks.generateRefreshToken,
}));
vi.mock("../src/common/utils/jwt", () => ({ generateAccessToken: mocks.generateAccessToken }));
vi.mock("../src/common/utils/password", () => ({
  hashPassword: mocks.hashPassword,
  verifyPassword: mocks.verifyPassword,
}));

vi.mock("../src/config/auth", () => ({
  REFRESH_TOKEN_EXPIRES_IN_DAYS: 30,
}));

import {
  ensureCustomerEmailVerification,
  refreshAccessToken,
} from "../src/modules/auth/auth.service";

describe("customer email verification session guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hashRefreshToken.mockReturnValue("hashed-token");
  });

  it("does not replace an existing unexpired verification link during social sign-in retries", async () => {
    const tx = {
      $executeRaw: vi.fn(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          email: "ada@example.com",
          firstName: "Ada",
          emailVerified: false,
          isActive: true,
        }),
      },
      customerEmailVerificationToken: {
        findFirst: vi.fn().mockResolvedValue({ id: "active-token" }),
        create: vi.fn(),
      },
      notificationEmailDelivery: { create: vi.fn() },
    };
    mocks.prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback(tx),
    );

    await ensureCustomerEmailVerification("customer-1");

    expect(tx.customerEmailVerificationToken.create).not.toHaveBeenCalled();
    expect(tx.notificationEmailDelivery.create).not.toHaveBeenCalled();
  });

  it("queues a verification token and email when no usable link exists", async () => {
    const tx = {
      $executeRaw: vi.fn(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          email: "ada@example.com",
          firstName: "Ada",
          emailVerified: false,
          isActive: true,
        }),
      },
      customerEmailVerificationToken: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
      notificationEmailDelivery: { create: vi.fn() },
    };
    mocks.prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback(tx),
    );

    await ensureCustomerEmailVerification("customer-1");

    expect(tx.customerEmailVerificationToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "customer-1",
          tokenHash: "hashed-token",
          expiresAt: expect.any(Date),
        }),
      }),
    );
    expect(tx.notificationEmailDelivery.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientEmail: "ada@example.com",
          templateKey: "customer.email-verification",
        }),
      }),
    );
  });

  it("rejects refresh-token rotation for an unverified social account", async () => {
    mocks.prisma.refreshToken.findUnique.mockResolvedValue({
      id: "refresh-token-id",
      userId: "customer-1",
      familyId: "family-1",
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        isActive: true,
        emailVerified: false,
        sessionVersion: 0,
      },
    });

    await expect(refreshAccessToken({ refreshToken: "refresh-token" }))
      .rejects.toThrow("Please verify your email address before logging in");
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});
