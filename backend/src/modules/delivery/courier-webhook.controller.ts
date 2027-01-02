import type { Request, Response } from "express";
import { z } from "zod";
import prisma from "../../infrastructure/prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../common/errors/AppError";
import { getCourierAdapter } from "./courier-adapter";
import { processCourierWebhook } from "./courier-webhook.service";

const providerCodeSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/i);

function getProviderWebhookSecret(providerCode: string): string | undefined {
  if (!env.COURIER_WEBHOOK_SECRETS) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(env.COURIER_WEBHOOK_SECRETS);
  } catch {
    throw new AppError("Courier webhook configuration is invalid", 503);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError("Courier webhook configuration is invalid", 503);
  }
  const secret = (parsed as Record<string, unknown>)[providerCode];
  return typeof secret === "string" && secret.length >= 32 ? secret : undefined;
}

export async function receiveCourierWebhook(req: Request, res: Response): Promise<void> {
  const parsedCode = providerCodeSchema.safeParse(req.params.providerCode);
  if (!parsedCode.success) throw new AppError("Unknown courier provider", 404);
  if (!Buffer.isBuffer(req.body)) throw new AppError("Raw webhook body is required", 400);

  const providerCode = parsedCode.data.toLowerCase();
  const provider = await prisma.courierProvider.findFirst({
    where: { code: providerCode, isActive: true, supportsWebhooks: true },
    select: { code: true },
  });
  if (!provider) throw new AppError("Courier webhook provider is not enabled", 404);

  // A provider must have its own registered adapter. The generic adapter is
  // available only when the provider is explicitly configured with code "generic".
  const adapter = getCourierAdapter(providerCode);
  if (!adapter) throw new AppError("Courier adapter is not configured for this provider", 503);
  const secret = getProviderWebhookSecret(providerCode);
  if (!secret) throw new AppError("Courier webhook secret is not configured", 503);

  const signature = req.header("x-courier-signature");
  if (!adapter.verifyWebhook(req.body, signature, secret)) {
    throw new AppError("Invalid courier webhook signature", 401);
  }

  let event;
  try {
    event = adapter.parseWebhook(req.body);
  } catch {
    throw new AppError("Invalid courier webhook payload", 400);
  }

  const result = await processCourierWebhook(providerCode, event, adapter.normalizeStatus(event.status));
  res.status(200).json({
    received: true,
    duplicate: result.duplicate,
    ...("statusApplied" in result ? { statusApplied: result.statusApplied } : {}),
    ...("deliveryStatus" in result ? { deliveryStatus: result.deliveryStatus } : {}),
  });
}
