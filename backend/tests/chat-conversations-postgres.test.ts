import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required");
}

if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Chat tests may only use shop_db_test");
}

process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET ??=
  "chat-conversations-test-secret-at-least-32-characters";
process.env.CORS_ORIGIN ??= "http://localhost:3000";
process.env.EMAIL_DELIVERY_ENABLED = "false";
process.env.NODE_ENV = "test";

const pool = new Pool({
  connectionString: databaseUrl,
  max: 3,
});

const [
  {
    createConversation,
    getConversation,
    listConversationMessages,
    listConversations,
    requestHumanHandoff,
    sendCustomerMessage,
    updateConversationLastMessageAt,
  },
  { default: prisma, disconnectDatabase },
] = await Promise.all([
  import("../src/modules/chat/chat.service"),
  import("../src/infrastructure/prisma/client"),
]);

const { processInactiveCustomerChatBatch } = await import("../src/modules/chat/chat-inactivity.service");

const customerIds: string[] = [];
const guestSessionIds: string[] = [];
const conversationIds: string[] = [];

async function createCustomerOwner() {
  const id = randomUUID();
  customerIds.push(id);

  await pool.query(
    `INSERT INTO users
      (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
     VALUES ($1, $2, 'test-hash', 'Chat', 'Customer', NOW(), NOW())`,
    [id, `chat-${id}@test.local`],
  );

  return {
    type: "CUSTOMER" as const,
    id,
  };
}

async function createGuestOwner() {
  const id = randomUUID();
  guestSessionIds.push(id);

  await pool.query(
    `INSERT INTO guest_sessions
      (id, "tokenHash", "expiresAt", "createdAt", "updatedAt")
     VALUES ($1, $2, NOW() + INTERVAL '1 day', NOW(), NOW())`,
    [id, randomUUID().replace(/-/g, "").padEnd(64, "a")],
  );

  return {
    type: "GUEST" as const,
    id,
  };
}

