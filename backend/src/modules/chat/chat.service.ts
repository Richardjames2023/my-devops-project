import {
  ChatConversationStatus,
  ChatEventType,
  ChatSenderType,
  Prisma,
} from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import prisma from "../../infrastructure/prisma/client";
import type { ChatOwner } from "./chat.types";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";
import { emitChatConversationStatus, emitChatMessage } from "./chat-realtime.events";
import { hashGuestOrderAccessToken, isValidGuestOrderAccessToken } from "../orders/guest-order-access";

const conversationSelect = {
  id: true,
  orderId: true,
  order: {
    select: {
      orderNumber: true,
      status: true,
      totalAmount: true,
      currency: true,
      createdAt: true,
    },
  },
  status: true,
  lastMessageAt: true,
  closedAt: true,
  followUpPromptedAt: true,
  followUpDismissedAt: true,
  resolutionConfirmedAt: true,
  customerLastActivityAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ChatConversationSelect;

const messageSelect = {
  id: true,
  senderType: true,
  content: true,
  createdAt: true,
  senderAgent: {
    select: {
      firstName: true,
      lastName: true,
    },
  },
  attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } },
} satisfies Prisma.ChatMessageSelect;

function ownerWhere(owner: ChatOwner): Prisma.ChatConversationWhereInput {
  return owner.type === "CUSTOMER"
    ? { customerUserId: owner.id }
    : { guestSessionId: owner.id };
}

function assertUuid(value: string, label = "conversation ID"): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
}

export async function createConversation(
  owner: ChatOwner,
  input: { orderId?: string; guestOrderAccessToken?: string } = {},
) {
  let orderId: string | undefined;

  if (input.orderId) {
    assertUuid(input.orderId, "order ID");
    if (owner.type === "CUSTOMER") {
      const order = await prisma.order.findFirst({
        where: { id: input.orderId, userId: owner.id },
        select: { id: true },
      });
      if (!order) throw new AppError("Order not found", 404);
      orderId = order.id;
    } else {
      if (!isValidGuestOrderAccessToken(input.guestOrderAccessToken)) {
        throw new AppError("Order not found", 404);
      }
      const order = await prisma.order.findFirst({
        where: {
          id: input.orderId,
          guestAccessTokenHash: hashGuestOrderAccessToken(input.guestOrderAccessToken),
          guestAccessTokenExpiresAt: { gt: new Date() },
          guestAccessTokenRevokedAt: null,
          userId: null,
        },
        select: { id: true },
      });
      if (!order) throw new AppError("Order not found", 404);
      orderId = order.id;
    }
  } else if (input.guestOrderAccessToken) {
    throw new AppError("An order ID is required with guest order access", 400);
  }

  return prisma.chatConversation.create({
    data: {
      ...(owner.type === "CUSTOMER"
        ? { customerUserId: owner.id }
        : { guestSessionId: owner.id }),
      ...(orderId ? { orderId } : {}),
      messages: {
        create: {
          senderType: ChatSenderType.SYSTEM,
          content: orderId
            ? "Thanks for contacting customer support. We have your order context. How can we help?"
            : "Thanks for contacting customer support. How can we help you today?",
        },
      },
    },
    select: conversationSelect,
  });
}

export async function listConversations(
  owner: ChatOwner,
  limit: number,
  cursor?: string,
) {
  const where: Prisma.ChatConversationWhereInput = {
    ...ownerWhere(owner),
    status: { not: ChatConversationStatus.CLOSED },
  };

  if (cursor) {
    assertUuid(cursor);
    const cursorConversation = await prisma.chatConversation.findFirst({
      where: { id: cursor, ...ownerWhere(owner) },
      select: { id: true, lastMessageAt: true },
    });
    if (!cursorConversation) {
      throw new AppError("Invalid conversation cursor", 400);
    }
    where.OR = [
      { lastMessageAt: { lt: cursorConversation.lastMessageAt } },
      {
        lastMessageAt: cursorConversation.lastMessageAt,
        id: { lt: cursorConversation.id },
      },
    ];
  }

  const rows = await prisma.chatConversation.findMany({
    where,
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: conversationSelect,
  });
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);

  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
  };
}

export async function getConversation(owner: ChatOwner, conversationId: string) {
  assertUuid(conversationId);
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: conversationId, ...ownerWhere(owner) },
    select: conversationSelect,
  });
  if (!conversation) {
    throw new AppError("Conversation not found", 404);
  }
  return conversation;
}

