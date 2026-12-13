import {
  ChatConversationStatus,
  ChatEventType,
  ChatSenderType,
  Prisma,
} from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import prisma from "../../infrastructure/prisma/client";
import { updateConversationLastMessageAt } from "./chat.service";
import { emitChatConversationAssigned, emitChatConversationStatus, emitChatMessage } from "./chat-realtime.events";
import { env } from "../../config/env";
import { createChatAiProvider } from "./ai/chat-ai.provider.factory";

const inboxConversationSelect = {
  id: true,
  status: true,
  customerUserId: true,
  guestSessionId: true,
  assignedAgentId: true,
  lastMessageAt: true,
  customerLastActivityAt: true,
  followUpPromptedAt: true,
  handoverSummary: true,
  customerPresence: {
    where: { disconnectedAt: null },
    orderBy: { lastSeenAt: "desc" },
    take: 1,
    select: { lastSeenAt: true, lastActivityAt: true },
  },
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  customer: {
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  },
  order: {
    select: {
      orderNumber: true,
      status: true,
      totalAmount: true,
      currency: true,
      createdAt: true,
      customerName: true,
      customerEmail: true,
      customerPhone: true,
    },
  },
  assignedAgent: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  },
  messages: {
    take: 1,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      senderType: true,
      content: true,
      createdAt: true,
      attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } },
    },
  },
} satisfies Prisma.ChatConversationSelect;

const transcriptMessageSelect = {
  id: true,
  senderType: true,
  content: true,
  createdAt: true,
  senderAgent: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  },
  attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } },
} satisfies Prisma.ChatMessageSelect;

const staffMessageSelect = {
  id: true,
  conversationId: true,
  senderType: true,
  senderAgentId: true,
  content: true,
  clientMessageId: true,
  createdAt: true,
  senderAgent: {
    select: { id: true, firstName: true, lastName: true },
  },
} satisfies Prisma.ChatMessageSelect;

function assertUuid(value: string, label: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
}

