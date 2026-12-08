import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

const keyV1 = randomBytes(32).toString("base64");
const keyV2 = randomBytes(32).toString("base64");

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/shop_db_test";
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3000";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "test-jwt-secret-that-is-at-least-32-characters";
process.env.COURIER_CREDENTIAL_ENCRYPTION_KEYRING = JSON.stringify({ v1: keyV1, v2: keyV2 });
process.env.COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID = "v2";

const { encryptCourierCredentials, decryptCourierCredentials } = await import(
  "../src/modules/delivery/courier-credential-encryption"
);

describe("courier credential encryption", () => {
  it("encrypts credentials at rest and decrypts them with the configured keyring", () => {
    const credentials = {
      apiKey: "provider-api-key-secret",
      apiSecret: "provider-api-secret",
    };
    const envelope = encryptCourierCredentials(credentials);

    expect(envelope.keyId).toBe("v2");
    expect(JSON.stringify(envelope)).not.toContain(credentials.apiKey);
    expect(JSON.stringify(envelope)).not.toContain(credentials.apiSecret);
    expect(decryptCourierCredentials(envelope)).toEqual(credentials);
  });

  it("decrypts older envelopes during key rotation", () => {
    process.env.COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID = "v1";
    const oldEnvelope = encryptCourierCredentials({ apiKey: "old-provider-key" });
    process.env.COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID = "v2";

    expect(decryptCourierCredentials(oldEnvelope)).toEqual({ apiKey: "old-provider-key" });
  });

  it("rejects tampered ciphertext and unknown key IDs", () => {
    const envelope = encryptCourierCredentials({ apiKey: "provider-key" });
    expect(() => decryptCourierCredentials({
      ...envelope,
      authTag: Buffer.alloc(16).toString("base64"),
    })).toThrow();
    expect(() => decryptCourierCredentials({
      ...envelope,
      keyId: "missing-key",
    })).toThrow("Courier credential encryption key is unavailable");
  });
});
