import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Chat auto-assignment tests may only use shop_db_test");
}

process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET ??= "chat-auto-assignment-test-secret-at-least-32";
process.env.CORS_ORIGIN ??= "http://localhost:3000";
process.env.EMAIL_DELIVERY_ENABLED = "false";
process.env.NODE_ENV = "test";

const pool = new Pool({ connectionString: databaseUrl, max: 4 });
const [{ createConversation, requestHumanHandoff }, { processChatAutoAssignmentBatch }, { default: prisma, disconnectDatabase }, { updateChatAgentPresence }] = await Promise.all([
  import("../src/modules/chat/chat.service"),
  import("../src/modules/chat/chat-auto-assignment.service"),
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/chat/staff-chat.service"),
]);

const customerIds: string[] = [];
const staffIds: string[] = [];
const roleIds: string[] = [];
const conversationIds: string[] = [];

async function createCustomer() {
  const id = randomUUID();
  customerIds.push(id);
  await pool.query(
    `INSERT INTO users
      (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
     VALUES ($1, $2, 'test-hash', 'Queue', 'Customer', NOW(), NOW())`,
    [id, `chat-auto-customer-${id}@test.local`],
  );
  return { type: "CUSTOMER" as const, id };
}

async function createEligibleAgent(name: string) {
  const staffId = randomUUID();
  staffIds.push(staffId);
  await pool.query(
    `INSERT INTO staff_accounts
      (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, 'Agent', 'ACTIVE', NOW(), NOW())`,
    [staffId, `chat-auto-agent-${staffId}@test.local`, name],
  );

  const permissions = await Promise.all(["chat.read", "chat.assign"].map((name) => prisma.permission.upsert({
    where: { name }, create: { name }, update: {}, select: { id: true },
  })));
  const role = await prisma.role.create({
    data: {
      name: `chat-auto-test-${randomUUID()}`,
      permissions: { create: permissions.map(({ id }) => ({ permissionId: id })) },
    },
    select: { id: true },
  });
  roleIds.push(role.id);
  await prisma.staffAccountRole.create({
    data: { staffAccountId: staffId, roleId: role.id },
  });
  await updateChatAgentPresence(staffId, "AVAILABLE");
  return staffId;
}

describe("Chat automatic assignment (PostgreSQL)", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: chat auto-assignment tests require shop_db_test");
    }
  });

  afterAll(async () => {
    if (conversationIds.length) {
      await pool.query("DELETE FROM chat_conversations WHERE id = ANY($1::uuid[])", [conversationIds]);
    }
    if (customerIds.length) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [customerIds]);
    }
    if (staffIds.length) {
      await pool.query("DELETE FROM staff_accounts WHERE id = ANY($1::uuid[])", [staffIds]);
    }
    if (roleIds.length) {
      await pool.query("DELETE FROM roles WHERE id = ANY($1::uuid[])", [roleIds]);
    }
    await disconnectDatabase();
    await pool.end();
  });

  it("assigns queued conversations to eligible agents using least-loaded balancing", async () => {
    const firstAgent = await createEligibleAgent("First");
    const secondAgent = await createEligibleAgent("Second");

    const firstOwner = await createCustomer();
    const firstConversation = await createConversation(firstOwner);
    conversationIds.push(firstConversation.id);
    await requestHumanHandoff(firstOwner, firstConversation.id);

    const secondOwner = await createCustomer();
    const secondConversation = await createConversation(secondOwner);
    conversationIds.push(secondConversation.id);
    await requestHumanHandoff(secondOwner, secondConversation.id);

    const result = await processChatAutoAssignmentBatch(2);
    expect(result.assigned).toBe(2);

    const assigned = await prisma.chatConversation.findMany({
      where: { id: { in: conversationIds } },
      select: { id: true, status: true, assignedAgentId: true },
    });
    expect(assigned).toHaveLength(2);
    expect(assigned.every((item) => item.status === "HUMAN_ACTIVE")).toBe(true);
    expect(assigned.map((item) => item.assignedAgentId).sort()).toEqual([firstAgent, secondAgent].sort());

    const events = await prisma.chatEvent.findMany({
      where: {
        conversationId: { in: conversationIds },
        eventType: "AGENT_ASSIGNED",
      },
      select: { metadata: true },
    });
    expect(events).toHaveLength(2);
    expect(events.every((event) =>
      event.metadata !== null &&
      typeof event.metadata === "object" &&
      !Array.isArray(event.metadata) &&
      event.metadata.source === "automatic_assignment",
    )).toBe(true);
  });

  it("leaves a waiting conversation queued when no agent is eligible", async () => {
    // The preceding test creates eligible agents. Make their state explicitly
    // ineligible so this case does not depend on test execution order or leak
    // availability from another test.
    await prisma.chatAgentPresence.updateMany({
      where: { status: "AVAILABLE" },
      data: { status: "AWAY" },
    });

    const owner = await createCustomer();
    const conversation = await createConversation(owner);
    conversationIds.push(conversation.id);
    await requestHumanHandoff(owner, conversation.id);

    const result = await processChatAutoAssignmentBatch(1);
    expect(result.assigned).toBe(0);
    await expect(prisma.chatConversation.findUniqueOrThrow({
      where: { id: conversation.id },
      select: { status: true, assignedAgentId: true },
    })).resolves.toEqual({ status: "WAITING_FOR_AGENT", assignedAgentId: null });
  });
});