async function lockStaffConversation(
  tx: Prisma.TransactionClient,
  conversationId: string,
) {
  const rows = await tx.$queryRaw<Array<{
    id: string;
    status: ChatConversationStatus;
    assignedAgentId: string | null;
  }>>`
    SELECT
      "id",
      "status",
      "assigned_agent_id" AS "assignedAgentId"
    FROM "chat_conversations"
    WHERE "id" = ${conversationId}::uuid
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

export type StaffChatAssignmentFilter = "ALL" | "UNASSIGNED" | "MINE" | "OTHER";
export type StaffChatSort = "NEWEST" | "OLDEST";

export async function listStaffChatConversations(input: {
  status: ChatConversationStatus;
  limit: number;
  cursor?: string;
  search?: string;
  assignment?: StaffChatAssignmentFilter;
  unreadOnly?: boolean;
  sort?: StaffChatSort;
  staffAccountId?: string;
  isBusinessOwner?: boolean;
}) {
  const search = input.search?.trim();
  if ((input.assignment === "MINE" || input.assignment === "OTHER") && !input.staffAccountId) {
    throw new AppError("Staff account is required for this assignment filter", 400);
  }

  const where: Prisma.ChatConversationWhereInput = {
    status: input.status,
    ...(!input.isBusinessOwner
      ? input.staffAccountId ? { assignedAgentId: input.staffAccountId } : { id: "__no_staff_access__" }
      : input.assignment === "UNASSIGNED" ? { assignedAgentId: null }
      : input.assignment === "MINE" && input.staffAccountId ? { assignedAgentId: input.staffAccountId }
      : input.assignment === "OTHER" && input.staffAccountId ? { assignedAgentId: { not: null, notIn: [input.staffAccountId] } }
      : {}),
    ...(input.isBusinessOwner
      ? input.assignment === "UNASSIGNED" ? { assignedAgentId: null }
        : input.assignment === "MINE" && input.staffAccountId ? { assignedAgentId: input.staffAccountId }
        : input.assignment === "OTHER" && input.staffAccountId ? { assignedAgentId: { not: null, notIn: [input.staffAccountId] } }
        : {}
      : {}),
    ...(search
      ? {
          OR: [
            { customer: { is: { firstName: { contains: search, mode: "insensitive" } } } },
            { customer: { is: { lastName: { contains: search, mode: "insensitive" } } } },
            { customer: { is: { email: { contains: search, mode: "insensitive" } } } },
            { order: { is: { orderNumber: { contains: search, mode: "insensitive" } } } },
            { order: { is: { customerName: { contains: search, mode: "insensitive" } } } },
            { order: { is: { customerEmail: { contains: search, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };

  const sort = input.sort ?? "NEWEST";
  const direction = sort === "OLDEST" ? "asc" : "desc";

  const statusCounts = await Promise.all([
    ChatConversationStatus.WAITING_FOR_AGENT,
    ChatConversationStatus.HUMAN_ACTIVE,
    ChatConversationStatus.CLOSED,
  ].map(async (status) => ({
    status,
    count: await prisma.chatConversation.count({ where: { ...where, status } }),
  })));

  const cursorWhere = { ...where };

  if (input.unreadOnly) {
    if (!input.staffAccountId) {
      throw new AppError("Staff account is required for the unread filter", 400);
    }
    const unreadAssignmentFilter = !input.isBusinessOwner
      ? Prisma.sql`AND conversation."assigned_agent_id" = ${input.staffAccountId}::uuid`
      : input.assignment === "UNASSIGNED"
        ? Prisma.sql`AND conversation."assigned_agent_id" IS NULL`
        : input.assignment === "MINE"
          ? Prisma.sql`AND conversation."assigned_agent_id" = ${input.staffAccountId}::uuid`
          : input.assignment === "OTHER"
            ? Prisma.sql`AND conversation."assigned_agent_id" IS NOT NULL AND conversation."assigned_agent_id" <> ${input.staffAccountId}::uuid`
            : Prisma.empty;
    const unreadRows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT conversation."id" AS "id"
      FROM "chat_conversations" conversation
      LEFT JOIN "chat_conversation_read_states" read_state
        ON read_state."conversation_id" = conversation."id"
       AND read_state."staff_account_id" = ${input.staffAccountId}::uuid
      WHERE conversation."status"::text = ${input.status}
        ${unreadAssignmentFilter}
        AND EXISTS (
          SELECT 1
          FROM "chat_messages" message
          WHERE message."conversation_id" = conversation."id"
            AND message."sender_type" = 'CUSTOMER'
            AND (read_state."last_read_at" IS NULL OR message."created_at" > read_state."last_read_at")
        )
    `;
    where.id = { in: unreadRows.map((row) => row.id) };
  }

  if (input.cursor) {
    const cursorConversation = await prisma.chatConversation.findFirst({
      where: { ...cursorWhere, id: input.cursor },
      select: { id: true, lastMessageAt: true },
    });

    if (!cursorConversation) {
      throw new AppError("Invalid conversation cursor", 400);
    }

    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { lastMessageAt: { [direction === "asc" ? "gt" : "lt"]: cursorConversation.lastMessageAt } },
          {
            lastMessageAt: cursorConversation.lastMessageAt,
            id: { [direction === "asc" ? "gt" : "lt"]: cursorConversation.id },
          },
        ],
      },
    ];
  }

  const rows = await prisma.chatConversation.findMany({
    where,
    orderBy: [{ lastMessageAt: direction }, { id: direction }],
    take: input.limit + 1,
    select: inboxConversationSelect,
  });

  const hasMore = rows.length > input.limit;
  const items = rows.slice(0, input.limit);

  const enrichedItems = await Promise.all(items.map(async (conversation) => {
    const readState = input.staffAccountId
      ? await prisma.chatConversationReadState.findUnique({
          where: {
            conversationId_staffAccountId: {
              conversationId: conversation.id,
              staffAccountId: input.staffAccountId,
            },
          },
          select: { lastReadAt: true },
        })
      : null;
    const unreadCount = input.staffAccountId
      ? await prisma.chatMessage.count({
          where: {
            conversationId: conversation.id,
            senderType: ChatSenderType.CUSTOMER,
            ...(readState ? { createdAt: { gt: readState.lastReadAt } } : {}),
          },
        })
      : 0;
    return {
      ...conversation,
      unreadCount,
      customerIdentity: conversation.customer
        ? {
            type: "REGISTERED_CUSTOMER" as const,
            id: conversation.customer.id,
            name: [conversation.customer.firstName, conversation.customer.lastName].filter(Boolean).join(" "),
            email: conversation.customer.email,
            phone: conversation.customer.phone,
          }
        : conversation.order?.customerName || conversation.order?.customerEmail
          ? {
              type: "GUEST" as const,
              id: null,
              name: conversation.order.customerName,
              email: conversation.order.customerEmail,
              phone: conversation.order.customerPhone,
            }
          : {
              type: "GUEST" as const,
              id: null,
              name: null,
              email: null,
              phone: null,
            },
    };
  }));

  return {
    items: enrichedItems,
    counts: {
      waiting: statusCounts.find((item) => item.status === ChatConversationStatus.WAITING_FOR_AGENT)?.count ?? 0,
      active: statusCounts.find((item) => item.status === ChatConversationStatus.HUMAN_ACTIVE)?.count ?? 0,
      closed: statusCounts.find((item) => item.status === ChatConversationStatus.CLOSED)?.count ?? 0,
    },
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
  };
}

