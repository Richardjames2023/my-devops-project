import type { Response } from "express";
import type { IncomingChatFile } from "./chat-attachment.service";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import {
  claimStaffChatConversation,
  reassignStaffChatConversation,
  heartbeatChatAgentPresence,
  listChatAgentPresence,
  closeStaffChatConversation,
  getStaffChatConversation,
  listStaffChatConversations,
  markStaffChatConversationRead,
  sendStaffChatMessage,
  updateChatAgentPresence,
} from "./staff-chat.service";
import { listChatRealtimeEvents } from "./chat-realtime.service";
import { getChatAiUsageReport } from "./ai/chat-ai-usage.service";
import { sendStaffMessageWithAttachments, getStaffChatAttachment } from "./chat-attachment.service";

const inboxQuerySchema = z.object({
  status: z.enum(["WAITING_FOR_AGENT", "HUMAN_ACTIVE", "CLOSED"]).default(
    "WAITING_FOR_AGENT",
  ),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.uuid().optional(),
  search: z.string().trim().max(120).optional(),
  assignment: z.enum(["ALL", "UNASSIGNED", "MINE", "OTHER"]).default("ALL"),
  unreadOnly: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  sort: z.enum(["NEWEST", "OLDEST"]).default("NEWEST"),
});

const conversationIdSchema = z.object({ conversationId: z.uuid() });
const transcriptQuerySchema = z.object({
  messageLimit: z.coerce.number().int().min(1).max(100).default(50),
  messageCursor: z.uuid().optional(),
});
const realtimeSyncQuerySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const usageReportQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const staffMessageSchema = z.object({
  content: z.string().trim().min(1).max(4_000),
  clientMessageId: z.uuid(),
});
const staffAttachmentMessageSchema = z.object({
  content: z.string().trim().max(4_000).optional().default(""),
  clientMessageId: z.uuid(),
}).strict();

function getStaffActor(req: AuthenticatedRequest): string {
  if (!req.user || req.user.identityType !== "STAFF") {
    throw new AppError("Staff authentication required", 401);
  }
  return req.user.id;
}

function isBusinessOwner(req: AuthenticatedRequest): boolean {
  return Boolean(req.user?.identityType === "STAFF" && req.user.roles?.includes("BUSINESS_OWNER"));
}

function requireBusinessOwner(req: AuthenticatedRequest): void {
  if (!isBusinessOwner(req)) throw new AppError("Business owner access is required", 403);
}

function getConversationId(req: AuthenticatedRequest): string {
  const parsed = conversationIdSchema.safeParse(req.params);
  if (!parsed.success) {
    throw new AppError("Invalid conversation ID", 400);
  }
  return parsed.data.conversationId;
}

export async function getStaffChatAiUsageController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = usageReportQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const now = new Date();
  const from = parsed.data.from ?? new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const to = parsed.data.to ?? now;
  if (from > to) {
    res.status(400).json({ message: "The from date must be before the to date" });
    return;
  }

  requireBusinessOwner(req);
  const report = await getChatAiUsageReport({ from, to });
  res.status(200).json({
    message: "Chat AI usage report retrieved",
    data: report,
  });
}

export async function listStaffChatConversationsController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = inboxQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const result = await listStaffChatConversations({
    status: parsed.data.status,
    limit: parsed.data.limit,
    staffAccountId: getStaffActor(req),
    isBusinessOwner: isBusinessOwner(req),
    assignment: parsed.data.assignment,
    unreadOnly: parsed.data.unreadOnly,
    sort: parsed.data.sort,
    ...(parsed.data.search ? { search: parsed.data.search } : {}),
    ...(parsed.data.cursor ? { cursor: parsed.data.cursor } : {}),
  });
  res.status(200).json({
    message: "Staff chat inbox retrieved",
    data: result,
  });
}

export async function getStaffChatConversationController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = transcriptQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const conversation = await getStaffChatConversation(getConversationId(req), {
    limit: parsed.data.messageLimit,
    staffAccountId: getStaffActor(req),
    isBusinessOwner: isBusinessOwner(req),
    ...(parsed.data.messageCursor
      ? { cursor: parsed.data.messageCursor }
      : {}),
  });
  res.status(200).json({
    message: "Staff chat conversation retrieved",
    data: { conversation },
  });
}

