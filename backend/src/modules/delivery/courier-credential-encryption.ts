import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../../config/env";

export interface EncryptedCourierCredentialEnvelope {
  version: 1;
  algorithm: "aes-256-gcm";
  keyId: string;
  nonce: string;
  authTag: string;
  ciphertext: string;
}

function getKeyring(): { activeKeyId: string; keys: Record<string, Buffer> } {
  const raw = env.COURIER_CREDENTIAL_ENCRYPTION_KEYRING;
  if (!raw) throw new Error("Courier credential encryption keyring is not configured");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Courier credential encryption keyring must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Courier credential encryption keyring must be an object");
  }

  const keys: Record<string, Buffer> = {};
  for (const [id, encoded] of Object.entries(parsed)) {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(id) || typeof encoded !== "string" ||
        !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
      throw new Error("Courier credential encryption keyring contains an invalid key");
    }
    const key = Buffer.from(encoded, "base64");
    if (key.length !== 32 || key.toString("base64") !== encoded) {
      throw new Error("Courier credential encryption keys must be canonical base64-encoded 32-byte values");
    }
    keys[id] = key;
  }

  const activeKeyId = env.COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID;
  if (!keys[activeKeyId]) {
    throw new Error("Active courier credential encryption key is not present in the keyring");
  }
  return { activeKeyId, keys };
}

export function encryptCourierCredentials(
  credentials: Record<string, string>,
): EncryptedCourierCredentialEnvelope {
  if (Object.keys(credentials).length === 0) throw new Error("Courier credentials cannot be empty");
  const keyring = getKeyring();
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyring.keys[keyring.activeKeyId]!, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(credentials), "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    algorithm: "aes-256-gcm",
    keyId: keyring.activeKeyId,
    nonce: nonce.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptCourierCredentials(
  envelope: EncryptedCourierCredentialEnvelope,
): Record<string, string> {
  const keyring = getKeyring();
  if (!envelope || envelope.version !== 1 || envelope.algorithm !== "aes-256-gcm" ||
      typeof envelope.keyId !== "string" || typeof envelope.nonce !== "string" ||
      typeof envelope.authTag !== "string" || typeof envelope.ciphertext !== "string") {
    throw new Error("Unsupported courier credential encryption envelope");
  }
  const key = keyring.keys[envelope.keyId];
  if (!key) throw new Error("Courier credential encryption key is unavailable");

  const nonce = Buffer.from(envelope.nonce, "base64");
  const authTag = Buffer.from(envelope.authTag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  if (nonce.length !== 12 || authTag.length !== 16 || ciphertext.length === 0 ||
      nonce.toString("base64") !== envelope.nonce ||
      authTag.toString("base64") !== envelope.authTag ||
      ciphertext.toString("base64") !== envelope.ciphertext) {
    throw new Error("Malformed courier credential encryption envelope");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAuthTag(authTag);
  const decoded: unknown = JSON.parse(Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8"));
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded) ||
      Object.values(decoded).some((value) => typeof value !== "string")) {
    throw new Error("Decrypted courier credentials have an invalid shape");
  }
  return decoded as Record<string, string>;
}