export async function markStaffChatConversationRead(
  conversationId: string,
  staffAccountId: string,
  isBusinessOwner = false,
) {
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: conversationId, ...(isBusinessOwner ? {} : { assignedAgentId: staffAccountId }) },
    select: { id: true },
  });
  if (!conversation) throw new AppError("Conversation not found", 404);

  const state = await prisma.chatConversationReadState.upsert({
    where: {
      conversationId_staffAccountId: { conversationId, staffAccountId },
    },
    create: { conversationId, staffAccountId, lastReadAt: new Date() },
    update: { lastReadAt: new Date() },
    select: { conversationId: true, staffAccountId: true, lastReadAt: true },
  });

  return state;
}

export async function getStaffChatConversation(
  conversationId: string,
  input: { limit: number; cursor?: string; staffAccountId: string; isBusinessOwner?: boolean },
) {
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: conversationId, ...(input.isBusinessOwner ? {} : { assignedAgentId: input.staffAccountId }) },
    select: {
      id: true,
      status: true,
      customerUserId: true,
      guestSessionId: true,
      assignedAgentId: true,
      lastMessageAt: true,
      customerLastActivityAt: true,
      followUpPromptedAt: true,
      handoverSummary: true,
      customerPresence: {
        where: { disconnectedAt: null },
        orderBy: { lastSeenAt: "desc" },
        take: 1,
        select: { lastSeenAt: true, lastActivityAt: true },
      },
      closedAt: true,
      createdAt: true,
      updatedAt: true,
      customer: {
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      },
      order: {
        select: {
          orderNumber: true,
          status: true,
          totalAmount: true,
          currency: true,
          createdAt: true,
          customerName: true,
          customerEmail: true,
          customerPhone: true,
        },
      },
      assignedAgent: {
        select: { id: true, firstName: true, lastName: true },
      },
      events: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          eventType: true,
          previousStatus: true,
          newStatus: true,
          metadata: true,
          createdAt: true,
          actorAgent: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      },
    },
  });

  if (!conversation) {
    throw new AppError("Conversation not found", 404);
  }

  const where: Prisma.ChatMessageWhereInput = { conversationId };
  if (input.cursor) {
    const cursorMessage = await prisma.chatMessage.findFirst({
      where: { id: input.cursor, conversationId },
      select: { id: true, createdAt: true },
    });

    if (!cursorMessage) {
      throw new AppError("Invalid message cursor", 400);
    }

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
    take: input.limit + 1,
    select: transcriptMessageSelect,
  });

  const hasMore = rows.length > input.limit;
  const messages = rows.slice(0, input.limit).reverse();

  let handoverSummary = conversation.handoverSummary;
  if (!handoverSummary && conversation.status === ChatConversationStatus.HUMAN_ACTIVE && env.CHAT_AI_ENABLED && env.CHAT_AI_KNOWLEDGE_BASE_APPROVED) {
    try {
      const provider = createChatAiProvider();
      if (provider?.generateHandoverSummary) {
        const transcript = messages
          .filter((message) => message.senderType === ChatSenderType.CUSTOMER || message.senderType === ChatSenderType.BOT || message.senderType === ChatSenderType.AGENT)
          .map((message) => ({ role: message.senderType as "CUSTOMER" | "BOT" | "AGENT", content: message.content }));
        if (transcript.length > 0) {
          const generatedSummary = await provider.generateHandoverSummary({
            transcript,
            ...(conversation.order
              ? {
                  orderContext: `Order ${conversation.order.orderNumber}; status ${conversation.order.status}; total ${conversation.order.totalAmount} ${conversation.order.currency}`,
                }
              : {}),
          });
          const saved = await prisma.chatConversation.updateMany({
            where: { id: conversationId, handoverSummary: null },
            data: { handoverSummary: generatedSummary },
          });
          handoverSummary = saved.count > 0
            ? generatedSummary
            : (await prisma.chatConversation.findUnique({ where: { id: conversationId }, select: { handoverSummary: true } }))?.handoverSummary ?? generatedSummary;
        }
      }
    } catch {
      // Summary generation is best-effort and never blocks the agent inbox.
    }
  }

  const customerIdentity = conversation.customer
    ? {
        type: "REGISTERED_CUSTOMER" as const,
        id: conversation.customer.id,
        name: [conversation.customer.firstName, conversation.customer.lastName].filter(Boolean).join(" "),
        email: conversation.customer.email,
        phone: conversation.customer.phone,
      }
    : {
        type: "GUEST" as const,
        id: null,
        name: conversation.order?.customerName ?? null,
        email: conversation.order?.customerEmail ?? null,
        phone: conversation.order?.customerPhone ?? null,
      };

  return {
    ...conversation,
    handoverSummary,
    customerIdentity,
    messages,
    messagePagination: {
      hasMore,
      nextCursor: hasMore ? messages[0]?.id ?? null : null,
    },
  };
}

