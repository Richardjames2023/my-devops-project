import { randomUUID, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { env } from "../../config/env";
import { isValidStaffInvitationAcceptanceUrl } from "../../config/url-validation";
import {
  createResendEmailProvider,
  EmailProviderError,
  type EmailProvider,
} from "./email/email-provider";
import {
  renderNotificationEmail,
  renderStaffInvitationEmail,
  renderDeliveryAgentInvitationEmail,
} from "./email/email-templates";
import {
  decryptInvitationSecret,
  getInvitationEncryptionKeyring,
  type EncryptedSecretEnvelope,
} from "../staff/staff-invitation-encryption";
import { hashRefreshToken } from "../../common/utils/refreshToken";
import { logger } from "../../config/logger";

const BATCH_SIZE = 10;
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 60 * 60 * 1000;

type ClaimedDelivery = {
  id: string;
  recipientEmail: string;
  templateKey: string;
  templateData: Prisma.JsonValue;
  attemptCount: number;
  lockedBy: string;
};

export interface ProcessEmailBatchOptions {
  deliveryId?: string;
  provider?: EmailProvider;
  enabled?: boolean;
}

function getProvider(): EmailProvider {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new Error(
      "Email delivery is enabled but Resend configuration is incomplete",
    );
  }
  return createResendEmailProvider({
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
  });
}

function retryDelay(attemptCount: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attemptCount - 1), MAX_BACKOFF_MS);
}

function safeEmailErrorContext(error: unknown): Record<string, unknown> {
  if (error instanceof EmailProviderError) {
    return {
      errorName: error.name,
      retryable: error.retryable,
      ...(error.statusCode ? { providerStatusCode: error.statusCode } : {}),
    };
  }
  return { errorName: error instanceof Error ? error.name : "UnknownError" };
}

async function suppressPolicyDisallowedOutboxEmails(): Promise<void> {
  // Older deployments may already have queued routine event emails. Suppress
  // them before claiming work so the new policy also applies to the backlog.
  await prisma.$executeRaw`
    UPDATE notification_email_deliveries AS delivery
    SET status = 'SUPPRESSED',
        "lastError" = 'Suppressed by notification event email policy',
        "lockedAt" = NULL,
        "lockedBy" = NULL,
        "updatedAt" = NOW()
    FROM notification_outbox AS event
    WHERE (
        delivery."eventRecipientKey" LIKE 'v1:' || event.id::text || ':%'
        OR (
          delivery."eventRecipientKey" IS NULL
          AND delivery."notificationId" IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM notifications AS notice
            WHERE notice.id = delivery."notificationId"
              AND notice."outboxEventId" = event.id
          )
        )
      )
      AND (
        delivery.status IN ('QUEUED', 'RETRYING')
        OR (
          delivery.status = 'PROCESSING'
          AND delivery."lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond')
        )
      )
      AND NOT (
        event."eventType" IN (
          'payment.succeeded',
          'payment.reconciliation_required',
          'refund.needs_attention',
          'delivery.exception',
          'staff.security_event'
        )
        OR (
          event."eventType" = 'order.created'
          AND delivery."eventRecipientKey" LIKE 'v1:' || event.id::text || ':GUEST:%'
        )
      )
  `;
}

async function suppressSyntheticRecipientDeliveries(
  deliveryId?: string,
): Promise<void> {
  await prisma.$executeRaw`
    UPDATE notification_email_deliveries AS delivery
    SET status = 'SUPPRESSED',
        "suppressedAt" = COALESCE("suppressedAt", NOW()),
        "lastError" = 'Suppressed: synthetic test recipient domain',
        "lockedAt" = NULL,
        "lockedBy" = NULL,
        "updatedAt" = NOW()
    WHERE LOWER(SPLIT_PART(BTRIM(delivery."recipientEmail"), '@', 2)) = 'test.local'
      AND (
        delivery.status IN ('QUEUED', 'RETRYING')
        OR (
          delivery.status = 'PROCESSING'
          AND delivery."lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond')
        )
      )
      AND (
        ${deliveryId ?? null}::text IS NULL
        OR delivery.id::text = ${deliveryId ?? null}::text
      )
  `;
}