describe("Chat conversation foundation (PostgreSQL)", () => {
  beforeAll(async () => {
    const result = await pool.query(
      "SELECT current_database() AS name",
    );

    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error(
        "Safety check failed: chat tests require shop_db_test",
      );
    }
  });

  afterAll(async () => {
    if (conversationIds.length > 0) {
      await pool.query(
        `DELETE FROM notification_outbox
         WHERE "aggregateType" = 'CHAT' AND "aggregateId" = ANY($1::text[])`,
        [conversationIds],
      );
      await pool.query(
        "DELETE FROM chat_conversations WHERE id = ANY($1::uuid[])",
        [conversationIds],
      );
    }

    if (customerIds.length > 0) {
      await pool.query(
        "DELETE FROM users WHERE id = ANY($1::uuid[])",
        [customerIds],
      );
    }

    if (guestSessionIds.length > 0) {
      await pool.query(
        "DELETE FROM guest_sessions WHERE id = ANY($1::uuid[])",
        [guestSessionIds],
      );
    }

    await disconnectDatabase();
    await pool.end();
  });

  it("creates a customer conversation and prevents another customer from reading it", async () => {
    const owner = await createCustomerOwner();
    const otherOwner = await createCustomerOwner();

    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    expect(conversation.status).toBe("BOT_ACTIVE");

    await expect(
      getConversation(owner, conversation.id),
    ).resolves.toMatchObject({
      id: conversation.id,
      status: "BOT_ACTIVE",
    });

    await expect(
      getConversation(otherOwner, conversation.id),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    const listed = await listConversations(owner, 20);

    expect(
  listed.items.map((item: { id: string }) => item.id),
).toContain(conversation.id);

    const otherList = await listConversations(otherOwner, 20);

    expect(otherList.items).toHaveLength(0);
  });

  it("closes bot sessions after 30 minutes of inactivity and hides them from customers", async () => {
    const owner = await createCustomerOwner();
    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    await prisma.chatConversation.update({
      where: { id: conversation.id },
      data: {
        customerLastActivityAt: new Date(Date.now() - 31 * 60 * 1000),
        lastMessageAt: new Date(Date.now() - 31 * 60 * 1000),
      },
    });

    const result = await processInactiveCustomerChatBatch();
    // The batch may also close unrelated stale conversations in the shared test database.
    // Verify at least one closure here, then assert this test's conversation was closed below.
    expect(result.closed).toBeGreaterThanOrEqual(1);

    const closed = await getConversation(owner, conversation.id);
    expect(closed.status).toBe("CLOSED");

    const customerList = await listConversations(owner, 20);
    expect(customerList.items.map((item: { id: string }) => item.id))
      .not.toContain(conversation.id);

    const expiryMessage = await prisma.chatMessage.findFirst({
      where: {
        conversationId: conversation.id,
        senderType: "SYSTEM",
        content: { contains: "30 minutes of inactivity" },
      },
    });
    expect(expiryMessage).not.toBeNull();

    const closureEvent = await prisma.chatEvent.findFirst({
      where: {
        conversationId: conversation.id,
        eventType: "CONVERSATION_CLOSED",
        metadata: { path: ["source"], equals: "customer_inactivity" },
      },
    });
    expect(closureEvent).not.toBeNull();
  });

  it("persists customer messages idempotently and paginates history in chronological order", async () => {
    const owner = await createCustomerOwner();

    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    const clientMessageId = randomUUID();

    const first = await sendCustomerMessage(
      owner,
      conversation.id,
      {
        content: "I need help with my order.",
        clientMessageId,
      },
    );

    const retry = await sendCustomerMessage(
      owner,
      conversation.id,
      {
        content: "I need help with my order.",
        clientMessageId,
      },
    );

    expect(retry.id).toBe(first.id);

    await sendCustomerMessage(owner, conversation.id, {
      content: "It has not arrived yet.",
      clientMessageId: randomUUID(),
    });

    await pool.query(
      `UPDATE chat_messages
      SET created_at = created_at - INTERVAL '2 seconds'
      WHERE "conversation_id" = $1
        AND "sender_type" = 'SYSTEM'`,
      [conversation.id],
    );

    const firstPage = await listConversationMessages(
      owner,
      conversation.id,
      2,
    );


    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();

    expect(firstPage.items[0]?.createdAt.getTime())
      .toBeLessThanOrEqual(
        firstPage.items[1]?.createdAt.getTime() ?? 0,
      );

    const secondPage = await listConversationMessages(
      owner,
      conversation.id,
      2,
      firstPage.nextCursor ?? undefined,
    );

    expect(secondPage.items).toHaveLength(1);

    expect(secondPage.items[0]?.content).toContain(
      "Thanks for contacting",
    );

    expect(secondPage.nextCursor).toBeNull();

    const count = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM chat_messages
       WHERE "conversation_id" = $1
         AND "sender_type" = 'CUSTOMER'`,
      [conversation.id],
    );

    expect(count.rows[0].count).toBe(2);
  });

  it("never moves conversation activity backwards when an older message updates last", async () => {
    const owner = await createCustomerOwner();
    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    const now = Date.now();
    const olderMessageAt = new Date(now - 2_000);
    const newerMessageAt = new Date(now - 1_000);

    await prisma.chatConversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date(now - 10_000) },
    });

    let releaseOlderInsert!: () => void;
    let signalOlderTransactionReady!: () => void;
    const olderMayInsert = new Promise<void>((resolve) => {
      releaseOlderInsert = resolve;
    });
    const olderTransactionReady = new Promise<void>((resolve) => {
      signalOlderTransactionReady = resolve;
    });

    // Keep the older transaction open, but do not insert its message yet.
    // The realtime-event trigger serializes inserts by locking the conversation
    // row, so inserting here would intentionally block a newer message insert.
    const olderTransaction = prisma.$transaction(async (tx) => {
      signalOlderTransactionReady();
      await olderMayInsert;
      await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          senderType: "CUSTOMER",
          content: "Older message",
          clientMessageId: randomUUID(),
          createdAt: olderMessageAt,
        },
      });
      await updateConversationLastMessageAt(
        tx,
        conversation.id,
        olderMessageAt,
      );
    });

    await olderTransactionReady;

    await prisma.$transaction(async (tx) => {
      await tx.chatMessage.create({
        data: {
          conversationId: conversation.id,
          senderType: "CUSTOMER",
          content: "Newer message",
          clientMessageId: randomUUID(),
          createdAt: newerMessageAt,
        },
      });
      await updateConversationLastMessageAt(
        tx,
        conversation.id,
        newerMessageAt,
      );
    });

    releaseOlderInsert();
    await olderTransaction;

    const updated = await prisma.chatConversation.findUniqueOrThrow({
      where: { id: conversation.id },
      select: { lastMessageAt: true },
    });

    expect(updated.lastMessageAt).toEqual(newerMessageAt);
  });

  it("transitions a bot conversation to handoff once under concurrent requests", async () => {
    const owner = await createCustomerOwner();

    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    const results = await Promise.all([
      requestHumanHandoff(owner, conversation.id),
      requestHumanHandoff(owner, conversation.id),
    ]);

    expect(
      results.every(
        (result: { status: string }) =>
          result.status === "WAITING_FOR_AGENT",
      ),
    ).toBe(true);

    const events = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM chat_events
       WHERE "conversation_id" = $1
         AND "event_type" = 'HANDOFF_REQUESTED'`,
      [conversation.id],
    );

    expect(events.rows[0].count).toBe(1);

    const notificationEvents = await pool.query(
      `SELECT "eventType", "aggregateType", "aggregateId", payload
       FROM notification_outbox
       WHERE "eventType" = 'chat.handoff_requested'
         AND "aggregateId" = $1`,
      [conversation.id],
    );
    expect(notificationEvents.rows).toHaveLength(1);
    expect(notificationEvents.rows[0]).toMatchObject({
      eventType: "chat.handoff_requested",
      aggregateType: "CHAT",
      aggregateId: conversation.id,
      payload: { conversationId: conversation.id, source: "customer" },
    });

    const systemMessages = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM chat_messages
       WHERE "conversation_id" = $1
         AND "sender_type" = 'SYSTEM'
         AND content LIKE 'Your request is in the customer-care queue%'`,
      [conversation.id],
    );

    expect(systemMessages.rows[0].count).toBe(1);
  });

  it("supports guest-owned conversations through the existing guest-session relation", async () => {
    const owner = await createGuestOwner();

    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);

    await expect(
      getConversation(owner, conversation.id),
    ).resolves.toMatchObject({
      id: conversation.id,
      status: "BOT_ACTIVE",
    });

    await expect(
      getConversation(
        {
          type: "GUEST",
          id: randomUUID(),
        },
        conversation.id,
      ),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