/**
 * A claim is a single compare-and-set transition. Only one concurrent agent
 * can move a waiting conversation into HUMAN_ACTIVE and become its assignee.
 */
export async function claimStaffChatConversation(
  conversationId: string,
  staffAccountId: string,
) {
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.chatConversation.findUnique({
      where: { id: conversationId },
      select: { id: true, status: true, assignedAgentId: true },
    });

    if (!current) {
      throw new AppError("Conversation not found", 404);
    }

    if (
      current.status === ChatConversationStatus.HUMAN_ACTIVE &&
      current.assignedAgentId === staffAccountId
    ) {
      return {
        conversation: await tx.chatConversation.findUniqueOrThrow({
          where: { id: conversationId },
          select: inboxConversationSelect,
        }),
        transitioned: false,
      };
    }

    // Serialize claims per agent so concurrent requests cannot exceed
    // the configured workload limit.
    const lockedPresence = await tx.$queryRaw<Array<{ staffAccountId: string }>>`
      SELECT "staff_account_id" AS "staffAccountId"
      FROM "chat_agent_presence"
      WHERE "staff_account_id" = ${staffAccountId}::uuid
      FOR UPDATE
    `;
    if (!lockedPresence.length) {
      throw new AppError("Agent must explicitly set availability before claiming conversations", 409);
    }
    {
      const presence = await tx.chatAgentPresence.findUniqueOrThrow({
        where: { staffAccountId },
        select: { status: true, maxConcurrentConversations: true, lastSeenAt: true },
      });
      const isOnline = Date.now() - presence.lastSeenAt.getTime() <= CHAT_AGENT_HEARTBEAT_TTL_MS;
      if (!isOnline || presence.status !== "AVAILABLE") {
        throw new AppError("Agent is not available to accept conversations", 409);
      }
      const activeCount = await tx.chatConversation.count({
        where: {
          assignedAgentId: staffAccountId,
          status: ChatConversationStatus.HUMAN_ACTIVE,
        },
      });
      if (activeCount >= presence.maxConcurrentConversations) {
        throw new AppError("Agent has reached the concurrent conversation limit", 409);
      }
    }

    if (
      current.status !== ChatConversationStatus.WAITING_FOR_AGENT ||
      current.assignedAgentId !== null
    ) {
      throw new AppError("Conversation is no longer available to claim", 409);
    }

    const claimed = await tx.chatConversation.updateMany({
      where: {
        id: conversationId,
        status: ChatConversationStatus.WAITING_FOR_AGENT,
        assignedAgentId: null,
      },
      data: {
        status: ChatConversationStatus.HUMAN_ACTIVE,
        assignedAgentId: staffAccountId,
      },
    });

    if (claimed.count !== 1) {
      const latest = await tx.chatConversation.findUnique({
        where: { id: conversationId },
        select: { status: true, assignedAgentId: true },
      });

      if (
        latest?.status === ChatConversationStatus.HUMAN_ACTIVE &&
        latest.assignedAgentId === staffAccountId
      ) {
        return {
          conversation: await tx.chatConversation.findUniqueOrThrow({
            where: { id: conversationId },
            select: inboxConversationSelect,
          }),
          transitioned: false,
        };
      }

      throw new AppError("Conversation is no longer available to claim", 409);
    }

    await tx.chatEvent.create({
      data: {
        conversationId,
        eventType: ChatEventType.AGENT_ASSIGNED,
        previousStatus: ChatConversationStatus.WAITING_FOR_AGENT,
        newStatus: ChatConversationStatus.HUMAN_ACTIVE,
        actorAgentId: staffAccountId,
        metadata: { source: "staff_claim" },
      },
    });

    return {
      conversation: await tx.chatConversation.findUniqueOrThrow({
        where: { id: conversationId },
        select: inboxConversationSelect,
      }),
      transitioned: true,
    };
  });

  if (result.transitioned) {
    const conversation = result.conversation;
    emitChatConversationStatus({
      conversationId,
      status: conversation.status,
      assignedAgentId: conversation.assignedAgentId,
      assignedAgent: conversation.assignedAgent,
      closedAt: conversation.closedAt,
      updatedAt: conversation.updatedAt,
    });
    if (conversation.assignedAgent) {
      emitChatConversationAssigned({
        conversationId,
        assignedAgent: conversation.assignedAgent,
      });
    }
  }

  return result.conversation;
}