export async function listConversationMessages(
  owner: ChatOwner,
  conversationId: string,
  limit: number,
  cursor?: string,
) {
  await getConversation(owner, conversationId);

  let cursorMessage: { id: string; createdAt: Date } | null = null;
  if (cursor) {
    assertUuid(cursor);
    cursorMessage = await prisma.chatMessage.findFirst({
      where: { id: cursor, conversationId },
      select: { id: true, createdAt: true },
    });
    if (!cursorMessage) {
      throw new AppError("Invalid message cursor", 400);
    }
  }

  const where: Prisma.ChatMessageWhereInput = { conversationId };
  if (cursorMessage) {
    where.OR = [
      { createdAt: { lt: cursorMessage.createdAt } },
      {
        createdAt: cursorMessage.createdAt,
        id: { lt: cursorMessage.id },
      },
    ];
  }

  const rows = await prisma.chatMessage.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: messageSelect,
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
    items: page.reverse(),
    nextCursor,
  };
}

/**
 * Keep conversation activity ordered by the newest persisted message.
 *
 * Concurrent message transactions can reach this update in a different order
 * from their message timestamps, so the database must never move the activity
 * timestamp backwards.
 */
export async function updateConversationLastMessageAt(
  tx: Prisma.TransactionClient,
  conversationId: string,
  messageCreatedAt: Date,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "chat_conversations"
    SET "last_message_at" = GREATEST("last_message_at", ${messageCreatedAt})
    WHERE "id" = ${conversationId}::uuid
  `;
}

export async function sendCustomerMessage(
  owner: ChatOwner,
  conversationId: string,
  input: { content: string; clientMessageId: string },
) {
  assertUuid(conversationId);

  const uniqueKey = {
    conversationId_senderType_clientMessageId: {
      conversationId,
      senderType: ChatSenderType.CUSTOMER,
      clientMessageId: input.clientMessageId,
    },
  };

  try {
    const result = await prisma.$transaction(async (tx) => {
      const conversation = await tx.chatConversation.findFirst({
        where: { id: conversationId, ...ownerWhere(owner) },
        select: { status: true },
      });
      if (!conversation) {
        throw new AppError("Conversation not found", 404);
      }
      if (conversation.status === ChatConversationStatus.CLOSED) {
        throw new AppError("This conversation is closed", 409);
      }

      const existing = await tx.chatMessage.findUnique({
        where: uniqueKey,
        select: messageSelect,
      });
      if (existing) return { message: existing, created: false };

      const message = await tx.chatMessage.create({
        data: {
          conversationId,
          senderType: ChatSenderType.CUSTOMER,
          content: input.content,
          clientMessageId: input.clientMessageId,
        },
        select: messageSelect,
      });
      await updateConversationLastMessageAt(
        tx,
        conversationId,
        message.createdAt,
      );
      await tx.chatConversation.update({
        where: { id: conversationId },
        data: { customerLastActivityAt: message.createdAt },
      });
      return { message, created: true };
    });

    if (result.created) {
      emitChatMessage({ ...result.message, conversationId });
    }
    return result.message;
  } catch (error) {
    // A concurrent retry can win the unique constraint after our initial
    // lookup. Return that persisted message instead of creating a duplicate.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.chatMessage.findUnique({
        where: uniqueKey,
        select: messageSelect,
      });
      if (existing) return existing;
    }
    throw error;
  }
}

export async function requestHumanHandoff(
  owner: ChatOwner,
  conversationId: string,
) {
  assertUuid(conversationId);

  const result = await prisma.$transaction(async (tx) => {
    const conversation = await tx.chatConversation.findFirst({
      where: { id: conversationId, ...ownerWhere(owner) },
      select: { id: true, status: true },
    });
    if (!conversation) {
      throw new AppError("Conversation not found", 404);
    }

    if (
      conversation.status === ChatConversationStatus.WAITING_FOR_AGENT ||
      conversation.status === ChatConversationStatus.HUMAN_ACTIVE
    ) {
      return {
        conversation: await tx.chatConversation.findUniqueOrThrow({
          where: { id: conversationId },
          select: conversationSelect,
        }),
        transitioned: false,
        systemMessage: null,
      };
    }
    if (conversation.status !== ChatConversationStatus.BOT_ACTIVE) {
      throw new AppError("This conversation cannot be handed off in its current state", 409);
    }

    const now = new Date();
    const changed = await tx.chatConversation.updateMany({
      where: {
        id: conversationId,
        status: ChatConversationStatus.BOT_ACTIVE,
      },
      data: {
        status: ChatConversationStatus.WAITING_FOR_AGENT,
        lastMessageAt: now,
      },
    });

    if (changed.count === 0) {
      const latest = await tx.chatConversation.findUniqueOrThrow({
        where: { id: conversationId },
        select: conversationSelect,
      });
      if (latest.status === ChatConversationStatus.WAITING_FOR_AGENT) {
        return { conversation: latest, transitioned: false, systemMessage: null };
      }
      throw new AppError("This conversation cannot be handed off in its current state", 409);
    }

    await tx.chatEvent.create({
      data: {
        conversationId,
        eventType: ChatEventType.HANDOFF_REQUESTED,
        previousStatus: ChatConversationStatus.BOT_ACTIVE,
        newStatus: ChatConversationStatus.WAITING_FOR_AGENT,
        metadata: { source: "customer" },
      },
    });
    const systemMessage = await tx.chatMessage.create({
      data: {
        conversationId,
        senderType: ChatSenderType.SYSTEM,
        content: "Your request is in the customer-care queue. An agent will join as soon as one is available.",
        createdAt: now,
      },
      select: messageSelect,
    });

    await publishNotificationEvent(tx, {
      eventType: "chat.handoff_requested",
      aggregateType: "CHAT",
      aggregateId: conversationId,
      payload: {
        conversationId,
        source: "customer",
      },
    });

    return {
      conversation: await tx.chatConversation.findUniqueOrThrow({
        where: { id: conversationId },
        select: conversationSelect,
      }),
      transitioned: true,
      systemMessage,
    };
  });

  if (result.transitioned) {
    emitChatConversationStatus({
      conversationId,
      status: result.conversation.status,
      assignedAgentId: null,
      closedAt: result.conversation.closedAt,
      updatedAt: result.conversation.updatedAt,
    });
    if (result.systemMessage) {
      emitChatMessage({ ...result.systemMessage, conversationId });
    }
  }

  return result.conversation;
}


/**
 * A customer can confirm resolution only while the AI assistant owns the
 * conversation. Human-agent conversations always require agent closure.
 */
export async function confirmCustomerChatResolution(
  owner: ChatOwner,
  conversationId: string,
) {
  assertUuid(conversationId);
  const result = await prisma.$transaction(async (tx) => {
    const conversation = await tx.chatConversation.findFirst({
      where: { id: conversationId, ...ownerWhere(owner) },
      select: { id: true, status: true, followUpPromptedAt: true, resolutionConfirmedAt: true },
    });
    if (!conversation) throw new AppError("Conversation not found", 404);
    if (conversation.status === ChatConversationStatus.CLOSED && conversation.resolutionConfirmedAt) {
      return { conversation: await tx.chatConversation.findUniqueOrThrow({ where: { id: conversationId }, select: conversationSelect }), transitioned: false };
    }
    if (conversation.status !== ChatConversationStatus.BOT_ACTIVE || !conversation.followUpPromptedAt) {
      throw new AppError("This conversation is not awaiting customer resolution confirmation", 409);
    }
    const now = new Date();
    const changed = await tx.chatConversation.updateMany({
      where: { id: conversationId, status: ChatConversationStatus.BOT_ACTIVE, resolutionConfirmedAt: null },
      data: { status: ChatConversationStatus.CLOSED, closedAt: now, resolutionConfirmedAt: now },
    });
    if (changed.count !== 1) throw new AppError("Conversation could not be closed", 409);
    await tx.chatEvent.create({
      data: {
        conversationId,
        eventType: ChatEventType.CONVERSATION_CLOSED,
        previousStatus: ChatConversationStatus.BOT_ACTIVE,
        newStatus: ChatConversationStatus.CLOSED,
        metadata: { source: "customer_resolution_confirmation" },
        createdAt: now,
      },
    });
    const message = await tx.chatMessage.create({
      data: { conversationId, senderType: ChatSenderType.SYSTEM, content: "Thanks for confirming. This conversation has been closed. You can start a new conversation any time." },
      select: messageSelect,
    });
    await updateConversationLastMessageAt(tx, conversationId, message.createdAt);
    return { conversation: await tx.chatConversation.findUniqueOrThrow({ where: { id: conversationId }, select: conversationSelect }), transitioned: true, message };
  });
  if (result.transitioned) {
    if ("message" in result && result.message) emitChatMessage({ ...result.message, conversationId });
    emitChatConversationStatus({
      conversationId,
      status: result.conversation.status,
      assignedAgentId: null,
      closedAt: result.conversation.closedAt,
      updatedAt: result.conversation.updatedAt,
    });
  }
  return result.conversation;
}


export async function dismissCustomerChatFollowUp(owner: ChatOwner, conversationId: string) {
  assertUuid(conversationId);
  const changed = await prisma.chatConversation.updateMany({
    where: {
      id: conversationId,
      ...ownerWhere(owner),
      status: ChatConversationStatus.BOT_ACTIVE,
      followUpPromptedAt: { not: null },
      followUpDismissedAt: null,
    },
    data: { followUpDismissedAt: new Date() },
  });
  if (changed.count === 0) {
    const existing = await prisma.chatConversation.findFirst({
      where: { id: conversationId, ...ownerWhere(owner) },
      select: { followUpDismissedAt: true, followUpPromptedAt: true, status: true },
    });
    if (!existing) throw new AppError("Conversation not found", 404);
    if (!existing.followUpDismissedAt) throw new AppError("This follow-up cannot be dismissed", 409);
  }
  return prisma.chatConversation.findFirstOrThrow({
    where: { id: conversationId, ...ownerWhere(owner) },
    select: conversationSelect,
  });
}
