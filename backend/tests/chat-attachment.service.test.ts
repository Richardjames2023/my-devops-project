import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatConversationStatus, ChatSenderType } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  conversationFindFirst: vi.fn(),
  messageFindUnique: vi.fn(),
  messageCreate: vi.fn(),
  conversationUpdate: vi.fn(),
  attachmentFindFirst: vi.fn(),
  putObject: vi.fn(),
  getObject: vi.fn(),
  deleteObject: vi.fn(),
  emitMessage: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({
  default: {
    chatConversation: {
      findFirst: mocks.conversationFindFirst,
      update: mocks.conversationUpdate,
    },
    chatMessage: {
      findUnique: mocks.messageFindUnique,
      create: mocks.messageCreate,
    },
    chatMessageAttachment: {
      findFirst: mocks.attachmentFindFirst,
    },
    $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        chatMessage: {
          findUnique: mocks.messageFindUnique,
          create: mocks.messageCreate,
        },
        chatConversation: { update: mocks.conversationUpdate },
        $executeRaw: vi.fn(),
      }),
    ),
  },
}));

vi.mock("../src/modules/chat/chat-attachment-storage", () => ({
  createChatAttachmentStorageKey: vi.fn(() => "support-chat/conversation/file.pdf"),
  putChatAttachmentObject: mocks.putObject,
  getChatAttachmentObject: mocks.getObject,
  deleteChatAttachmentObject: mocks.deleteObject,
}));

vi.mock("../src/modules/chat/chat-realtime.events", () => ({
  emitChatMessage: mocks.emitMessage,
}));

import {
  getCustomerChatAttachment,
  getStaffChatAttachment,
  sendCustomerMessageWithAttachments,
  sendStaffMessageWithAttachments,
} from "../src/modules/chat/chat-attachment.service";

const customer = { type: "CUSTOMER" as const, id: "11111111-1111-4111-8111-111111111111" };
const guest = { type: "GUEST" as const, id: "22222222-2222-4222-8222-222222222222" };
const conversationId = "33333333-3333-4333-8333-333333333333";
const staffAccountId = "44444444-4444-4444-8444-444444444444";
const clientMessageId = "55555555-5555-4555-8555-555555555555";
const messageId = "66666666-6666-4666-8666-666666666666";
const attachmentId = "77777777-7777-4777-8777-777777777777";
const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");

function incomingFile(overrides: Partial<{
  buffer: Buffer; originalname: string; mimetype: string; size: number;
}> = {}) {
  const buffer = overrides.buffer ?? pdf;
  return {
    buffer,
    originalname: overrides.originalname ?? "invoice.pdf",
    mimetype: overrides.mimetype ?? "application/pdf",
    size: overrides.size ?? buffer.length,
  };
}

function createdMessage() {
  return {
    id: messageId,
    conversationId,
    senderType: ChatSenderType.CUSTOMER,
    content: "Please see the attached file(s).",
    createdAt: new Date("2026-12-13T10:00:00.000Z"),
    attachments: [{
      id: attachmentId,
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdf.length,
      createdAt: new Date("2026-12-13T10:00:00.000Z"),
    }],
  };
}