/**
 * Transfer an active human conversation to another available agent.
 * Conversation and target-agent presence rows are locked in the same transaction
 * so concurrent transfers cannot overbook the receiving agent.
 */
export async function reassignStaffChatConversation(
  conversationId: string,
  actorStaffAccountId: string,
  targetStaffAccountId: string,
  isBusinessOwner = false,
) {
  assertUuid(conversationId, "conversation ID");
  assertUuid(targetStaffAccountId, "target agent ID");
  if (targetStaffAccountId === actorStaffAccountId) {
    throw new AppError("Choose a different agent to reassign this conversation", 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    const current = await lockStaffConversation(tx, conversationId);
    if (!current) throw new AppError("Conversation not found", 404);
    if (current.status !== ChatConversationStatus.HUMAN_ACTIVE || !current.assignedAgentId) {
      throw new AppError("Only an active human conversation can be reassigned", 409);
    }
    if (!isBusinessOwner && current.assignedAgentId !== actorStaffAccountId) {
      throw new AppError("You can only reassign conversations assigned to you", 404);
    }
    if (current.assignedAgentId === targetStaffAccountId) {
      throw new AppError("Conversation is already assigned to this agent", 409);
    }

    const presenceRows = await tx.$queryRaw<Array<{ staffAccountId: string }>>`
      SELECT "staff_account_id" AS "staffAccountId"
      FROM "chat_agent_presence"
      WHERE "staff_account_id" = ${targetStaffAccountId}::uuid
      FOR UPDATE
    `;
    if (!presenceRows.length) throw new AppError("The selected agent has not set their availability", 409);

    const [target, targetStaff] = await Promise.all([
      tx.chatAgentPresence.findUniqueOrThrow({
        where: { staffAccountId: targetStaffAccountId },
        select: { status: true, maxConcurrentConversations: true, lastSeenAt: true },
      }),
      tx.staffAccount.findFirst({
        where: { id: targetStaffAccountId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true },
      }),
    ]);
    const online = Date.now() - target.lastSeenAt.getTime() <= CHAT_AGENT_HEARTBEAT_TTL_MS;
    if (!targetStaff || !online || target.status !== "AVAILABLE") {
      throw new AppError("The selected agent is not currently available", 409);
    }

    const activeCount = await tx.chatConversation.count({
      where: { assignedAgentId: targetStaffAccountId, status: ChatConversationStatus.HUMAN_ACTIVE },
    });
    if (activeCount >= target.maxConcurrentConversations) {
      throw new AppError("The selected agent has reached their concurrent conversation limit", 409);
    }

    const changed = await tx.chatConversation.updateMany({
      where: { id: conversationId, status: ChatConversationStatus.HUMAN_ACTIVE, assignedAgentId: current.assignedAgentId },
      data: { assignedAgentId: targetStaffAccountId },
    });
    if (changed.count !== 1) throw new AppError("Conversation assignment changed; refresh and try again", 409);

    await tx.chatEvent.create({
      data: {
        conversationId,
        eventType: ChatEventType.AGENT_ASSIGNED,
        previousStatus: ChatConversationStatus.HUMAN_ACTIVE,
        newStatus: ChatConversationStatus.HUMAN_ACTIVE,
        actorAgentId: actorStaffAccountId,
        metadata: { source: "staff_reassignment", previousAgentId: current.assignedAgentId, assignedAgentId: targetStaffAccountId },
      },
    });

    return tx.chatConversation.findUniqueOrThrow({
      where: { id: conversationId },
      select: inboxConversationSelect,
    });
  });

  emitChatConversationStatus({
    conversationId, status: result.status, assignedAgentId: result.assignedAgentId,
    assignedAgent: result.assignedAgent, closedAt: result.closedAt, updatedAt: result.updatedAt,
  });
  if (result.assignedAgent) emitChatConversationAssigned({ conversationId, assignedAgent: result.assignedAgent });
  return result;
}

