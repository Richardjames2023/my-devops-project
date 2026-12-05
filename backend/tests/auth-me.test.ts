import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({
  default: { user: { findUnique: mocks.findUser } },
}));

import app from "../src/app.ts";
import { JWT_ACCESS_SECRET } from "../src/config/auth";

const customerId = "1637392b-bf90-4ffc-a9ab-02bb0cb96c93";
const customerToken = jwt.sign(
  { identityType: "CUSTOMER", roles: ["CUSTOMER"], permissions: [], sessionVersion: 0 },
  JWT_ACCESS_SECRET,
  { subject: customerId, expiresIn: "5m" },
);

describe("customer profile response", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findUser.mockResolvedValue({
      id: customerId,
      email: "customer@example.com",
      firstName: "Test",
      lastName: "Customer",
      phone: null,
      emailVerified: true,
      isActive: true,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      sessionVersion: 0,
      userRoles: [{ role: { name: "CUSTOMER" } }],
    });
  });

  it("returns the authenticated customer's profile without roles or permissions", async () => {
    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${customerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      id: customerId,
      email: "customer@example.com",
      firstName: "Test",
      lastName: "Customer",
      emailVerified: true,
    });
    expect(response.body.user).not.toHaveProperty("roles");
    expect(response.body.user).not.toHaveProperty("permissions");
    expect(response.body.user).not.toHaveProperty("isActive");
    expect(mocks.findUser).toHaveBeenCalledTimes(2);
  });

  it("masks the customer's phone number while preserving the international prefix and last four digits", async () => {
    mocks.findUser.mockResolvedValue({
      id: customerId,
      email: "customer@example.com",
      firstName: "Test",
      lastName: "Customer",
      phone: "+2348108790093",
      emailVerified: true,
      isActive: true,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      sessionVersion: 0,
      userRoles: [{ role: { name: "CUSTOMER" } }],
    });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${customerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.user.phone).toBe("+234******0093");
    expect(response.body.user.phone).not.toBe("+2348108790093");
  });

  it("requires authentication", async () => {
    const response = await request(app).get("/api/v1/auth/me");
    expect(response.status).toBe(401);
  });
});
