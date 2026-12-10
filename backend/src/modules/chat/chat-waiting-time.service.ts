import prisma from "../../infrastructure/prisma/client";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";

const CUSTOMER_UPDATE_MINUTES = [2, 10] as const;
const STAFF_ESCALATION_MINUTES = [5, 10] as const;
const DEFAULT_BATCH_SIZE = 100;

type WaitingConversation = {
  id: string;
  customerUserId: string | null;
  handoffAt: Date;
};

export async function processChatWaitingTimeBatch(
  batchSize = DEFAULT_BATCH_SIZE,
  options: { conversationId?: string } = {},
) {
  const limit = Math.max(1, Math.min(250, Math.floor(batchSize)));
  const now = new Date();
  const oldestThreshold = new Date(now.getTime() - 2 * 60_000);

  const candidates = await prisma.chatConversation.findMany({
    where: {
      ...(options.conversationId ? { id: options.conversationId } : {}),
      status: "WAITING_FOR_AGENT",
      assignedAgentId: null,
      events: {
        some: {
          eventType: "HANDOFF_REQUESTED",
          createdAt: { lte: oldestThreshold },
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit,
    select: {
      id: true,
      customerUserId: true,
      events: {
        where: { eventType: "HANDOFF_REQUESTED" },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { createdAt: true },
      },
    },
  });

  let customerUpdates = 0;
  let staffEscalations = 0;

  for (const candidate of candidates) {
    const handoffAt = candidate.events[0]?.createdAt;
    if (!handoffAt) continue;
    const waitingMinutes = Math.floor((now.getTime() - handoffAt.getTime()) / 60_000);
    const waiting: WaitingConversation = {
      id: candidate.id,
      customerUserId: candidate.customerUserId,
      handoffAt,
    };

    for (const threshold of CUSTOMER_UPDATE_MINUTES) {
      if (waitingMinutes < threshold || !waiting.customerUserId) continue;
      const published = await publishWaitingEvent(waiting, "chat.waiting_customer_update", threshold);
      if (published) customerUpdates += 1;
    }

    for (const threshold of STAFF_ESCALATION_MINUTES) {
      if (waitingMinutes < threshold) continue;
      const published = await publishWaitingEvent(waiting, "chat.waiting_staff_escalation", threshold);
      if (published) staffEscalations += 1;
    }
  }

  return { examined: candidates.length, customerUpdates, staffEscalations };
}

async function publishWaitingEvent(
  conversation: WaitingConversation,
  eventType: "chat.waiting_customer_update" | "chat.waiting_staff_escalation",
  thresholdMinutes: number,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.chatConversation.findUnique({
      where: { id: conversation.id },
      select: { id: true, status: true, assignedAgentId: true, customerUserId: true },
    });
    if (!current || current.status !== "WAITING_FOR_AGENT" || current.assignedAgentId !== null) {
      return false;
    }

    const deduplicationKey = "waiting-" + thresholdMinutes + "m";
    const eventKey = "v1:" + eventType + ":CHAT:" + conversation.id + ":" + deduplicationKey;
    const existing = await tx.notificationOutbox.findUnique({
      where: { eventKey },
      select: { id: true },
    });
    if (existing) return false;

    await publishNotificationEvent(tx, {
      eventType,
      aggregateType: "CHAT",
      aggregateId: conversation.id,
      deduplicationKey,
      payload: {
        conversationId: conversation.id,
        thresholdMinutes,
        waitingSince: conversation.handoffAt.toISOString(),
      },
    });
    return true;
  });
}