/**
 * Only the currently assigned agent may reply. Locking the conversation row
 * serializes replies with closure so no message can be committed after close.
 * clientMessageId makes network retries idempotent for the assigned agent.
 */
export async function sendStaffChatMessage(
  conversationId: string,
  staffAccountId: string,
  input: { content: string; clientMessageId: string },
) {
  assertUuid(conversationId, "conversation ID");
  assertUuid(input.clientMessageId, "client message ID");

  const result = await prisma.$transaction(async (tx) => {
    const current = await lockStaffConversation(tx, conversationId);
    if (!current) {
      throw new AppError("Conversation not found", 404);
    }
    if (current.assignedAgentId !== staffAccountId) {
      throw new AppError("Only the assigned agent can reply to this conversation", 403);
    }

    const uniqueKey = {
      conversationId_senderType_clientMessageId: {
        conversationId,
        senderType: ChatSenderType.AGENT,
        clientMessageId: input.clientMessageId,
      },
    };
    const existing = await tx.chatMessage.findUnique({
      where: uniqueKey,
      select: staffMessageSelect,
    });
    if (existing) {
      if (
        existing.senderAgentId !== staffAccountId ||
        existing.content !== input.content
      ) {
        throw new AppError("Client message ID has already been used with a different request", 409);
      }
      return { message: existing, created: false };
    }

    if (current.status === ChatConversationStatus.CLOSED) {
      throw new AppError("This conversation is closed", 409);
    }
    if (current.status !== ChatConversationStatus.HUMAN_ACTIVE) {
      throw new AppError("Conversation must be claimed before an agent can reply", 409);
    }

    const message = await tx.chatMessage.create({
      data: {
        conversationId,
        senderType: ChatSenderType.AGENT,
        senderAgentId: staffAccountId,
        content: input.content,
        clientMessageId: input.clientMessageId,
      },
      select: staffMessageSelect,
    });
    await updateConversationLastMessageAt(tx, conversationId, message.createdAt);
    return { message, created: true };
  });

  if (result.created) {
    emitChatMessage(result.message);
  }
  return result.message;
}

