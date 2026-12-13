import "dotenv/config";
import { z } from "zod";
import { isHttpOrHttpsUrl, isSecureProductionEmailUrl, isValidStaffInvitationAcceptanceUrl } from "./url-validation";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  TURNSTILE_SECRET_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1, "TURNSTILE_SECRET_KEY cannot be empty").optional(),
  ),
  TURNSTILE_EXPECTED_HOSTNAMES: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1).optional(),
  ),

  CORS_ORIGIN: z.string().min(1, "CORS_ORIGIN is required"),

  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),

  COUPON_CUSTOMER_HASH_SECRET: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(32, "COUPON_CUSTOMER_HASH_SECRET must be at least 32 characters").optional(),
  ),

  PAYSTACK_SECRET_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1, "PAYSTACK_SECRET_KEY cannot be empty").optional(),
  ),
  PAYSTACK_CALLBACK_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url("PAYSTACK_CALLBACK_URL must be a valid URL").optional(),
  ),

  CHAT_AI_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),

  CHAT_AI_KNOWLEDGE_BASE_APPROVED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),

  CHAT_AI_PROVIDER: z
    .enum(["gemini", "groq"])
    .default("gemini"),

  GEMINI_API_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1, "GEMINI_API_KEY cannot be empty").optional(),
  ),

  GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),

  GROQ_API_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1, "GROQ_API_KEY cannot be empty").optional(),
  ),

  GROQ_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),

  CHAT_AI_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(60_000)
    .default(15_000),

  CHAT_AI_MAX_HISTORY_MESSAGES: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .default(12),

  CHAT_AI_MAX_OUTPUT_TOKENS: z.coerce
    .number()
    .int()
    .min(64)
    .max(2_048)
    .default(512),

  CHAT_AI_INPUT_USD_PER_MILLION_TOKENS: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.coerce.number().finite().positive().optional(),
  ),

  CHAT_AI_OUTPUT_USD_PER_MILLION_TOKENS: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.coerce.number().finite().positive().optional(),
  ),

  CHAT_AI_PRICING_VERSION: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().trim().min(1).max(100).optional(),
  ),

  R2_ACCOUNT_ID: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  R2_ACCESS_KEY_ID: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  R2_SECRET_ACCESS_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  R2_BUCKET_NAME: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),

  CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),

  COOKIE_SAME_SITE: z
    .enum(["lax", "strict", "none"])
    .default("lax"),

  EMAIL_DELIVERY_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  RESEND_WEBHOOK_SECRET: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  COURIER_WEBHOOK_SECRETS: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  COURIER_CREDENTIAL_ENCRYPTION_KEYRING: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID: z.string().min(1).default("v1"),
  RESEND_API_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  EMAIL_FROM: z.preprocess((value) => value === "" ? undefined : value, z.string().min(3).refine((value) => {
    const normalized = value.trim();
    const match = normalized.match(/<([^<>]+)>$/);
    const address = match?.[1] ?? normalized;
    return z.string().email().safeParse(address.trim()).success;
  }).optional()),
  APP_BASE_URL: z.preprocess((value) => value === "" ? undefined : value, z.string().url().optional()),
  STAFF_INVITATION_ENCRYPTION_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().optional(),
  ),
  STAFF_INVITATION_ENCRYPTION_KEYRING: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().optional(),
  ),
  STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID: z.string().min(1).default("v1"),
  STAFF_INVITATION_ACCEPTANCE_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional(),
  ),
  STAFF_PASSWORD_RESET_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional(),
  ),
  STAFF_INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(48),
  STAFF_INVITATION_ACCEPTANCE_SESSION_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(30),
  GOOGLE_CLIENT_ID: z.string().optional(),
  FACEBOOK_APP_ID: z.string().optional(),
  FACEBOOK_APP_SECRET: z.string().optional(),
}).superRefine((value, context) => {
  const hasInputRate = value.CHAT_AI_INPUT_USD_PER_MILLION_TOKENS !== undefined;
  const hasOutputRate = value.CHAT_AI_OUTPUT_USD_PER_MILLION_TOKENS !== undefined;
  if (hasInputRate !== hasOutputRate || ((hasInputRate || hasOutputRate) && !value.CHAT_AI_PRICING_VERSION)) {
    context.addIssue({
      code: "custom",
      path: ["CHAT_AI_PRICING_VERSION"],
      message: "Configure both chat AI token rates and a pricing version together",
    });
  }

  const r2Values = [value.R2_ACCOUNT_ID, value.R2_ACCESS_KEY_ID, value.R2_SECRET_ACCESS_KEY, value.R2_BUCKET_NAME];
  if (r2Values.some(Boolean) && !r2Values.every(Boolean)) {
    context.addIssue({
      code: "custom",
      path: ["R2_BUCKET_NAME"],
      message: "Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME together",
    });
  }

  if (value.NODE_ENV === "production" && !value.EMAIL_DELIVERY_ENABLED) {
    context.addIssue({
      code: "custom",
      path: ["EMAIL_DELIVERY_ENABLED"],
      message: "EMAIL_DELIVERY_ENABLED must be true in production because customer email verification is required",
    });
  }

  if (value.NODE_ENV === "production" && !value.COUPON_CUSTOMER_HASH_SECRET) {
    context.addIssue({
      code: "custom",
      path: ["COUPON_CUSTOMER_HASH_SECRET"],
      message: "COUPON_CUSTOMER_HASH_SECRET is required in production",
    });
  }

  if (value.NODE_ENV === "production" && !value.TURNSTILE_SECRET_KEY) {
    context.addIssue({
      code: "custom",
      path: ["TURNSTILE_SECRET_KEY"],
      message: "TURNSTILE_SECRET_KEY is required in production to protect customer registration",
    });
  }

  if (value.NODE_ENV === "production" && !value.TURNSTILE_EXPECTED_HOSTNAMES) {
    context.addIssue({
      code: "custom",
      path: ["TURNSTILE_EXPECTED_HOSTNAMES"],
      message: "TURNSTILE_EXPECTED_HOSTNAMES is required in production",
    });
  }

  if (value.NODE_ENV === "production" && !value.PAYSTACK_SECRET_KEY) {
    context.addIssue({
      code: "custom",
      path: ["PAYSTACK_SECRET_KEY"],
      message: "PAYSTACK_SECRET_KEY is required in production",
    });
  }

  if (value.COURIER_CREDENTIAL_ENCRYPTION_KEYRING) {
    let courierKeys: Record<string, string> = {};
    try {
      const parsed: unknown = JSON.parse(value.COURIER_CREDENTIAL_ENCRYPTION_KEYRING);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid keyring");
      courierKeys = parsed as Record<string, string>;
      for (const [id, key] of Object.entries(courierKeys)) {
        const decoded = typeof key === "string" && /^[A-Za-z0-9+/]{43}=$/.test(key)
          ? Buffer.from(key, "base64")
          : Buffer.alloc(0);
        if (!/^[A-Za-z0-9._-]{1,64}$/.test(id) || decoded.length !== 32 || decoded.toString("base64") !== key) {
          throw new Error("invalid key");
        }
      }
    } catch {
      context.addIssue({
        code: "custom",
        path: ["COURIER_CREDENTIAL_ENCRYPTION_KEYRING"],
        message: "COURIER_CREDENTIAL_ENCRYPTION_KEYRING must map key IDs to canonical base64-encoded 32-byte keys",
      });
    }
    if (!courierKeys[value.COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID]) {
      context.addIssue({
        code: "custom",
        path: ["COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID"],
        message: "The active courier credential encryption key ID must exist in the configured keyring",
      });
    }
  }

  if (value.EMAIL_DELIVERY_ENABLED && !value.RESEND_API_KEY) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_API_KEY"],
      message: "RESEND_API_KEY is required when email delivery is enabled",
    });
  }
  if (value.EMAIL_DELIVERY_ENABLED && !value.RESEND_WEBHOOK_SECRET) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_WEBHOOK_SECRET"],
      message: "RESEND_WEBHOOK_SECRET is required when email delivery is enabled",
    });
  }
  if (value.EMAIL_DELIVERY_ENABLED && !value.APP_BASE_URL) {
    context.addIssue({
      code: "custom",
      path: ["APP_BASE_URL"],
      message: "APP_BASE_URL is required when email delivery is enabled",
    });
  }
  if (value.EMAIL_DELIVERY_ENABLED && value.NODE_ENV === "production" && !value.STAFF_INVITATION_ENCRYPTION_KEY && !value.STAFF_INVITATION_ENCRYPTION_KEYRING) {
    context.addIssue({
      code: "custom",
      path: ["STAFF_INVITATION_ENCRYPTION_KEY"],
      message: "A staff invitation encryption key or keyring is required in production when email delivery is enabled",
    });
  }
  const configuredKeys: Record<string, string> = {};
  if (value.STAFF_INVITATION_ENCRYPTION_KEY) configuredKeys.v1 = value.STAFF_INVITATION_ENCRYPTION_KEY;
  if (value.STAFF_INVITATION_ENCRYPTION_KEYRING) {
    try {
      const parsed: unknown = JSON.parse(value.STAFF_INVITATION_ENCRYPTION_KEYRING);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid keyring");
      for (const [id, key] of Object.entries(parsed)) {
        if (!/^[A-Za-z0-9._-]{1,64}$/.test(id) || typeof key !== "string") throw new Error("invalid key entry");
        configuredKeys[id] = key;
      }
    } catch {
      context.addIssue({
        code: "custom",
        path: ["STAFF_INVITATION_ENCRYPTION_KEYRING"],
        message: "STAFF_INVITATION_ENCRYPTION_KEYRING must be a JSON object mapping key IDs to base64 keys",
      });
    }
  }
  for (const [id, key] of Object.entries(configuredKeys)) {
    const decoded = /^[A-Za-z0-9+/]{43}=$/.test(key) ? Buffer.from(key, "base64") : Buffer.alloc(0);
    if (decoded.length !== 32 || decoded.toString("base64") !== key) {
      context.addIssue({
        code: "custom",
        path: [id === "v1" && value.STAFF_INVITATION_ENCRYPTION_KEY ? "STAFF_INVITATION_ENCRYPTION_KEY" : "STAFF_INVITATION_ENCRYPTION_KEYRING"],
        message: "Every invitation encryption key must be a canonical base64-encoded 32-byte key",
      });
    }
  }
  if ((value.STAFF_INVITATION_ENCRYPTION_KEY || value.STAFF_INVITATION_ENCRYPTION_KEYRING) &&
      !configuredKeys[value.STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID]) {
    context.addIssue({
      code: "custom",
      path: ["STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID"],
      message: "The active invitation encryption key ID must exist in the configured keyring",
    });
  }
  if (value.STAFF_INVITATION_ACCEPTANCE_URL) {
    try {
      if (!isValidStaffInvitationAcceptanceUrl(value.STAFF_INVITATION_ACCEPTANCE_URL, value.NODE_ENV)) {
        throw new Error("invalid acceptance URL");
      }
    } catch {
      context.addIssue({
        code: "custom",
        path: ["STAFF_INVITATION_ACCEPTANCE_URL"],
        message: "STAFF_INVITATION_ACCEPTANCE_URL must use HTTP or HTTPS (HTTPS in production) and must not contain credentials, query, or fragment",
      });
    }
  }
  if (value.EMAIL_DELIVERY_ENABLED && !value.EMAIL_FROM) {
    context.addIssue({
      code: "custom",
      path: ["EMAIL_FROM"],
      message: "EMAIL_FROM is required when email delivery is enabled",
    });
  }
  if (value.APP_BASE_URL && !isHttpOrHttpsUrl(value.APP_BASE_URL)) {
    context.addIssue({
      code: "custom",
      path: ["APP_BASE_URL"],
      message: "APP_BASE_URL must use HTTP or HTTPS",
    });
  }
  if (value.STAFF_PASSWORD_RESET_URL) {
    try {
      const resetUrl = new URL(value.STAFF_PASSWORD_RESET_URL);
      if (!["http:", "https:"].includes(resetUrl.protocol) ||
          (value.NODE_ENV === "production" && resetUrl.protocol !== "https:")) {
        throw new Error("invalid staff reset URL");
      }
    } catch {
      context.addIssue({
        code: "custom",
        path: ["STAFF_PASSWORD_RESET_URL"],
        message: "STAFF_PASSWORD_RESET_URL must use HTTP or HTTPS (HTTPS in production)",
      });
    }
  }
  if (value.NODE_ENV === "production" && value.EMAIL_DELIVERY_ENABLED && !value.STAFF_PASSWORD_RESET_URL) {
    context.addIssue({
      code: "custom",
      path: ["STAFF_PASSWORD_RESET_URL"],
      message: "STAFF_PASSWORD_RESET_URL is required in production so staff reset links open the admin application",
    });
  }
  if (
    value.EMAIL_DELIVERY_ENABLED &&
    value.APP_BASE_URL &&
    !isSecureProductionEmailUrl(value.NODE_ENV, value.EMAIL_DELIVERY_ENABLED, value.APP_BASE_URL)
  ) {
    context.addIssue({
      code: "custom",
      path: ["APP_BASE_URL"],
      message: "APP_BASE_URL must use HTTPS when email delivery is enabled in production",
    });
  }
  if (value.CHAT_AI_ENABLED && value.CHAT_AI_PROVIDER === "gemini" && !value.GEMINI_API_KEY) {
    context.addIssue({
      code: "custom",
      path: ["GEMINI_API_KEY"],
      message: "GEMINI_API_KEY is required when CHAT_AI_PROVIDER=gemini and CHAT_AI_ENABLED=true",
    });
  }
  if (value.CHAT_AI_ENABLED && value.CHAT_AI_PROVIDER === "groq" && !value.GROQ_API_KEY) {
    context.addIssue({
      code: "custom",
      path: ["GROQ_API_KEY"],
      message: "GROQ_API_KEY is required when CHAT_AI_PROVIDER=groq and CHAT_AI_ENABLED=true",
    });
  }
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment configuration:");
  console.error(z.treeifyError(parsedEnv.error));
  process.exit(1);
}

export const env = parsedEnv.data;