async function claimBatch(deliveryId?: string): Promise<ClaimedDelivery[]> {
  const workerId = randomUUID();

  const idFilter = deliveryId
    ? Prisma.sql`AND delivery.id = ${deliveryId}::uuid`
    : Prisma.empty;

  return prisma.$queryRaw<ClaimedDelivery[]>`
    WITH candidates AS (
      SELECT delivery.id
      FROM notification_email_deliveries AS delivery
      WHERE (
        (
          delivery.status IN ('QUEUED', 'RETRYING')
          AND delivery."nextAttemptAt" <= NOW()
        )
        OR (
          delivery.status = 'PROCESSING'
          AND delivery."lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond')
        )
      )
      AND LOWER(SPLIT_PART(BTRIM(delivery."recipientEmail"), '@', 2)) <> 'test.local'
      ${idFilter}
      AND NOT EXISTS (
        SELECT 1
        FROM notification_outbox AS event
        WHERE (
          delivery."eventRecipientKey" LIKE 'v1:' || event.id::text || ':%'
          OR (
            delivery."eventRecipientKey" IS NULL
            AND delivery."notificationId" IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM notifications AS notice
              WHERE notice.id = delivery."notificationId"
                AND notice."outboxEventId" = event.id
            )
          )
        )
        AND NOT (
          event."eventType" IN (
            'payment.succeeded',
            'payment.reconciliation_required',
            'refund.needs_attention',
            'delivery.exception',
            'staff.security_event'
          )
          OR (
            event."eventType" = 'order.created'
            AND delivery."eventRecipientKey" LIKE 'v1:' || event.id::text || ':GUEST:%'
          )
        )
      )
      ORDER BY delivery."nextAttemptAt" ASC, delivery."createdAt" ASC
      FOR UPDATE OF delivery SKIP LOCKED
      LIMIT ${BATCH_SIZE}
    )
    UPDATE notification_email_deliveries AS delivery
    SET status = 'PROCESSING',
        "attemptCount" = delivery."attemptCount" + 1,
        "lockedAt" = NOW(),
        "lockedBy" = ${workerId},
        "updatedAt" = NOW()
    FROM candidates
    WHERE delivery.id = candidates.id
    RETURNING delivery.id, delivery."recipientEmail", delivery."templateKey",
              delivery."templateData", delivery."attemptCount", delivery."lockedBy"
  `;
}

class StaleStaffInvitationDeliveryError extends Error {
  constructor() {
    super("Staff invitation is no longer deliverable");
    this.name = "StaleStaffInvitationDeliveryError";
  }
}

function isEncryptedSecretEnvelope(
  value: unknown,
): value is EncryptedSecretEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.version === 1 &&
    candidate.algorithm === "aes-256-gcm" &&
    typeof candidate.keyId === "string" &&
    typeof candidate.nonce === "string" &&
    typeof candidate.authTag === "string" &&
    typeof candidate.ciphertext === "string"
  );
}