export async function listStaffChatRealtimeEventsController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = realtimeSyncQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const result = await listChatRealtimeEvents(
    getConversationId(req),
    { ...parsed.data, staffAccountId: getStaffActor(req), isBusinessOwner: isBusinessOwner(req) },
  );
  res.status(200).json({
    message: "Staff chat realtime events retrieved",
    data: result,
  });
}


export async function markStaffChatConversationReadController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const state = await markStaffChatConversationRead(
    getConversationId(req),
    getStaffActor(req),
    isBusinessOwner(req),
  );
  res.status(200).json({
    message: "Conversation marked as read",
    data: { readState: state },
  });
}

export async function claimStaffChatConversationController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  requireBusinessOwner(req);
  const conversation = await claimStaffChatConversation(
    getConversationId(req),
    getStaffActor(req),
  );
  res.status(200).json({
    message: "Chat conversation claimed",
    data: { conversation },
  });
}

const reassignChatSchema = z.object({ targetAgentId: z.uuid() }).strict();

export async function reassignStaffChatConversationController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = reassignChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const conversation = await reassignStaffChatConversation(
    getConversationId(req), getStaffActor(req), parsed.data.targetAgentId, isBusinessOwner(req),
  );
  res.status(200).json({ message: "Chat conversation reassigned", data: { conversation } });
}

export async function sendStaffChatMessageController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = staffMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const message = await sendStaffChatMessage(
    getConversationId(req),
    getStaffActor(req),
    parsed.data,
  );
  res.status(201).json({
    message: "Staff chat reply accepted",
    data: { message },
  });
}

export async function closeStaffChatConversationController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const conversation = await closeStaffChatConversation(
    getConversationId(req),
    getStaffActor(req),
  );
  res.status(200).json({
    message: "Chat conversation closed",
    data: { conversation },
  });
}


const agentPresenceSchema = z.object({
  status: z.enum(["AVAILABLE", "BUSY", "AWAY"]),
}).strict();

export async function listChatAgentPresenceController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const agents = await listChatAgentPresence();
  // Managers need the full roster for oversight. Assigned agents only need
  // eligible destinations when transferring a conversation they own.
  const visibleAgents = isBusinessOwner(req)
    ? agents
    : agents.filter(agent =>
        agent.isOnline &&
        agent.status === "AVAILABLE" &&
        agent.activeConversationCount < agent.maxConcurrentConversations
      );
  res.status(200).json({
    message: "Chat agent presence retrieved",
    data: { agents: visibleAgents },
  });
}

export async function updateChatAgentPresenceController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = agentPresenceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const presence = await updateChatAgentPresence(getStaffActor(req), parsed.data.status);
  res.status(200).json({
    message: "Chat agent presence updated",
    data: { presence },
  });
}

export async function heartbeatChatAgentPresenceController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const presence = await heartbeatChatAgentPresence(getStaffActor(req));
  res.status(200).json({
    message: "Chat agent heartbeat recorded",
    data: { presence },
  });
}


export async function uploadStaffChatAttachmentsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = staffAttachmentMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const files = (Array.isArray(req.files) ? req.files : []) as IncomingChatFile[];
  const message = await sendStaffMessageWithAttachments({
    conversationId: getConversationId(req), staffAccountId: getStaffActor(req),
    content: parsed.data.content, clientMessageId: parsed.data.clientMessageId, files,
  });
  res.status(201).json({ message: "Staff chat reply accepted", data: { message } });
}

export async function downloadStaffChatAttachmentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const conversationId = getConversationId(req);
  const attachmentId = z.uuid().safeParse(req.params.attachmentId);
  if (!attachmentId.success) throw new AppError("Invalid attachment ID", 400);
  const file = await getStaffChatAttachment(conversationId, attachmentId.data, getStaffActor(req), isBusinessOwner(req));
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Length", String(file.body.length));
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(file.body);
}
