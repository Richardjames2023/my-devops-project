import { ChatConversationStatus } from "@prisma/client";
import { logger } from "../../config/logger";
import prisma from "../../infrastructure/prisma/client";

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
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
  };
}

/**
 * Closed support conversations are retained until 18:00 Africa/Lagos on
 * the business day they were closed. Conversations closed after 18:00 are
 * picked up by the following day's run.
 */
export function getChatRetentionCutoff(now = new Date()): Date | null {
  const local = getLagosBusinessDate(now);
  if (local.hour < BUSINESS_CLOSE_HOUR) return null;

  // Africa/Lagos is UTC+1. Constructing the instant from the Lagos calendar
  // date avoids relying on the server process timezone.
  return new Date(Date.UTC(local.year, local.month - 1, local.day, BUSINESS_CLOSE_HOUR - 1));
}

export async function processClosedChatRetentionBatch(now = new Date()) {
  const cutoff = getChatRetentionCutoff(now);
  if (!cutoff) return { eligible: false, deleted: 0 };

  let deleted = 0;
  while (true) {
    const candidates = await prisma.chatConversation.findMany({
      where: {
        status: ChatConversationStatus.CLOSED,
        closedAt: { lte: cutoff },
      },
      orderBy: { closedAt: "asc" },
      take: BATCH_SIZE,
      select: { id: true },
    });

    if (candidates.length === 0) break;

    const result = await prisma.chatConversation.deleteMany({
      where: {
        id: { in: candidates.map((conversation) => conversation.id) },
        status: ChatConversationStatus.CLOSED,
        closedAt: { lte: cutoff },
      },
    });

    deleted += result.count;
    if (candidates.length < BATCH_SIZE) break;
  }

  if (deleted > 0) {
    logger.info("Closed support conversations permanently deleted", {
      deleted,
      timeZone: BUSINESS_TIME_ZONE,
      cutoff: cutoff.toISOString(),
    });
  }

  return { eligible: true, deleted };
}