/**
 * Closure is idempotent for the agent who performed it. The row lock ensures
 * that a concurrent reply either commits before closure or is rejected after it.
 */
export async function closeStaffChatConversation(
  conversationId: string,
  staffAccountId: string,
) {
  assertUuid(conversationId, "conversation ID");

  const result = await prisma.$transaction(async (tx) => {
    const current = await lockStaffConversation(tx, conversationId);
    if (!current) {
      throw new AppError("Conversation not found", 404);
    }
    if (current.assignedAgentId !== staffAccountId) {
      throw new AppError("Only the assigned agent can close this conversation", 403);
    }

    if (current.status === ChatConversationStatus.CLOSED) {
      const closeEvent = await tx.chatEvent.findFirst({
        where: {
          conversationId,
          eventType: ChatEventType.CONVERSATION_CLOSED,
          actorAgentId: staffAccountId,
        },
        select: { id: true },
      });
      if (closeEvent) {
        return {
          conversation: await tx.chatConversation.findUniqueOrThrow({
            where: { id: conversationId },
            select: inboxConversationSelect,
          }),
          transitioned: false,
        };
      }
      throw new AppError("Conversation has already been closed", 409);
    }

    if (current.status !== ChatConversationStatus.HUMAN_ACTIVE) {
      throw new AppError("Only an active human conversation can be closed", 409);
    }

    const now = new Date();
    const changed = await tx.chatConversation.updateMany({
      where: {
        id: conversationId,
        status: ChatConversationStatus.HUMAN_ACTIVE,
        assignedAgentId: staffAccountId,
      },
      data: {
        status: ChatConversationStatus.CLOSED,
        closedAt: now,
      },
    });
    if (changed.count !== 1) {
      throw new AppError("Conversation could not be closed in its current state", 409);
    }

    await tx.chatEvent.create({
      data: {
        conversationId,
        eventType: ChatEventType.CONVERSATION_CLOSED,
        previousStatus: ChatConversationStatus.HUMAN_ACTIVE,
        newStatus: ChatConversationStatus.CLOSED,
        actorAgentId: staffAccountId,
        metadata: { source: "staff_close" },
        createdAt: now,
      },
    });

    return {
      conversation: await tx.chatConversation.findUniqueOrThrow({
        where: { id: conversationId },
        select: inboxConversationSelect,
      }),
      transitioned: true,
    };
  });

  if (result.transitioned) {
    const conversation = result.conversation;
    emitChatConversationStatus({
      conversationId,
      status: conversation.status,
      assignedAgentId: conversation.assignedAgentId,
      assignedAgent: conversation.assignedAgent,
      closedAt: conversation.closedAt,
      updatedAt: conversation.updatedAt,
    });
  }

  return result.conversation;
}


