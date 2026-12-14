import type { Response } from "express";
import type { IncomingChatFile } from "./chat-attachment.service";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError";
import { logger } from "../../config/logger";
import type { ChatOwnerRequest } from "./chat.types";
import { generateChatAiReply } from "./ai/chat-ai.service";
import { sendCustomerMessageWithAttachments, getCustomerChatAttachment } from "./chat-attachment.service";
import { listChatRealtimeEvents } from "./chat-realtime.service";
import { emitChatTyping } from "./chat-realtime.events";
import {
  createConversation,
  getConversation,
  listConversationMessages,
  listConversations,
  requestHumanHandoff,
  sendCustomerMessage,
  confirmCustomerChatResolution,
  dismissCustomerChatFollowUp,
} from "./chat.service";
import {
  chatConversationIdSchema,
  chatPaginationSchema,
  createChatMessageSchema,
} from "./chat.validation";

function getOwner(req: ChatOwnerRequest) {
  if (!req.chatOwner) {
    throw new AppError("Chat identity required", 401);
  }
  return req.chatOwner;
}

function getConversationId(value: unknown): string {
  const parsed = chatConversationIdSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError("Invalid conversation ID", 400);
  }
  return parsed.data;
}

const realtimeSyncQuerySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * Detect clear, explicit requests to speak with a human.
 *
 * This is intentionally deterministic: an explicit customer request must
 * not depend on the language model correctly classifying the intent.
 */
export function isExplicitHumanHandoffRequest(content: string): boolean {
  const normalized = content
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/\b(?:don't|do not|never|no need to)\b.{0,24}\b(?:connect|transfer|send|put|refer)\b/.test(normalized)) {
    return false;
  }

  const humanTarget = "(?:a )?(?:human(?: agent)?|real person|live agent|customer care(?: agent)?|customer support agent|support representative|representative)";
  const requestVerb = "(?:speak|talk|chat|connect|transfer|refer|put|send|escalate)";

  return new RegExp(
    "\\b" + requestVerb + "\\b.{0,55}\\b(?:(?:to|with) )?" + humanTarget + "\\b",
  ).test(normalized) ||
    new RegExp(
      "\\b(?:i need|i want|i would like|i'd like|id like|can i speak|can i talk|please connect|please transfer)\\b.{0,45}\\b" + humanTarget + "\\b",
    ).test(normalized) ||
    /\b(?:human agent|real person|live agent|customer care agent|customer support agent)\b.{0,24}\b(?:please|now|instead)\b/.test(normalized);
}

function parsePagination(query: unknown) {
  const parsed = chatPaginationSchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError("Invalid pagination parameters", 400);
  }
  return parsed.data;
}

export async function createConversationController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const parsed = z.object({ orderId: z.uuid().optional() }).strict().safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const guestOrderAccessToken = req.get("x-guest-order-token") ?? undefined;
  const conversation = await createConversation(getOwner(req), {
    ...(parsed.data.orderId ? { orderId: parsed.data.orderId } : {}),
    ...(guestOrderAccessToken ? { guestOrderAccessToken } : {}),
  });
  res.status(201).json({
    message: "Chat conversation created",
    data: { conversation },
  });
}

export async function listConversationsController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const pagination = parsePagination(req.query);
  const result = await listConversations(
    getOwner(req),
    pagination.limit,
    pagination.cursor,
  );
  res.status(200).json({
    message: "Chat conversations retrieved",
    data: result,
  });
}

export async function getConversationController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const conversation = await getConversation(
    getOwner(req),
    getConversationId(req.params.conversationId),
  );
  res.status(200).json({
    message: "Chat conversation retrieved",
    data: { conversation },
  });
}

export async function listConversationMessagesController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const pagination = parsePagination(req.query);
  const result = await listConversationMessages(
    getOwner(req),
    getConversationId(req.params.conversationId),
    pagination.limit,
    pagination.cursor,
  );
  res.status(200).json({
    message: "Chat messages retrieved",
    data: result,
  });
}

export async function listConversationRealtimeEventsController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const parsed = realtimeSyncQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError("Invalid realtime synchronization parameters", 400);
  }

  const conversationId = getConversationId(req.params.conversationId);
  await getConversation(getOwner(req), conversationId);
  const result = await listChatRealtimeEvents(conversationId, { ...parsed.data, owner: getOwner(req) });

  res.status(200).json({
    message: "Chat realtime events retrieved",
    data: result,
  });
}

