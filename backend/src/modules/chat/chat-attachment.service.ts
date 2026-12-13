import { fileTypeFromBuffer } from "file-type";
import { ChatConversationStatus, ChatSenderType } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import prisma from "../../infrastructure/prisma/client";
import type { ChatOwner } from "./chat.types";
import {
  createChatAttachmentStorageKey,
  deleteChatAttachmentObject,
  putChatAttachmentObject,
  getChatAttachmentObject,
} from "./chat-attachment-storage";
import { emitChatMessage } from "./chat-realtime.events";

export const CHAT_ATTACHMENT_MAX_FILES = 5;
export const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export type IncomingChatFile = { buffer: Buffer; originalname: string; mimetype: string; size: number };

async function validateFiles(files: IncomingChatFile[]) {
  if (files.length > CHAT_ATTACHMENT_MAX_FILES) throw new AppError("You can attach up to 5 files per message", 400);
  const accepted: Array<IncomingChatFile & { detectedMime: string; safeName: string }> = [];
  for (const file of files) {
    if (!file.buffer?.length || file.size >= CHAT_ATTACHMENT_MAX_BYTES || file.buffer.length >= CHAT_ATTACHMENT_MAX_BYTES) {
      throw new AppError("Each attachment must be smaller than 10 MB", 413);
    }
    const detected = await fileTypeFromBuffer(file.buffer);
    if (!detected || !ALLOWED_TYPES.has(detected.mime) || detected.mime !== file.mimetype) {
      throw new AppError("Only valid JPEG, PNG, WebP, and PDF files are allowed", 415);
    }
    const safeName = file.originalname.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 255) || "attachment";
    accepted.push({ ...file, detectedMime: detected.mime, safeName });
  }
  return accepted;
}

function ownerWhere(owner: ChatOwner) {
  return owner.type === "CUSTOMER" ? { customerUserId: owner.id } : { guestSessionId: owner.id };
}

export async function sendCustomerMessageWithAttachments(input: {
  owner: ChatOwner; conversationId: string; content: string; clientMessageId: string; files: IncomingChatFile[];
}) {
  const files = await validateFiles(input.files);
  if (!input.content.trim() && files.length === 0) throw new AppError("Add a message or attach a file", 400);
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: input.conversationId, ...ownerWhere(input.owner), status: { not: ChatConversationStatus.CLOSED } },
    select: { id: true },
  });
  if (!conversation) throw new AppError("Conversation not found or closed", 404);

  const existingMessage = await prisma.chatMessage.findUnique({
    where: { conversationId_senderType_clientMessageId: { conversationId: input.conversationId, senderType: ChatSenderType.CUSTOMER, clientMessageId: input.clientMessageId } },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } } },
  });
  if (existingMessage) {
    if (existingMessage.content !== (input.content.trim() || "Please see the attached file(s).")) throw new AppError("Client message ID has already been used", 409);
    return existingMessage;
  }
  const keys: string[] = [];
  try {
    for (const file of files) {
      const key = createChatAttachmentStorageKey(input.conversationId, file.detectedMime);
      await putChatAttachmentObject({ key, body: file.buffer, contentType: file.detectedMime });
      keys.push(key);
    }
    const message = await prisma.$transaction(async (tx) => {
      const existing = await tx.chatMessage.findUnique({
        where: { conversationId_senderType_clientMessageId: {
          conversationId: input.conversationId, senderType: ChatSenderType.CUSTOMER, clientMessageId: input.clientMessageId,
        } },
        select: { id: true },
      });
      if (existing) throw new AppError("This message has already been submitted", 409);
      const created = await tx.chatMessage.create({
        data: {
          conversationId: input.conversationId, senderType: ChatSenderType.CUSTOMER,
          content: input.content.trim() || "Please see the attached file(s).",
          clientMessageId: input.clientMessageId,
          attachments: { create: files.map((file, index) => ({
            conversation: { connect: { id: input.conversationId } },
            originalName: file.safeName,
            mimeType: file.detectedMime, sizeBytes: file.buffer.length, storageKey: keys[index]!,
          })) },
        },
        include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } } },
      });
      await tx.chatConversation.update({
        where: { id: input.conversationId }, data: { lastMessageAt: created.createdAt, customerLastActivityAt: created.createdAt },
      });
      return created;
    });
    emitChatMessage(message);
    return message;
  } catch (error) {
    await Promise.all(keys.map((key) => deleteChatAttachmentObject(key).catch(() => undefined)));
    throw error;
  }
}

