import { ChatConversationStatus } from "@prisma/client";
import { logger } from "../../config/logger";
import prisma from "../../infrastructure/prisma/client";
import { deleteChatAttachmentObject } from "./chat-attachment-storage";

const BUSINESS_TIME_ZONE = "Africa/Lagos";
const BUSINESS_CLOSE_HOUR = 18;
const BATCH_SIZE = 100;

function getLagosBusinessDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day), hour: Number(values.hour) };
}

export function getChatRetentionCutoff(now = new Date()): Date | null {
  const local = getLagosBusinessDate(now);
  if (local.hour < BUSINESS_CLOSE_HOUR) return null;
  return new Date(Date.UTC(local.year, local.month - 1, local.day, BUSINESS_CLOSE_HOUR - 1));
}

/**
 * Remove private attachment objects before cascading conversation rows.
 * If object deletion fails, metadata and the conversation remain so the next
 * scheduled pass can retry without losing the storage key.
 */
export async function processClosedChatRetentionBatch(now = new Date()) {
  const cutoff = getChatRetentionCutoff(now);
  if (!cutoff) return { eligible: false, deleted: 0, failed: 0 };

  let deleted = 0;
  let failed = 0;
  let scanned = 0;
  let afterId: string | undefined;

  // Page by stable ID rather than closedAt. Failed deletions remain eligible,
  // but cannot pin the first page and starve later conversations.
  while (true) {
    const candidates = await prisma.chatConversation.findMany({
      where: {
        status: ChatConversationStatus.CLOSED,
        closedAt: { lte: cutoff },
        ...(afterId ? { id: { gt: afterId } } : {}),
      },
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
      select: {
        id: true,
        attachments: { select: { storageKey: true } },
      },
    });

    if (candidates.length === 0) break;

    for (const conversation of candidates) {
      scanned += 1;
      try {
        for (const attachment of conversation.attachments) {
          await deleteChatAttachmentObject(attachment.storageKey);
        }
        const result = await prisma.chatConversation.deleteMany({
          where: {
            id: conversation.id,
            status: ChatConversationStatus.CLOSED,
            closedAt: { lte: cutoff },
          },
        });
        deleted += result.count;
      } catch (error) {
        failed += 1;
        logger.error("Closed support conversation retention cleanup failed; conversation retained for retry", error, {
          conversationId: conversation.id,
          attachmentCount: conversation.attachments.length,
        });
      }
    }

    afterId = candidates[candidates.length - 1]!.id;
    if (candidates.length < BATCH_SIZE) break;
  }

  if (deleted > 0 || failed > 0) {
    logger.info("Closed support conversation retention batch processed", {
      deleted, failed, scanned, timeZone: BUSINESS_TIME_ZONE, cutoff: cutoff.toISOString(),
    });
  }
  return { eligible: true, deleted, failed, scanned };
}
