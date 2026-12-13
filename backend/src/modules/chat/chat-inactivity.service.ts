import { ChatConversationStatus, ChatEventType, ChatSenderType, Prisma } from "@prisma/client";
import { logger } from "../../config/logger";
import prisma from "../../infrastructure/prisma/client";
import { emitChatConversationStatus, emitChatMessage } from "./chat-realtime.events";

const INACTIVITY_MS = 30 * 60 * 1000;
const BATCH_SIZE = 100;

export async function processInactiveCustomerChatBatch(now = new Date()) {
  const cutoff = new Date(now.getTime() - INACTIVITY_MS);
  const candidates = await prisma.chatConversation.findMany({
    where: {
      status: ChatConversationStatus.BOT_ACTIVE,
      OR: [
        { customerLastActivityAt: { lt: cutoff } },
        { customerLastActivityAt: null, lastMessageAt: { lt: cutoff } },
      ],
    },
    orderBy: { lastMessageAt: "asc" },
    take: BATCH_SIZE,
    select: { id: true, customerLastActivityAt: true, lastMessageAt: true },
  });

  let closed = 0;
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async (tx) => {
      const staleWhere: Prisma.ChatConversationWhereInput = {
        id: candidate.id,
        status: ChatConversationStatus.BOT_ACTIVE,
        ...(candidate.customerLastActivityAt
          ? { customerLastActivityAt: { lt: cutoff } }
          : { customerLastActivityAt: null, lastMessageAt: { lt: cutoff } }),
      };
      const changed = await tx.chatConversation.updateMany({
        where: staleWhere,
        data: { status: ChatConversationStatus.CLOSED, closedAt: now },
      });
      if (changed.count !== 1) return null;

      await tx.chatEvent.create({
        data: {
          conversationId: candidate.id,
          eventType: ChatEventType.CONVERSATION_CLOSED,
          previousStatus: ChatConversationStatus.BOT_ACTIVE,
          newStatus: ChatConversationStatus.CLOSED,
          metadata: { source: "customer_inactivity", inactivityMinutes: 30 },
          createdAt: now,
        },
      });
      const message = await tx.chatMessage.create({
        data: {
          conversationId: candidate.id,
          senderType: ChatSenderType.SYSTEM,
          content: "This chat session ended after 30 minutes of inactivity. You can start a new conversation whenever you need help.",
          createdAt: now,
        },
        select: { id: true, senderType: true, content: true, createdAt: true },
      });
      await tx.$executeRaw`
        UPDATE "chat_conversations"
        SET "last_message_at" = GREATEST("last_message_at", ${now})
        WHERE "id" = ${candidate.id}::uuid
      `;
      return message;
    });

    if (result) {
      closed += 1;
      emitChatMessage({ ...result, conversationId: candidate.id });
      emitChatConversationStatus({
        conversationId: candidate.id,
        status: ChatConversationStatus.CLOSED,
        assignedAgentId: null,
        closedAt: now,
        updatedAt: now,
      });
    }
  }

  if (closed > 0) logger.info("Inactive customer chat sessions closed", { closed });
  return { examined: candidates.length, closed };
}
