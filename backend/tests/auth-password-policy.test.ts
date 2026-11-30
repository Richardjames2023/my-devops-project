import { describe, expect, it } from "vitest";
import { registerSchema, resetPasswordSchema } from "../src/modules/auth/auth.validation";

const validRegistration = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ADA@example.com",
  password: "password8",
};

describe("customer password policy", () => {
  it("accepts the chosen 8-character registration minimum", () => {
    expect(registerSchema.safeParse(validRegistration).success).toBe(true);
  });

  it("rejects registration passwords shorter than 8 characters", () => {
    expect(registerSchema.safeParse({ ...validRegistration, password: "short7" }).success).toBe(false);
  });

  it("accepts a 128-character registration password", () => {
    expect(registerSchema.safeParse({ ...validRegistration, password: "a".repeat(128) }).success).toBe(true);
  });

  it("rejects registration passwords longer than 128 characters", () => {
    expect(registerSchema.safeParse({ ...validRegistration, password: "a".repeat(129) }).success).toBe(false);
  });

  it("keeps password reset aligned with the 8–128 character policy", () => {
    expect(resetPasswordSchema.safeParse({ token: "t".repeat(32), newPassword: "password8" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: "t".repeat(32), newPassword: "short7" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ token: "t".repeat(32), newPassword: "a".repeat(128) }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: "t".repeat(32), newPassword: "a".repeat(129) }).success).toBe(false);
  });
});
