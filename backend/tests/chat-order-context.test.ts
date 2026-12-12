import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  orderFindFirst: vi.fn(),
  conversationCreate: vi.fn(),
}));

vi.mock("../src/infrastructure/prisma/client", () => ({
  default: {
    order: { findFirst: mocks.orderFindFirst },
    chatConversation: { create: mocks.conversationCreate },
  },
}));

vi.mock("../src/modules/notifications/notification-outbox.publisher", () => ({
  publishNotificationEvent: vi.fn(),
}));

vi.mock("../src/modules/chat/chat-realtime.events", () => ({
  emitChatConversationStatus: vi.fn(),
  emitChatMessage: vi.fn(),
}));

import { createConversation } from "../src/modules/chat/chat.service";
import { hashGuestOrderAccessToken } from "../src/modules/orders/guest-order-access";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const GUEST_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const TOKEN = "a".repeat(64);

describe("chat conversation order context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.orderFindFirst.mockResolvedValue({ id: ORDER_ID });
    mocks.conversationCreate.mockResolvedValue({
      id: "44444444-4444-4444-8444-444444444444",
      orderId: ORDER_ID,
      status: "BOT_ACTIVE",
    });
  });

  it("links a registered customer's own order", async () => {
    await createConversation(
      { type: "CUSTOMER", id: CUSTOMER_ID },
      { orderId: ORDER_ID },
    );

    expect(mocks.orderFindFirst).toHaveBeenCalledWith({
      where: { id: ORDER_ID, userId: CUSTOMER_ID },
      select: { id: true },
    });
    expect(mocks.conversationCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ customerUserId: CUSTOMER_ID, orderId: ORDER_ID }),
    }));
  });

  it("does not reveal or link another customer's order", async () => {
    mocks.orderFindFirst.mockResolvedValue(null);

    await expect(createConversation(
      { type: "CUSTOMER", id: CUSTOMER_ID },
      { orderId: ORDER_ID },
    )).rejects.toMatchObject({ statusCode: 404 });

    expect(mocks.conversationCreate).not.toHaveBeenCalled();
  });

  it("links a guest order only with its valid unrevoked access token", async () => {
    await createConversation(
      { type: "GUEST", id: GUEST_SESSION_ID },
      { orderId: ORDER_ID, guestOrderAccessToken: TOKEN },
    );

    expect(mocks.orderFindFirst).toHaveBeenCalledWith({
      where: {
        id: ORDER_ID,
        guestAccessTokenHash: hashGuestOrderAccessToken(TOKEN),
        guestAccessTokenExpiresAt: { gt: expect.any(Date) },
        guestAccessTokenRevokedAt: null,
        userId: null,
      },
      select: { id: true },
    });
    expect(mocks.conversationCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ guestSessionId: GUEST_SESSION_ID, orderId: ORDER_ID }),
    }));
  });

  it("rejects guest order association without a valid access token", async () => {
    await expect(createConversation(
      { type: "GUEST", id: GUEST_SESSION_ID },
      { orderId: ORDER_ID },
    )).rejects.toMatchObject({ statusCode: 404 });

    expect(mocks.orderFindFirst).not.toHaveBeenCalled();
    expect(mocks.conversationCreate).not.toHaveBeenCalled();
  });

  it("still supports conversations without an order", async () => {
    await createConversation({ type: "CUSTOMER", id: CUSTOMER_ID });

    expect(mocks.orderFindFirst).not.toHaveBeenCalled();
    expect(mocks.conversationCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ customerUserId: CUSTOMER_ID }),
    }));
    expect(mocks.conversationCreate.mock.calls[0]?.[0].data.orderId).toBeUndefined();
  });
});
