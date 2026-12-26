import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  deleteMany: vi.fn(),
  deleteObject: vi.fn(),
  loggerError: vi.fn(),
  loggerInfo: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({
  default: {
    chatConversation: {
      findMany: mocks.findMany,
      deleteMany: mocks.deleteMany,
    },
  },
}));

vi.mock("../src/modules/chat/chat-attachment-storage", () => ({
  deleteChatAttachmentObject: mocks.deleteObject,
}));

vi.mock("../src/config/logger", () => ({
  logger: {
    error: mocks.loggerError,
    info: mocks.loggerInfo,
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  getChatRetentionCutoff,
  processClosedChatRetentionBatch,
} from "../src/modules/chat/chat-retention.service";

describe("closed chat retention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not expire conversations before 6 PM Nigeria time", () => {
    expect(getChatRetentionCutoff(new Date("2026-12-13T16:59:59.000Z"))).toBeNull();
  });

  it("uses 6 PM Nigeria time as the same-day retention cutoff", () => {
    expect(getChatRetentionCutoff(new Date("2026-12-13T17:00:00.000Z"))).toEqual(
      new Date("2026-12-13T17:00:00.000Z"),
    );
  });

  it("continues to later pages when an earlier conversation's attachment deletion fails", async () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      attachments: [{ storageKey: `private-key-${index + 1}` }],
    }));

    mocks.findMany.mockImplementation(async (args: {
      where: { id?: { gt?: string } };
      take: number;
    }) => {
      const afterId = args.where.id?.gt;
      return rows
        .filter((row) => !afterId || row.id > afterId)
        .slice(0, args.take);
    });
    mocks.deleteObject.mockImplementation(async (key: string) => {
      if (key === "private-key-1") throw new Error("Temporary R2 failure");
    });
    mocks.deleteMany.mockResolvedValue({ count: 1 });

    const result = await processClosedChatRetentionBatch(
      new Date("2026-12-13T17:00:00.000Z"),
    );

    expect(result).toEqual({
      eligible: true,
      deleted: 100,
      failed: 1,
      scanned: 101,
    });
    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.findMany.mock.calls[1]?.[0].where.id.gt).toBe(rows[99]?.id);
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });
});
