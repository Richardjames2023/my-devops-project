import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Delivery-agent profile tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const [{ default: prisma, disconnectDatabase }, deliveryService, deliveryValidation] = await Promise.all([
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/delivery/delivery.service"),
  import("../src/modules/delivery/delivery.validation"),
]);

const { getDeliveryAgentProfile, updateDeliveryAgentProfile } = deliveryService;
const { updateDeliveryAgentProfileSchema } = deliveryValidation;
const suffix = randomUUID();
const agentAccountId = randomUUID();
const regularStaffId = randomUUID();

describe("PostgreSQL delivery-agent profile", () => {
  beforeAll(async () => {
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }

    await prisma.deliveryAgentAccount.create({
      data: {
        id: agentAccountId,
        email: `delivery-agent-${suffix}@test.local`,
        firstName: "Delivery",
        lastName: "Agent",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });

    await prisma.staffAccount.create({
      data: {
        id: regularStaffId,
        email: `regular-staff-${suffix}@test.local`,
        firstName: "Regular",
        lastName: "Staff",
        status: "ACTIVE",
      },
    });
  });

  afterAll(async () => {
    await prisma.deliveryAgentAccount.deleteMany({
      where: { id: agentAccountId },
    });
    await prisma.staffAccount.deleteMany({
      where: { id: regularStaffId },
    });
    await disconnectDatabase();
  });

  it("creates a stable default profile for an active, verified external delivery agent", async () => {
    const profile = await getDeliveryAgentProfile(agentAccountId);

    expect(profile).toMatchObject({
      staffAccountId: null,
      deliveryAgentAccountId: agentAccountId,
      agentCode: `CCB-AG-${agentAccountId.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      availabilityStatus: "OFFLINE",
      phone: null,
      photoUrl: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelationship: null,
      deliveryAgentAccount: {
        id: agentAccountId,
        firstName: "Delivery",
        lastName: "Agent",
        status: "ACTIVE",
      },
      hubAssignments: [],
      vehicles: [],
      shifts: [],
    });

    const repeated = await getDeliveryAgentProfile(agentAccountId);
    expect(repeated.id).toBe(profile.id);
    expect(await prisma.deliveryAgentProfile.count({
      where: { deliveryAgentAccountId: agentAccountId },
    })).toBe(1);
  });

  it("updates profile fields and persists nullable values", async () => {
    const updated = await updateDeliveryAgentProfile(agentAccountId, {
      phone: "+2348012345678",
      photoUrl: "https://example.test/agent-photo.jpg",
      emergencyContactName: "Ada Contact",
      emergencyContactPhone: "+2348098765432",
      emergencyContactRelationship: "Sibling",
    });

    expect(updated).toMatchObject({
      phone: "+2348012345678",
      photoUrl: "https://example.test/agent-photo.jpg",
      emergencyContactName: "Ada Contact",
      emergencyContactPhone: "+2348098765432",
      emergencyContactRelationship: "Sibling",
    });

    const cleared = await updateDeliveryAgentProfile(agentAccountId, {
      phone: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelationship: null,
    });

    expect(cleared).toMatchObject({
      phone: null,
      photoUrl: "https://example.test/agent-photo.jpg",
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelationship: null,
    });
  });

  it("does not expose an agent profile to an ordinary staff identity", async () => {
    await expect(getDeliveryAgentProfile(regularStaffId)).rejects.toMatchObject({
      statusCode: 404,
      message: "Delivery partner account not found",
    });
  });

  it("rejects inactive delivery-agent accounts", async () => {
    await prisma.deliveryAgentAccount.update({
      where: { id: agentAccountId },
      data: { status: "SUSPENDED" },
    });

    await expect(getDeliveryAgentProfile(agentAccountId)).rejects.toMatchObject({
      statusCode: 404,
      message: "Delivery partner account not found",
    });
  });

  it("rejects empty profile updates and protected identity fields", () => {
    expect(updateDeliveryAgentProfileSchema.safeParse({}).success).toBe(false);
    expect(updateDeliveryAgentProfileSchema.safeParse({
      firstName: "Changed",
      lastName: "Identity",
      email: "changed@example.test",
    }).success).toBe(false);
  });
});
