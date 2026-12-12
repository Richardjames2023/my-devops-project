import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Delivery-agent profile tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const [{ default: prisma, disconnectDatabase }, deliveryService] = await Promise.all([
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/delivery/delivery.service"),
]);

const { getDeliveryAgentProfile, updateDeliveryAgentProfile } = deliveryService;
const suffix = randomUUID();
const agentStaffId = randomUUID();
const regularStaffId = randomUUID();
const regularRoleId = randomUUID();
const regularRoleName = `TEST_REGULAR_STAFF_${suffix.replaceAll("-", "").toUpperCase()}`;

describe("PostgreSQL delivery-agent profile", () => {
  beforeAll(async () => {
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }

    const deliveryAgentRole = await prisma.role.findUnique({
      where: { name: "DELIVERY_AGENT" },
      select: { id: true },
    });
    if (!deliveryAgentRole) {
      throw new Error("The DELIVERY_AGENT role must exist in shop_db_test");
    }

    await prisma.role.create({
      data: { id: regularRoleId, name: regularRoleName },
    });
    await prisma.staffAccount.createMany({
      data: [
        {
          id: agentStaffId,
          email: `delivery-agent-${suffix}@test.local`,
          firstName: "Delivery",
          lastName: "Agent",
          status: "ACTIVE",
        },
        {
          id: regularStaffId,
          email: `regular-staff-${suffix}@test.local`,
          firstName: "Regular",
          lastName: "Staff",
          status: "ACTIVE",
        },
      ],
    });
    await prisma.staffAccountRole.createMany({
      data: [
        { staffAccountId: agentStaffId, roleId: deliveryAgentRole.id },
        { staffAccountId: regularStaffId, roleId: regularRoleId },
      ],
    });
  });

  afterAll(async () => {
    await prisma.staffAccount.deleteMany({
      where: { id: { in: [agentStaffId, regularStaffId] } },
    });
    await prisma.role.deleteMany({
      where: { id: regularRoleId },
    });
    await disconnectDatabase();
  });

  it("creates a stable default profile for an active delivery agent", async () => {
    const profile = await getDeliveryAgentProfile(agentStaffId);

    expect(profile).toMatchObject({
      staffAccountId: agentStaffId,
      agentCode: `CCB-AG-${agentStaffId.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      availabilityStatus: "OFFLINE",
      phone: null,
      photoUrl: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelationship: null,
      staffAccount: {
        id: agentStaffId,
        firstName: "Delivery",
        lastName: "Agent",
        status: "ACTIVE",
      },
      hubAssignments: [],
      vehicles: [],
      shifts: [],
    });

    const repeated = await getDeliveryAgentProfile(agentStaffId);
    expect(repeated.id).toBe(profile.id);
    expect(await prisma.deliveryAgentProfile.count({
      where: { staffAccountId: agentStaffId },
    })).toBe(1);
  });

  it("updates profile fields and persists nullable values", async () => {
    const updated = await updateDeliveryAgentProfile(agentStaffId, {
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

    const cleared = await updateDeliveryAgentProfile(agentStaffId, {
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

  it("does not expose profiles to staff without the DELIVERY_AGENT role", async () => {
    await expect(getDeliveryAgentProfile(regularStaffId)).rejects.toMatchObject({
      statusCode: 404,
      message: "Delivery agent account not found",
    });
  });

  it("rejects inactive delivery-agent accounts", async () => {
    await prisma.staffAccount.update({
      where: { id: agentStaffId },
      data: { status: "SUSPENDED" },
    });

    await expect(getDeliveryAgentProfile(agentStaffId)).rejects.toMatchObject({
      statusCode: 404,
      message: "Delivery agent account not found",
    });
  });
});
