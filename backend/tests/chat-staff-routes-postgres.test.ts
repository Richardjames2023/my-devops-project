import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Staff chat route tests may only use shop_db_test");
}

process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET ??= "staff-chat-routes-test-secret-at-least-32-characters";
process.env.CORS_ORIGIN ??= "http://localhost:3000";
process.env.EMAIL_DELIVERY_ENABLED = "false";
process.env.NODE_ENV = "test";

const pool = new Pool({ connectionString: databaseUrl, max: 4 });
const [
  { default: app },
  { generateAccessToken },
  { createConversation, requestHumanHandoff, sendCustomerMessage },
  { updateChatAgentPresence },
  { disconnectDatabase },
] = await Promise.all([
  import("../src/app"),
  import("../src/common/utils/jwt"),
  import("../src/modules/chat/chat.service"),
  import("../src/modules/chat/staff-chat.service"),
  import("../src/infrastructure/prisma/client"),
]);

type Identity = "CUSTOMER" | "STAFF";
type Actor = { id: string; token: string };

const customerIds: string[] = [];
const staffIds: string[] = [];
const roleIds: string[] = [];
const rolePermissionIds: string[] = [];
const conversationIds: string[] = [];
const permissionNames = ["chat.read", "chat.assign"] as const;

async function ensureChatPermissions(): Promise<Map<string, string>> {
  for (const name of permissionNames) {
    await pool.query(
      `INSERT INTO permissions (id, name, "createdAt")
       VALUES ($1, $2, NOW()) ON CONFLICT (name) DO NOTHING`,
      [randomUUID(), name],
    );
  }

  const result = await pool.query(
    "SELECT id, name FROM permissions WHERE name = ANY($1::text[])",
    [[...permissionNames]],
  );
  return new Map(result.rows.map((row: { id: string; name: string }) => [row.name, row.id]));
}