async function renderStaffInvitationDelivery(
  delivery: ClaimedDelivery,
  tx: Prisma.TransactionClient,
) {
  const data = delivery.templateData;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid staff invitation email payload");
  }
  const payload = data as Record<string, unknown>;
  if (
    typeof payload.invitationId !== "string" ||
    !isEncryptedSecretEnvelope(payload.encryptedToken)
  ) {
    throw new Error("Invalid staff invitation email payload");
  }
  if (
    !env.STAFF_INVITATION_ENCRYPTION_KEY &&
    !env.STAFF_INVITATION_ENCRYPTION_KEYRING
  ) {
    throw new Error("Staff invitation email encryption is not configured");
  }
  const keyring = getInvitationEncryptionKeyring(
    env.STAFF_INVITATION_ENCRYPTION_KEY,
    env.STAFF_INVITATION_ENCRYPTION_KEYRING,
    env.STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID,
  );
  const token = decryptInvitationSecret(payload.encryptedToken, keyring);
  const [invitation] = await tx.$queryRaw<
    Array<{
      email: string;
      tokenHash: string;
      isValid: boolean;
    }>
  >`
    SELECT email, "tokenHash", status = 'PENDING' AND "expiresAt" > NOW() AS "isValid"
    FROM staff_invitations
    WHERE id = ${payload.invitationId}::uuid
    FOR UPDATE
  `;
  if (!invitation?.isValid || invitation.email !== delivery.recipientEmail) {
    throw new StaleStaffInvitationDeliveryError();
  }

  const expectedHash = hashRefreshToken(token);
  const expected = Buffer.from(expectedHash, "hex");
  const current = Buffer.from(invitation.tokenHash, "hex");
  if (
    expected.length !== current.length ||
    !timingSafeEqual(expected, current)
  ) {
    throw new StaleStaffInvitationDeliveryError();
  }

  const configuredUrl =
    env.STAFF_INVITATION_ACCEPTANCE_URL ??
    (env.APP_BASE_URL
      ? new URL("/staff/accept-invitation", env.APP_BASE_URL).toString()
      : undefined);
  if (!configuredUrl)
    throw new Error("Staff invitation acceptance URL is not configured");
  const url = new URL(configuredUrl);
  if (!isValidStaffInvitationAcceptanceUrl(url.toString(), env.NODE_ENV)) {
    throw new Error("Staff invitation acceptance URL is invalid");
  }
  url.hash = new URLSearchParams({ token }).toString();
  return renderStaffInvitationEmail(invitation.email, url.toString());
}


async function renderDeliveryAgentInvitationDelivery(
  delivery: ClaimedDelivery,
  tx: Prisma.TransactionClient,
) {
  const data = delivery.templateData;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid delivery partner invitation email payload");
  const payload = data as Record<string, unknown>;
  if (typeof payload.invitationId !== "string" || !isEncryptedSecretEnvelope(payload.encryptedToken)) {
    throw new Error("Invalid delivery partner invitation email payload");
  }
  if (!env.STAFF_INVITATION_ENCRYPTION_KEY && !env.STAFF_INVITATION_ENCRYPTION_KEYRING) {
    throw new Error("Invitation email encryption is not configured");
  }
  const keyring = getInvitationEncryptionKeyring(
    env.STAFF_INVITATION_ENCRYPTION_KEY, env.STAFF_INVITATION_ENCRYPTION_KEYRING,
    env.STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID,
  );
  const token = decryptInvitationSecret(payload.encryptedToken, keyring);
  const [invitation] = await tx.$queryRaw<Array<{ email: string; tokenHash: string; isValid: boolean }>>`
    SELECT email, "tokenHash", status = 'PENDING' AND "expiresAt" > NOW() AS "isValid"
    FROM delivery_agent_invitations WHERE id = ${payload.invitationId}::uuid FOR UPDATE
  `;
  const expectedHash = hashRefreshToken(token);
  const expected = Buffer.from(expectedHash, "hex");
  const current = Buffer.from(invitation?.tokenHash ?? "", "hex");
  if (!invitation?.isValid || invitation.email !== delivery.recipientEmail ||
      expected.length !== current.length || !timingSafeEqual(expected, current)) {
    throw new StaleStaffInvitationDeliveryError();
  }
  const configuredBase = env.STAFF_INVITATION_ACCEPTANCE_URL ?? env.APP_BASE_URL;
  if (!configuredBase) throw new Error("Delivery partner invitation acceptance URL is not configured");
  const url = new URL("/delivery-agent/accept-invitation", configuredBase);
  if (!isValidStaffInvitationAcceptanceUrl(url.toString(), env.NODE_ENV)) throw new Error("Delivery partner invitation URL is invalid");
  url.hash = new URLSearchParams({ token }).toString();
  return renderDeliveryAgentInvitationEmail(invitation.email, url.toString());
}

