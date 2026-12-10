import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Chat waiting-time tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET ??= "chat-waiting-time-test-secret-at-least-32";
process.env.CORS_ORIGIN ??= "http://localhost:3000";
process.env.EMAIL_DELIVERY_ENABLED = "false";
process.env.NODE_ENV = "test";

const pool = new Pool({ connectionString: databaseUrl, max: 3 });
const [{ createConversation, requestHumanHandoff }, { processChatWaitingTimeBatch }, { default: prisma, disconnectDatabase }] = await Promise.all([
  import("../src/modules/chat/chat.service"),
  import("../src/modules/chat/chat-waiting-time.service"),
  import("../src/infrastructure/prisma/client"),
]);

const customerIds: string[] = [];
const conversationIds: string[] = [];

async function createCustomer() {
  const id = randomUUID();
  customerIds.push(id);
  await pool.query(
    `INSERT INTO users
      (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
     VALUES ($1, $2, 'test-hash', 'Waiting', 'Customer', NOW(), NOW())`,
    [id, `chat-waiting-${id}@test.local`],
  );
  return { type: "CUSTOMER" as const, id };
}

async function ageHandoffEvent(conversationId: string) {
  const result = await prisma.chatEvent.updateMany({
    where: { conversationId, eventType: "HANDOFF_REQUESTED" },
    data: { createdAt: new Date(Date.now() - 11 * 60_000) },
  });
  expect(result.count).toBe(1);
}

describe("Chat waiting-time notifications (PostgreSQL)", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: chat waiting-time tests require shop_db_test");
    }
  });

  afterAll(async () => {
    if (conversationIds.length) {
      await pool.query(
        `DELETE FROM notification_outbox WHERE "aggregateType" = 'CHAT' AND "aggregateId" = ANY($1::text[])`,
        [conversationIds],
      );
      await pool.query("DELETE FROM chat_conversations WHERE id = ANY($1::uuid[])", [conversationIds]);
    }
    if (customerIds.length) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [customerIds]);
    }
    await disconnectDatabase();
    await pool.end();
  });

  it("queues 2, 5 and 10-minute actions once for conversations still waiting", async () => {
    const owner = await createCustomer();
    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);
    await requestHumanHandoff(owner, conversation.id);
    await ageHandoffEvent(conversation.id);

    const first = await processChatWaitingTimeBatch(100, { conversationId: conversation.id });
    expect(first).toMatchObject({ examined: 1, customerUpdates: 2, staffEscalations: 2 });

    const events = await prisma.notificationOutbox.findMany({
      where: {
        aggregateType: "CHAT",
        aggregateId: conversation.id,
        eventType: {
          in: ["chat.waiting_customer_update", "chat.waiting_staff_escalation"],
        },
      },
      orderBy: { eventKey: "asc" },
      select: { eventType: true, eventKey: true, payload: true },
    });
    expect(events).toHaveLength(4);
    expect(events.map((event) => event.eventType).sort()).toEqual([
      "chat.waiting_customer_update",
      "chat.waiting_customer_update",
      "chat.waiting_staff_escalation",
      "chat.waiting_staff_escalation",
    ]);
    expect(new Set(events.map((event) => event.eventKey)).size).toBe(4);

    const second = await processChatWaitingTimeBatch(100, { conversationId: conversation.id });
    expect(second).toMatchObject({ examined: 1, customerUpdates: 0, staffEscalations: 0 });
  });

  it("does not queue waiting-time actions after an agent has been assigned", async () => {
    const owner = await createCustomer();
    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);
    await requestHumanHandoff(owner, conversation.id);
    await ageHandoffEvent(conversation.id);
    await prisma.chatConversation.update({
      where: { id: conversation.id },
      data: { status: "HUMAN_ACTIVE" },
    });

    const result = await processChatWaitingTimeBatch(100, { conversationId: conversation.id });
    expect(result).toMatchObject({ examined: 0, customerUpdates: 0, staffEscalations: 0 });
  });
});