async function createActor(input: {
  identityType: Identity;
  permissions?: string[];
  status?: "ACTIVE" | "SUSPENDED";
  roleName?: string;
}): Promise<Actor> {
  const id = randomUUID();

  if (input.identityType === "CUSTOMER") {
    customerIds.push(id);
    await pool.query(
      `INSERT INTO users
       (id, email, "passwordHash", "firstName", "lastName", "createdAt", "updatedAt")
       VALUES ($1, $2, 'test-hash', 'Chat', 'Customer', NOW(), NOW())`,
      [id, `chat-route-${id}@test.local`],
    );
  } else {
    staffIds.push(id);
    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'Route', 'Agent', $3, NOW(), NOW())`,
      [id, `chat-route-${id}@test.local`, input.status ?? "ACTIVE"],
    );

    const roleName = input.roleName ?? `CHAT_ROUTE_TEST_${randomUUID().replace(/-/g, "")}`;
    const existingRole = await pool.query("SELECT id FROM roles WHERE name = $1", [roleName]);
    let roleId: string;
    const createdRole = existingRole.rows.length === 0;
    if (createdRole) {
      roleId = randomUUID();
      roleIds.push(roleId);
      await pool.query(
        `INSERT INTO roles (id, name, "createdAt", "updatedAt")
         VALUES ($1, $2, NOW(), NOW())`,
        [roleId, roleName],
      );
    } else {
      roleId = existingRole.rows[0].id as string;
    }

    const permissions = await ensureChatPermissions();
    // Reused seeded roles must receive any grants required by this fixture too.
    // authorize() deliberately resolves permissions from the database, never
    // from the JWT claims generated below.
    for (const permissionName of input.permissions ?? []) {
      const permissionId = permissions.get(permissionName);
      if (!permissionId) throw new Error(`Permission ${permissionName} is unavailable`);
      const existingGrant = await pool.query(
        'SELECT id FROM role_permissions WHERE "roleId" = $1 AND "permissionId" = $2',
        [roleId, permissionId],
      );
      if (existingGrant.rows.length === 0) {
        const grantId = randomUUID();
        rolePermissionIds.push(grantId);
        await pool.query(
          `INSERT INTO role_permissions (id, "roleId", "permissionId", "createdAt")
           VALUES ($1, $2, $3, NOW())`,
          [grantId, roleId, permissionId],
        );
      }
    }

    await pool.query(
      `INSERT INTO staff_account_roles (id, "staffAccountId", "roleId", "assignedAt")
       VALUES ($1, $2, $3, NOW())`,
      [randomUUID(), id, roleId],
    );
  }

  return {
    id,
    token: generateAccessToken({
      sub: id,
      identityType: input.identityType,
      // Deliberately include claimed permissions in the JWT. authorize()
      // must resolve the current database grants instead of trusting these.
      roles: input.identityType === "STAFF" ? ["BUSINESS_OWNER"] : ["CUSTOMER"],
      permissions: ["chat.read", "chat.assign"],
    }),
  };
}

async function createWaitingConversation(customer: Actor): Promise<string> {
  const conversation = await createConversation({
    type: "CUSTOMER",
    id: customer.id,
  });
  conversationIds.push(conversation.id);
  await requestHumanHandoff(
    { type: "CUSTOMER", id: customer.id },
    conversation.id,
  );
  return conversation.id;
}

describe("Staff chat HTTP routes (PostgreSQL)", () => {
  let customer: Actor;
  let fullyAuthorizedStaff: Actor;
  let readOnlyStaff: Actor;
  let unauthorizedStaff: Actor;
  let suspendedStaff: Actor;
  let businessOwner: Actor;
  let conversationId: string;

  beforeAll(async () => {
    const database = await pool.query("SELECT current_database() AS name");
    if (database.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: staff chat route tests require shop_db_test");
    }

    await ensureChatPermissions();
    [customer, fullyAuthorizedStaff, readOnlyStaff, unauthorizedStaff, suspendedStaff, businessOwner] =
      await Promise.all([
        createActor({ identityType: "CUSTOMER" }),
        createActor({ identityType: "STAFF", permissions: ["chat.read", "chat.assign"] }),
        createActor({ identityType: "STAFF", permissions: ["chat.read"] }),
        createActor({ identityType: "STAFF" }),
        createActor({
          identityType: "STAFF",
          permissions: ["chat.read", "chat.assign"],
          status: "SUSPENDED",
        }),
        createActor({ identityType: "STAFF", permissions: ["chat.read", "chat.assign"], roleName: "BUSINESS_OWNER" }),
      ]);

    conversationId = await createWaitingConversation(customer);
    await pool.query('UPDATE chat_conversations SET "assigned_agent_id" = $2 WHERE id = $1', [conversationId, readOnlyStaff.id]);
  });

  afterAll(async () => {
    try {
      if (rolePermissionIds.length) {
        await pool.query("DELETE FROM role_permissions WHERE id = ANY($1::uuid[])", [rolePermissionIds]);
      }
      if (conversationIds.length) {
        await pool.query(
          "DELETE FROM chat_conversations WHERE id = ANY($1::uuid[])",
          [conversationIds],
        );
      }
      if (staffIds.length) {
        await pool.query(
          'DELETE FROM staff_account_roles WHERE "staffAccountId" = ANY($1::uuid[])',
          [staffIds],
        );
        await pool.query("DELETE FROM staff_accounts WHERE id = ANY($1::uuid[])", [staffIds]);
      }
      if (roleIds.length) {
        await pool.query(
          'DELETE FROM role_permissions WHERE "roleId" = ANY($1::uuid[])',
          [roleIds],
        );
        await pool.query("DELETE FROM roles WHERE id = ANY($1::uuid[])", [roleIds]);
      }
      if (customerIds.length) {
        await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [customerIds]);
      }
    } finally {
      await disconnectDatabase();
      await pool.end();
    }
  });

  it("requires authentication and rejects customer identities", async () => {
    await request(app).get("/api/v1/staff/chat/conversations").expect(401);

    await request(app)
      .get("/api/v1/staff/chat/conversations")
      .set("Authorization", `Bearer ${customer.token}`)
      .expect(403);
  });

  it("resolves chat.read from active database role grants, not JWT claims", async () => {
    await request(app)
      .get("/api/v1/staff/chat/conversations")
      .set("Authorization", `Bearer ${unauthorizedStaff.token}`)
      .expect(403);

    await request(app)
      .get("/api/v1/staff/chat/usage")
      .set("Authorization", `Bearer ${unauthorizedStaff.token}`)
      .expect(403);

    await request(app)
      .get("/api/v1/staff/chat/usage")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(403);

    const usageReport = await request(app)
      .get("/api/v1/staff/chat/usage")
      .set("Authorization", `Bearer ${businessOwner.token}`)
      .expect(200);

    expect(usageReport.body.data).toMatchObject({
      currency: "USD",
      totals: {
        attempts: expect.any(Number),
        succeededAttempts: expect.any(Number),
        failedAttempts: expect.any(Number),
      },
      byProviderModel: expect.any(Array),
    });
    expect(usageReport.body.data).not.toHaveProperty("customerIds");

    await request(app)
      .get("/api/v1/staff/chat/usage?from=not-a-date")
      .set("Authorization", `Bearer ${businessOwner.token}`)
      .expect(400);

    const response = await request(app)
      .get("/api/v1/staff/chat/conversations")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(response.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: conversationId,
          status: "WAITING_FOR_AGENT",
        }),
      ]),
    );

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events`)
      .set("Authorization", `Bearer ${unauthorizedStaff.token}`)
      .expect(403);

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events`)
      .set("Authorization", `Bearer ${customer.token}`)
      .expect(403);

    const firstPage = await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events?after=0&limit=1`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(firstPage.body.data.items).toHaveLength(1);
    expect(firstPage.body.data.items[0]).toMatchObject({
      sequence: 1,
      event: "chat:message:new",
    });
    expect(firstPage.body.data.hasMore).toBe(true);
    expect(firstPage.body.data.nextCursor).toBe(1);

    const secondPage = await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events?after=1&limit=10`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(secondPage.body.data.items.map((item: { sequence: number }) => item.sequence))
      .toEqual([2, 3]);
    expect(secondPage.body.data.items.map((item: { event: string }) => item.event)).toEqual([
      "chat:conversation:status",
      "chat:message:new",
    ]);
    expect(secondPage.body.data.hasMore).toBe(false);
    expect(secondPage.body.data.nextCursor).toBeNull();

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events?after=999`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(400);

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}/events?limit=101`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(400);

    await request(app)
      .get("/api/v1/staff/chat/conversations/not-a-uuid/events")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(400);
  });

  it("protects transcript retrieval and validates route parameters and query limits", async () => {
    const transcript = await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}?messageLimit=10`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(transcript.body.data.conversation).toMatchObject({
      id: conversationId,
      status: "WAITING_FOR_AGENT",
    });
    expect(transcript.body.data.conversation.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ eventType: "HANDOFF_REQUESTED" }),
      ]),
    );

    await request(app)
      .get("/api/v1/staff/chat/conversations/not-a-uuid")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(400);

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${conversationId}?messageLimit=101`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(400);
  });

  it("filters unread conversations server-side and paginates in the selected activity order", async () => {
    const fixtures = await Promise.all([
      createActor({ identityType: "CUSTOMER" }),
      createActor({ identityType: "CUSTOMER" }),
      createActor({ identityType: "CUSTOMER" }),
    ]);
    const ids = await Promise.all(fixtures.map(createWaitingConversation));
    await Promise.all(ids.map((id) => pool.query('UPDATE chat_conversations SET "assigned_agent_id" = $2 WHERE id = $1', [id, readOnlyStaff.id])));
    const fixtureTimes = [
      "2024-01-01T00:00:00.000Z",
      "2024-01-02T00:00:00.000Z",
      "2024-01-03T00:00:00.000Z",
    ];

    for (let index = 0; index < fixtures.length; index += 1) {
      await pool.query(
        'UPDATE users SET "firstName" = \'QueueFixture\' WHERE id = $1',
        [fixtures[index].id],
      );
      await sendCustomerMessage(
        { type: "CUSTOMER", id: fixtures[index].id },
        ids[index],
        { content: `Unread queue fixture ${index}`, clientMessageId: randomUUID() },
      );
      await pool.query(
        'UPDATE chat_conversations SET "last_message_at" = $2::timestamptz WHERE id = $1',
        [ids[index], fixtureTimes[index]],
      );
    }

    await request(app)
      .post(`/api/v1/staff/chat/conversations/${ids[1]}/read`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    const allSorted = await request(app)
      .get("/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&search=QueueFixture&limit=3&sort=OLDEST")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(allSorted.body.data.items.map((item: { id: string }) => item.id)).toEqual(ids);
    expect(allSorted.body.data.counts.waiting).toBe(3);

    const newestSorted = await request(app)
      .get("/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&search=QueueFixture&limit=3&sort=NEWEST")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);
    expect(newestSorted.body.data.items.map((item: { id: string }) => item.id)).toEqual([...ids].reverse());

    const unreadFirstPage = await request(app)
      .get("/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&search=QueueFixture&unreadOnly=true&sort=OLDEST&limit=1")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(unreadFirstPage.body.data.items.map((item: { id: string }) => item.id)).toEqual([ids[0]]);
    expect(unreadFirstPage.body.data.items[0].unreadCount).toBe(1);
    expect(unreadFirstPage.body.data.counts.waiting).toBe(3);
    expect(unreadFirstPage.body.data.nextCursor).toBe(ids[0]);

    const unreadSecondPage = await request(app)
      .get(`/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&search=QueueFixture&unreadOnly=true&sort=OLDEST&limit=1&cursor=${unreadFirstPage.body.data.nextCursor}`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);

    expect(unreadSecondPage.body.data.items.map((item: { id: string }) => item.id)).toEqual([ids[2]]);
    expect(unreadSecondPage.body.data.items[0].unreadCount).toBe(1);
    expect(unreadSecondPage.body.data.nextCursor).toBeNull();
  });

  it("hides unassigned and other-agent conversations from support staff while the business owner can see them", async () => {
    const otherCustomer = await createActor({ identityType: "CUSTOMER" });
    const unassignedId = await createWaitingConversation(otherCustomer);
    const otherAgentCustomer = await createActor({ identityType: "CUSTOMER" });
    const otherAgentConversationId = await createWaitingConversation(otherAgentCustomer);
    await pool.query('UPDATE chat_conversations SET "assigned_agent_id" = $2 WHERE id = $1', [otherAgentConversationId, fullyAuthorizedStaff.id]);

    const supportInbox = await request(app)
      .get("/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&assignment=ALL")
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(200);
    expect(supportInbox.body.data.items.some((item: { id: string }) => item.id === unassignedId)).toBe(false);
    expect(supportInbox.body.data.items.some((item: { id: string }) => item.id === otherAgentConversationId)).toBe(false);

    await request(app)
      .get(`/api/v1/staff/chat/conversations/${unassignedId}`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(404);
    await request(app)
      .post(`/api/v1/staff/chat/conversations/${unassignedId}/read`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(404);
    await request(app)
      .get(`/api/v1/staff/chat/conversations/${unassignedId}/events`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(404);

    const managerInbox = await request(app)
      .get("/api/v1/staff/chat/conversations?status=WAITING_FOR_AGENT&assignment=ALL")
      .set("Authorization", `Bearer ${businessOwner.token}`)
      .expect(200);
    expect(managerInbox.body.data.items.some((item: { id: string }) => item.id === unassignedId)).toBe(true);
    expect(managerInbox.body.data.items.some((item: { id: string }) => item.id === otherAgentConversationId)).toBe(true);
  });

  it("requires chat.assign and refuses inactive staff even when the token claims permission", async () => {
    await request(app)
      .post(`/api/v1/staff/chat/conversations/${conversationId}/assign`)
      .set("Authorization", `Bearer ${readOnlyStaff.token}`)
      .expect(403);

    await request(app)
      .get("/api/v1/staff/chat/conversations")
      .set("Authorization", `Bearer ${suspendedStaff.token}`)
      .expect(401);
  });

  it("allows only the business owner to claim an unassigned conversation", async () => {
    const unassignedId = await createWaitingConversation(customer);
    await updateChatAgentPresence(fullyAuthorizedStaff.id, "AVAILABLE");
    await request(app)
      .post(`/api/v1/staff/chat/conversations/${unassignedId}/assign`)
      .set("Authorization", `Bearer ${fullyAuthorizedStaff.token}`)
      .expect(403);

    await updateChatAgentPresence(businessOwner.id, "AVAILABLE");
    const response = await request(app)
      .post(`/api/v1/staff/chat/conversations/${unassignedId}/assign`)
      .set("Authorization", `Bearer ${businessOwner.token}`)
      .expect(200);

    expect(response.body.data.conversation).toMatchObject({
      id: unassignedId,
      status: "HUMAN_ACTIVE",
      assignedAgentId: businessOwner.id,
    });
  });
});