async function sendDeliveryAgentInvitationDelivery(
  delivery: ClaimedDelivery,
  provider: EmailProvider,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const rendered = await renderDeliveryAgentInvitationDelivery(delivery, tx);
    const result = await provider.send({
      to: delivery.recipientEmail, subject: rendered.subject, html: rendered.html,
      text: rendered.text, idempotencyKey: "notification-email:" + delivery.id,
    });
    const updated = await tx.notificationEmailDelivery.updateMany({
      where: { id: delivery.id, status: "PROCESSING", lockedBy: delivery.lockedBy },
      data: {
        status: "ACCEPTED", providerMessageId: result.messageId, acceptedAt: new Date(),
        lockedAt: null, lockedBy: null, lastError: null,
      },
    });
    if (updated.count !== 1) throw new Error("Notification email delivery lease was lost");
  }, { maxWait: 10_000, timeout: 45_000 });
}

async function sendStaffInvitationDelivery(
  delivery: ClaimedDelivery,
  provider: EmailProvider,
): Promise<void> {
  // Lock the invitation row until the provider has accepted the message and
  // the delivery is marked ACCEPTED. Resend/revoke use the same row lock, so
  // either this send linearizes first or the state change wins and this send
  // observes a stale invitation. The delivery row itself is not locked here,
  // avoiding a lock-order cycle with resend's invitation-then-delivery updates.
  await prisma.$transaction(
    async (tx) => {
      const rendered = await renderStaffInvitationDelivery(delivery, tx);
      const result = await provider.send({
        to: delivery.recipientEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: "notification-email:" + delivery.id,
      });
      const updated = await tx.notificationEmailDelivery.updateMany({
        where: {
          id: delivery.id,
          status: "PROCESSING",
          lockedBy: delivery.lockedBy,
        },
        data: {
          status: "ACCEPTED",
          providerMessageId: result.messageId,
          acceptedAt: new Date(),
          lockedAt: null,
          lockedBy: null,
          lastError: null,
        },
      });
      if (updated.count !== 1) {
        throw new Error("Notification email delivery lease was lost");
      }
    },
    { maxWait: 10_000, timeout: 45_000 },
  );
}

async function markSuppressed(delivery: ClaimedDelivery): Promise<void> {
  await prisma.notificationEmailDelivery.updateMany({
    where: {
      id: delivery.id,
      status: "PROCESSING",
      lockedBy: delivery.lockedBy,
    },
    data: {
      status: "SUPPRESSED",
      suppressedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: "Staff invitation is no longer current",
    },
  });
}

async function markAccepted(
  delivery: ClaimedDelivery,
  messageId: string,
): Promise<void> {
  const result = await prisma.notificationEmailDelivery.updateMany({
    where: {
      id: delivery.id,
      status: "PROCESSING",
      lockedBy: delivery.lockedBy,
    },
    data: {
      status: "ACCEPTED",
      providerMessageId: messageId,
      acceptedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: null,
    },
  });
  if (result.count !== 1)
    throw new Error("Notification email delivery lease was lost");
}

async function markFailed(
  delivery: ClaimedDelivery,
  error: unknown,
): Promise<void> {
  const retryable =
    error instanceof EmailProviderError ? error.retryable : false;
  const terminal = !retryable || delivery.attemptCount >= MAX_ATTEMPTS;
  const message = JSON.stringify(safeEmailErrorContext(error)).slice(0, 2000);

  await prisma.notificationEmailDelivery.updateMany({
    where: {
      id: delivery.id,
      status: "PROCESSING",
      lockedBy: delivery.lockedBy,
    },
    data: {
      status: terminal ? "DEAD" : "RETRYING",
      nextAttemptAt: new Date(Date.now() + retryDelay(delivery.attemptCount)),
      lockedAt: null,
      lockedBy: null,
      lastError: message,
    },
  });
}