const CHAT_AGENT_HEARTBEAT_TTL_MS = 60_000;

export async function listChatAgentPresence() {
  const now = new Date();
  const agents = await prisma.staffAccount.findMany({
    where: {
      status: "ACTIVE",
      roles: {
        some: {
          role: {
            AND: [
              { permissions: { some: { permission: { name: "chat.read" } } } },
              { permissions: { some: { permission: { name: "chat.assign" } } } },
            ],
          },
        },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      chatPresence: {
        select: {
          status: true,
          maxConcurrentConversations: true,
          lastSeenAt: true,
        },
      },
      _count: {
        select: {
          assignedChatConversations: {
            where: { status: "HUMAN_ACTIVE" },
          },
        },
      },
    },
  });

  return agents.map((agent) => {
    const presence = agent.chatPresence;
    const isOnline = Boolean(
      presence && now.getTime() - presence.lastSeenAt.getTime() <= CHAT_AGENT_HEARTBEAT_TTL_MS,
    );
    const activeConversationCount = agent._count.assignedChatConversations;
    const maxConcurrentConversations = presence?.maxConcurrentConversations ?? 3;
    const status = !isOnline
      ? "OFFLINE"
      : presence?.status === "AVAILABLE" && activeConversationCount >= maxConcurrentConversations
        ? "BUSY"
        : presence?.status ?? "OFFLINE";

    return {
      id: agent.id,
      firstName: agent.firstName,
      lastName: agent.lastName,
      status,
      isOnline,
      activeConversationCount,
      maxConcurrentConversations,
      lastSeenAt: presence?.lastSeenAt ?? null,
    };
  });
}

export async function updateChatAgentPresence(
  staffAccountId: string,
  status: "AVAILABLE" | "BUSY" | "AWAY",
) {
  const staff = await prisma.staffAccount.findFirst({
    where: { id: staffAccountId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!staff) throw new AppError("Active staff account not found", 404);

  const now = new Date();
  const presence = await prisma.chatAgentPresence.upsert({
    where: { staffAccountId },
    create: { staffAccountId, status, lastSeenAt: now },
    update: { status, lastSeenAt: now },
    select: {
      status: true,
      maxConcurrentConversations: true,
      lastSeenAt: true,
    },
  });

  return {
    status: presence.status,
    maxConcurrentConversations: presence.maxConcurrentConversations,
    lastSeenAt: presence.lastSeenAt,
  };
}

export async function heartbeatChatAgentPresence(staffAccountId: string) {
  const staff = await prisma.staffAccount.findFirst({
    where: { id: staffAccountId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!staff) throw new AppError("Active staff account not found", 404);

  const now = new Date();
  const staleBefore = new Date(now.getTime() - CHAT_AGENT_HEARTBEAT_TTL_MS);

  return prisma.$transaction(async (tx) => {
    await tx.chatAgentPresence.upsert({
      where: { staffAccountId },
      create: { staffAccountId, status: "AWAY", lastSeenAt: now },
      update: {},
    });

    const [locked] = await tx.$queryRaw<Array<{ status: "AVAILABLE" | "BUSY" | "AWAY"; last_seen_at: Date }>>`
      SELECT "status", "last_seen_at"
      FROM "chat_agent_presence"
      WHERE "staff_account_id" = ${staffAccountId}::uuid
      FOR UPDATE
    `;

    if (!locked) {
      throw new AppError("Chat agent presence record not found", 404);
    }
    const status = locked.last_seen_at < staleBefore ? "AWAY" : locked.status;
    return tx.chatAgentPresence.update({
      where: { staffAccountId },
      data: { status, lastSeenAt: now },
      select: {
        status: true,
        maxConcurrentConversations: true,
        lastSeenAt: true,
      },
    });
  });
}