export async function sendStaffMessageWithAttachments(input: {
  conversationId: string; staffAccountId: string; content: string; clientMessageId: string; files: IncomingChatFile[];
}) {
  const files = await validateFiles(input.files);
  if (!input.content.trim() && files.length === 0) throw new AppError("Add a reply or attach a file", 400);
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: input.conversationId, assignedAgentId: input.staffAccountId, status: ChatConversationStatus.HUMAN_ACTIVE },
    select: { id: true },
  });
  if (!conversation) throw new AppError("Only the assigned agent can reply to an active conversation", 403);
  const existingMessage = await prisma.chatMessage.findUnique({
    where: { conversationId_senderType_clientMessageId: { conversationId: input.conversationId, senderType: ChatSenderType.AGENT, clientMessageId: input.clientMessageId } },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } } },
  });
  if (existingMessage) {
    if (existingMessage.senderAgentId !== input.staffAccountId || existingMessage.content !== (input.content.trim() || "Please see the attached file(s).")) throw new AppError("Client message ID has already been used", 409);
    return existingMessage;
  }
  const keys: string[] = [];
  try {
    for (const file of files) {
      const key = createChatAttachmentStorageKey(input.conversationId, file.detectedMime);
      await putChatAttachmentObject({ key, body: file.buffer, contentType: file.detectedMime });
      keys.push(key);
    }
    const message = await prisma.$transaction(async (tx) => {
      const existing = await tx.chatMessage.findUnique({
        where: { conversationId_senderType_clientMessageId: {
          conversationId: input.conversationId, senderType: ChatSenderType.AGENT, clientMessageId: input.clientMessageId,
        } }, select: { id: true, content: true, senderAgentId: true },
      });
      if (existing) {
        if (existing.senderAgentId !== input.staffAccountId || existing.content !== input.content.trim()) {
          throw new AppError("Client message ID has already been used", 409);
        }
        throw new AppError("This message has already been submitted", 409);
      }
      const created = await tx.chatMessage.create({
        data: {
          conversationId: input.conversationId, senderType: ChatSenderType.AGENT,
          senderAgentId: input.staffAccountId, content: input.content.trim() || "Please see the attached file(s).",
          clientMessageId: input.clientMessageId,
          attachments: { create: files.map((file, index) => ({
            conversation: { connect: { id: input.conversationId } },
            originalName: file.safeName,
            mimeType: file.detectedMime, sizeBytes: file.buffer.length, storageKey: keys[index]!,
          })) },
        },
        include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } }, senderAgent: { select: { id: true, firstName: true, lastName: true } } },
      });
      await tx.$executeRaw`UPDATE "chat_conversations" SET "last_message_at" = GREATEST("last_message_at", ${created.createdAt}) WHERE "id" = ${input.conversationId}::uuid`;
      return created;
    });
    emitChatMessage(message);
    return message;
  } catch (error) {
    await Promise.all(keys.map((key) => deleteChatAttachmentObject(key).catch(() => undefined)));
    throw error;
  }
}

export async function getCustomerChatAttachment(owner: ChatOwner, conversationId: string, attachmentId: string) {
  const attachment = await prisma.chatMessageAttachment.findFirst({
    where: { id: attachmentId, conversationId, conversation: ownerWhere(owner) },
    select: { storageKey: true, originalName: true, mimeType: true },
  });
  if (!attachment) throw new AppError("Attachment not found", 404);
  return { ...await getChatAttachmentObject(attachment.storageKey), originalName: attachment.originalName, mimeType: attachment.mimeType };
}

export async function getStaffChatAttachment(
  conversationId: string,
  attachmentId: string,
  staffAccountId: string,
  isBusinessOwner = false,
) {
  const conversation = await prisma.chatConversation.findFirst({
    where: { id: conversationId, ...(isBusinessOwner ? {} : { assignedAgentId: staffAccountId }) },
    select: { id: true },
  });
  if (!conversation) throw new AppError("Attachment not found", 404);

  const attachment = await prisma.chatMessageAttachment.findFirst({
    where: { id: attachmentId, conversationId },
    select: { storageKey: true, originalName: true, mimeType: true },
  });
  if (!attachment) throw new AppError("Attachment not found", 404);
  return { ...await getChatAttachmentObject(attachment.storageKey), originalName: attachment.originalName, mimeType: attachment.mimeType };
}