export async function processNotificationEmailBatch(
  options: ProcessEmailBatchOptions = {},
): Promise<{
  claimed: number;
  accepted: number;
  failed: number;
  skipped: boolean;
}> {
  const enabled = options.enabled ?? env.EMAIL_DELIVERY_ENABLED;
  if (!enabled) return { claimed: 0, accepted: 0, failed: 0, skipped: true };

  await suppressSyntheticRecipientDeliveries(options.deliveryId);
  await suppressPolicyDisallowedOutboxEmails();
  const provider = options.provider ?? getProvider();
  const deliveries = await claimBatch(options.deliveryId);
  let accepted = 0;
  let failed = 0;

  for (const delivery of deliveries) {
    if (delivery.templateKey === "delivery-agent.invitation") {
      try {
        await sendDeliveryAgentInvitationDelivery(delivery, provider);
        accepted += 1;
      } catch (error) {
        if (error instanceof StaleStaffInvitationDeliveryError) {
          await markSuppressed(delivery);
          continue;
        }
        failed += 1;
        try {
          const safeError = error instanceof EmailProviderError
            ? new EmailProviderError("Delivery partner invitation email delivery failed", error.retryable, error.statusCode)
            : new Error("Delivery partner invitation email could not be prepared or sent");
          await markFailed(delivery, safeError);
        } catch (recordError) {
          logger.error("Failed to record delivery partner invitation email failure", undefined,
            { deliveryId: delivery.id, ...safeEmailErrorContext(recordError) });
        }
        logger.error("Delivery partner invitation email delivery failed", undefined,
          { deliveryId: delivery.id, ...safeEmailErrorContext(error) });
      }
      continue;
    }

    if (delivery.templateKey === "staff.invitation") {
      try {
        await sendStaffInvitationDelivery(delivery, provider);
        accepted += 1;
      } catch (error) {
        if (error instanceof StaleStaffInvitationDeliveryError) {
          await markSuppressed(delivery);
          continue;
        }
        failed += 1;
        try {
          const safeError =
            error instanceof EmailProviderError
              ? new EmailProviderError(
                  "Staff invitation email delivery failed",
                  error.retryable,
                  error.statusCode,
                )
              : new Error(
                  "Staff invitation email could not be prepared or sent",
                );
          await markFailed(delivery, safeError);
        } catch (recordError) {
          logger.error(
            "Failed to record notification email delivery failure",
            undefined,
            { deliveryId: delivery.id, ...safeEmailErrorContext(recordError) },
          );
        }
        logger.error("Staff invitation email delivery failed", undefined, {
          deliveryId: delivery.id,
          ...safeEmailErrorContext(error),
        });
      }
      continue;
    }

    let messageId: string;
    try {
      const rendered = renderNotificationEmail(
        delivery.templateKey,
        delivery.templateData,
        delivery.templateKey === "staff.password-reset"
          ? (env.STAFF_PASSWORD_RESET_URL ?? env.APP_BASE_URL)
          : env.APP_BASE_URL,
      );
      const result = await provider.send({
        to: delivery.recipientEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: "notification-email:" + delivery.id,
      });
      messageId = result.messageId;
    } catch (error) {
      failed += 1;
      try {
        await markFailed(delivery, error);
      } catch (recordError) {
        logger.error(
          "Failed to record notification email delivery failure",
          recordError,
          { deliveryId: delivery.id },
        );
      }
      logger.error("Notification email delivery failed", undefined, {
        deliveryId: delivery.id,
        templateKey: delivery.templateKey,
        ...safeEmailErrorContext(error),
      });
      continue;
    }

    try {
      await markAccepted(delivery, messageId);
      accepted += 1;
    } catch (error) {
      failed += 1;
      logger.error(
        "Email provider accepted delivery but database acceptance could not be recorded",
        undefined,
        {
          deliveryId: delivery.id,
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
      );
    }
  }

  return { claimed: deliveries.length, accepted, failed, skipped: false };
}
