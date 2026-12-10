import { ChatConversationStatus, ChatEventType, Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { emitChatConversationAssigned, emitChatConversationStatus } from "./chat-realtime.events";

const HEARTBEAT_TTL_MS = 60_000;
const DEFAULT_BATCH_SIZE = 10;

type AssignedConversation = {
  id: string;
  status: ChatConversationStatus;
  assignedAgentId: string | null;
  closedAt: Date | null;
  updatedAt: Date;
  assignedAgent: { id: string; firstName: string; lastName: string } | null;
};

/**
 * Assign waiting conversations to the least-loaded online, available agent.
 * Conversation and presence row locks make this safe across concurrent workers
 * and multiple application instances.
 */
export async function processChatAutoAssignmentBatch(batchSize = DEFAULT_BATCH_SIZE) {
  const limit = Math.max(1, Math.min(50, Math.floor(batchSize)));
  let assignedCount = 0;

  for (let index = 0; index < limit; index += 1) {
    const assigned = await prisma.$transaction(async (tx) => {
      const [waiting] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "chat_conversations"
        WHERE "status" = 'WAITING_FOR_AGENT'
          AND "assigned_agent_id" IS NULL
        ORDER BY "created_at" ASC, "id" ASC
        LIMIT 1
      `;
      if (!waiting) return null;

      const now = new Date();
      const heartbeatCutoff = new Date(now.getTime() - HEARTBEAT_TTL_MS);
      const agents = await tx.staffAccount.findMany({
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
          chatPresence: {
            is: {
              status: "AVAILABLE",
              lastSeenAt: { gte: heartbeatCutoff },
            },
          },
        },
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
                where: { status: ChatConversationStatus.HUMAN_ACTIVE },
              },
            },
          },
        },
      });

      agents.sort((left, right) =>
        left._count.assignedChatConversations - right._count.assignedChatConversations ||
        (right.chatPresence?.lastSeenAt.getTime() ?? 0) - (left.chatPresence?.lastSeenAt.getTime() ?? 0) ||
        left.id.localeCompare(right.id),
      );

      for (const agent of agents) {
        const locked = await tx.$queryRaw<Array<{ staffAccountId: string }>>`
          SELECT "staff_account_id" AS "staffAccountId"
          FROM "chat_agent_presence"
          WHERE "staff_account_id" = ${agent.id}::uuid
          FOR UPDATE SKIP LOCKED
        `;
        if (!locked.length) continue;

        const presence = await tx.chatAgentPresence.findUnique({
          where: { staffAccountId: agent.id },
          select: { status: true, maxConcurrentConversations: true, lastSeenAt: true },
        });
        if (
          !presence ||
          presence.status !== "AVAILABLE" ||
          now.getTime() - presence.lastSeenAt.getTime() > HEARTBEAT_TTL_MS
        ) continue;

        const activeCount = await tx.chatConversation.count({
          where: {
            assignedAgentId: agent.id,
            status: ChatConversationStatus.HUMAN_ACTIVE,
          },
        });
        if (activeCount >= presence.maxConcurrentConversations) continue;

        // Match manual-claim lock ordering: agent presence first, then conversation.
        const lockedConversation = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "chat_conversations"
          WHERE "id" = ${waiting.id}::uuid
            AND "status" = 'WAITING_FOR_AGENT'
            AND "assigned_agent_id" IS NULL
          FOR UPDATE SKIP LOCKED
        `;
        if (!lockedConversation.length) return null;

        const changed = await tx.chatConversation.updateMany({
          where: {
            id: waiting.id,
            status: ChatConversationStatus.WAITING_FOR_AGENT,
            assignedAgentId: null,
          },
          data: {
            status: ChatConversationStatus.HUMAN_ACTIVE,
            assignedAgentId: agent.id,
          },
        });
        if (changed.count !== 1) return null;

        await tx.chatEvent.create({
          data: {
            conversationId: waiting.id,
            eventType: ChatEventType.AGENT_ASSIGNED,
            previousStatus: ChatConversationStatus.WAITING_FOR_AGENT,
            newStatus: ChatConversationStatus.HUMAN_ACTIVE,
            actorAgentId: agent.id,
            metadata: { source: "automatic_assignment", strategy: "least_loaded" },
          },
        });

        const conversation = await tx.chatConversation.findUniqueOrThrow({
          where: { id: waiting.id },
          select: {
            id: true,
            status: true,
            assignedAgentId: true,
            closedAt: true,
            updatedAt: true,
            assignedAgent: {
              select: { id: true, firstName: true, lastName: true },
            },
          } satisfies Prisma.ChatConversationSelect,
        });
        return conversation as AssignedConversation;
      }

      return null;
    });

    if (!assigned) {
      // The oldest waiting conversation remains queued when no eligible agent
      // can be locked; later conversations must not jump ahead of it.
      break;
    }

    assignedCount += 1;
    emitChatConversationStatus({
      conversationId: assigned.id,
      status: assigned.status,
      assignedAgentId: assigned.assignedAgentId,
      assignedAgent: assigned.assignedAgent,
      closedAt: assigned.closedAt,
      updatedAt: assigned.updatedAt,
    });
    if (assigned.assignedAgent) {
      emitChatConversationAssigned({
        conversationId: assigned.id,
        assignedAgent: assigned.assignedAgent,
      });
    }
  }

  return { assigned: assignedCount };
}