export async function sendCustomerMessageController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const parsed = createChatMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const owner = getOwner(req);
  const conversationId = getConversationId(req.params.conversationId);

  const message = await sendCustomerMessage(
    owner,
    conversationId,
    parsed.data,
  );

  let automation: Awaited<ReturnType<typeof generateChatAiReply>>;

  if (isExplicitHumanHandoffRequest(message.content)) {
    const conversation = await requestHumanHandoff(owner, conversationId);
    automation = {
      status: conversation.status === "WAITING_FOR_AGENT" ||
        conversation.status === "HUMAN_ACTIVE"
        ? "HANDOFF_RECOMMENDED"
        : "SKIPPED",
    };
  } else {
    try {
      emitChatTyping({ conversationId, actorType: "BOT", isTyping: true });
      try {
        automation = await generateChatAiReply({
          owner,
          conversationId,
          customerMessageId: message.id,
        });
      } finally {
        emitChatTyping({ conversationId, actorType: "BOT", isTyping: false });
      }
    } catch (error) {
      logger.error(
      "Chat AI generation failed after customer message was accepted",
      undefined,
      {
        conversationId,
        customerMessageId: message.id,
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
    );

      automation = { status: "UNAVAILABLE" };
    }
  }

  res.status(201).json({
    message: "Chat message accepted",
    data: {
      message,
      automation,
    },
  });
}

export async function requestHumanHandoffController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const conversation = await requestHumanHandoff(
    getOwner(req),
    getConversationId(req.params.conversationId),
  );
  res.status(200).json({
    message: "Human support requested",
    data: { conversation },
  });
}


export async function confirmCustomerChatResolutionController(
  req: ChatOwnerRequest,
  res: Response,
): Promise<void> {
  const conversation = await confirmCustomerChatResolution(
    getOwner(req),
    getConversationId(req.params.conversationId),
  );
  res.status(200).json({
    message: "Conversation resolution confirmed",
    data: { conversation },
  });
}

export async function dismissCustomerChatFollowUpController(req: ChatOwnerRequest, res: Response): Promise<void> {
  const conversation = await dismissCustomerChatFollowUp(getOwner(req), getConversationId(req.params.conversationId));
  res.status(200).json({ message: "Follow-up dismissed", data: { conversation } });
}


export async function uploadCustomerChatAttachmentsController(req: ChatOwnerRequest, res: Response): Promise<void> {
  const body = z.object({
    content: z.string().trim().max(4_000).optional().default(""),
    clientMessageId: z.uuid(),
  }).strict().safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(body.error).fieldErrors });
    return;
  }
  const files = (Array.isArray(req.files) ? req.files : []) as IncomingChatFile[];
  const conversationId = getConversationId(req.params.conversationId);
  const message = await sendCustomerMessageWithAttachments({
    owner: getOwner(req), conversationId, content: body.data.content,
    clientMessageId: body.data.clientMessageId, files,
  });
  let automation: Awaited<ReturnType<typeof generateChatAiReply>> = { status: "SKIPPED" };
  try {
    emitChatTyping({ conversationId, actorType: "BOT", isTyping: true });
    try {
      automation = await generateChatAiReply({
        owner: getOwner(req),
        conversationId,
        customerMessageId: message.id,
      });
    } finally {
      emitChatTyping({ conversationId, actorType: "BOT", isTyping: false });
    }
  } catch (error) {
    logger.error("Chat AI generation failed after customer message was accepted", undefined, {
      conversationId,
      customerMessageId: message.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    automation = { status: "UNAVAILABLE" };
  }

  // If the selected AI provider cannot inspect the supplied file, or AI is
  // unavailable, route the attachment to a human instead of pretending it
  // was analyzed. Gemini receives the actual private file bytes above.
  if (
    message.attachments.length > 0 &&
    ["NOT_CONFIGURED", "UNAVAILABLE"].includes(automation.status)
  ) {
    const conversation = await requestHumanHandoff(getOwner(req), conversationId).catch(() => null);
    if (conversation) automation = { status: "HANDOFF_RECOMMENDED" };
  }
  res.status(201).json({ message: "Chat message accepted", data: { message, automation } });
}

export async function downloadCustomerChatAttachmentController(req: ChatOwnerRequest, res: Response): Promise<void> {
  const conversationId = getConversationId(req.params.conversationId);
  const attachmentId = z.uuid().safeParse(req.params.attachmentId);
  if (!attachmentId.success) throw new AppError("Invalid attachment ID", 400);
  const file = await getCustomerChatAttachment(getOwner(req), conversationId, attachmentId.data);
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Length", String(file.body.length));
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(file.body);
}