describe("chat attachment service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.conversationFindFirst.mockResolvedValue({ id: conversationId });
    mocks.messageFindUnique.mockResolvedValue(null);
    mocks.putObject.mockResolvedValue(undefined);
    mocks.deleteObject.mockResolvedValue(undefined);
    mocks.conversationUpdate.mockResolvedValue({});
    mocks.messageCreate.mockResolvedValue(createdMessage());
    mocks.getObject.mockResolvedValue({ body: pdf, contentType: "application/pdf" });
    mocks.attachmentFindFirst.mockResolvedValue({
      storageKey: "private/file.pdf",
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
    });
  });

  it("accepts a valid PDF, stores it privately, persists attachment metadata and emits the message", async () => {
    const result = await sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "",
      clientMessageId,
      files: [incomingFile()],
    });

    expect(mocks.conversationFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: conversationId,
        customerUserId: customer.id,
        status: { not: ChatConversationStatus.CLOSED },
      }),
    }));
    expect(mocks.putObject).toHaveBeenCalledWith(expect.objectContaining({
      body: pdf,
      contentType: "application/pdf",
    }));
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        content: "Please see the attached file(s).",
        senderType: ChatSenderType.CUSTOMER,
        attachments: { create: [expect.objectContaining({
          originalName: "invoice.pdf",
          mimeType: "application/pdf",
          storageKey: "support-chat/conversation/file.pdf",
        })] },
      }),
    }));
    expect(mocks.conversationUpdate).toHaveBeenCalled();
    expect(mocks.emitMessage).toHaveBeenCalledWith(result);
  });

  it("uses guest-session ownership when the sender is a guest", async () => {
    await sendCustomerMessageWithAttachments({
      owner: guest,
      conversationId,
      content: "See attached",
      clientMessageId,
      files: [incomingFile()],
    });

    expect(mocks.conversationFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ guestSessionId: guest.id }),
    }));
  });

  it("rejects more than five files before storage or database writes", async () => {
    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "Files",
      clientMessageId,
      files: Array.from({ length: 6 }, () => incomingFile()),
    })).rejects.toThrow("You can attach up to 5 files per message");

    expect(mocks.putObject).not.toHaveBeenCalled();
    expect(mocks.messageCreate).not.toHaveBeenCalled();
  });

  it("rejects a MIME type that does not match the detected file signature", async () => {
    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "File",
      clientMessageId,
      files: [incomingFile({ mimetype: "image/png" })],
    })).rejects.toThrow("Only valid JPEG, PNG, WebP, and PDF files are allowed");

    expect(mocks.putObject).not.toHaveBeenCalled();
  });

  it("rejects files at or above the 10 MB limit", async () => {
    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "File",
      clientMessageId,
      files: [incomingFile({ size: 10 * 1024 * 1024 })],
    })).rejects.toThrow("Each attachment must be smaller than 10 MB");

    expect(mocks.putObject).not.toHaveBeenCalled();
  });

  it("rejects an empty message with no attachments", async () => {
    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "  ",
      clientMessageId,
      files: [],
    })).rejects.toThrow("Add a message or attach a file");
  });

  it("rejects uploads when the conversation is not owned by the customer or is closed", async () => {
    mocks.conversationFindFirst.mockResolvedValue(null);

    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "File",
      clientMessageId,
      files: [incomingFile()],
    })).rejects.toThrow("Conversation not found or closed");

    expect(mocks.putObject).not.toHaveBeenCalled();
  });

  it("returns the existing customer message for an idempotent retry without uploading again", async () => {
    const existing = createdMessage();
    mocks.messageFindUnique.mockResolvedValue(existing);

    const result = await sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "",
      clientMessageId,
      files: [incomingFile()],
    });

    expect(result).toBe(existing);
    expect(mocks.putObject).not.toHaveBeenCalled();
    expect(mocks.messageCreate).not.toHaveBeenCalled();
  });

  it("deletes uploaded objects if the database transaction fails", async () => {
    mocks.messageCreate.mockRejectedValue(new Error("Database unavailable"));

    await expect(sendCustomerMessageWithAttachments({
      owner: customer,
      conversationId,
      content: "File",
      clientMessageId,
      files: [incomingFile()],
    })).rejects.toThrow("Database unavailable");

    expect(mocks.deleteObject).toHaveBeenCalledWith("support-chat/conversation/file.pdf");
  });

  it("allows only the assigned staff agent to send attachments in an active conversation", async () => {
    mocks.conversationFindFirst.mockResolvedValue(null);

    await expect(sendStaffMessageWithAttachments({
      conversationId,
      staffAccountId,
      content: "Reply",
      clientMessageId,
      files: [incomingFile()],
    })).rejects.toThrow("Only the assigned agent can reply to an active conversation");

    expect(mocks.putObject).not.toHaveBeenCalled();
  });

  it("uploads staff attachments and records the staff sender", async () => {
    mocks.conversationFindFirst.mockResolvedValue({ id: conversationId });
    mocks.messageCreate.mockResolvedValue({
      ...createdMessage(),
      senderType: ChatSenderType.AGENT,
      senderAgentId: staffAccountId,
    });

    await sendStaffMessageWithAttachments({
      conversationId,
      staffAccountId,
      content: "Please see this document",
      clientMessageId,
      files: [incomingFile()],
    });

    expect(mocks.conversationFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: conversationId,
        assignedAgentId: staffAccountId,
        status: ChatConversationStatus.HUMAN_ACTIVE,
      },
    }));
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        senderType: ChatSenderType.AGENT,
        senderAgentId: staffAccountId,
      }),
    }));
  });

  it("scopes customer attachment downloads to the owner's conversation", async () => {
    const result = await getCustomerChatAttachment(customer, conversationId, attachmentId);

    expect(mocks.attachmentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: attachmentId,
        conversationId,
        conversation: { customerUserId: customer.id },
      },
    }));
    expect(result).toEqual({
      body: pdf,
      contentType: "application/pdf",
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
    });
  });

  it("returns 404 for an attachment not belonging to the customer", async () => {
    mocks.attachmentFindFirst.mockResolvedValue(null);

    await expect(getCustomerChatAttachment(customer, conversationId, attachmentId))
      .rejects.toThrow("Attachment not found");
    expect(mocks.getObject).not.toHaveBeenCalled();
  });

  it("retrieves staff attachments by conversation and attachment ID", async () => {
    const result = await getStaffChatAttachment(conversationId, attachmentId, staffAccountId);

    expect(mocks.conversationFindFirst).toHaveBeenCalledWith({
      where: { id: conversationId, assignedAgentId: staffAccountId },
      select: { id: true },
    });
    expect(mocks.attachmentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: attachmentId, conversationId },
    }));
    expect(result.body).toEqual(pdf);
  });
});
