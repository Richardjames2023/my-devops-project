import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Delivery hub tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const [{ default: prisma, disconnectDatabase }, deliveryService] = await Promise.all([
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/delivery/delivery.service"),
]);

const {
  createDeliveryHub,
  listDeliveryHubs,
  updateDeliveryHub,
  assignDeliveryAgentToHub,
  unassignDeliveryAgentFromHub,
} = deliveryService;

const suffix = randomUUID();
const managerId = randomUUID();
const agentId = randomUUID();
const managerRoleId = randomUUID();
const agentRoleId = randomUUID();
const hubIds: string[] = [];
const hubCode = `TEST-${suffix.replaceAll("-", "").slice(0, 12).toUpperCase()}`;

describe("PostgreSQL delivery hub management", () => {
  beforeAll(async () => {
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }

    const deliveryAgentRole = await prisma.role.findUnique({
      where: { name: "DELIVERY_AGENT" },
      select: { id: true },
    });
    if (!deliveryAgentRole) throw new Error("The DELIVERY_AGENT role must exist in shop_db_test");

    await prisma.role.create({
      data: { id: managerRoleId, name: `TEST_HUB_MANAGER_${suffix.replaceAll("-", "").toUpperCase()}` },
    });
    await prisma.staffAccount.createMany({
      data: [
        {
          id: managerId,
          email: `hub-manager-${suffix}@test.local`,
          firstName: "Hub",
          lastName: "Manager",
          status: "ACTIVE",
        },
        {
          id: agentId,
          email: `hub-agent-${suffix}@test.local`,
          firstName: "Hub",
          lastName: "Agent",
          status: "ACTIVE",
        },
      ],
    });
    await prisma.staffAccountRole.createMany({
      data: [
        { staffAccountId: managerId, roleId: managerRoleId },
        { staffAccountId: agentId, roleId: deliveryAgentRole.id },
      ],
    });
  });

  afterAll(async () => {
    await prisma.staffAccount.deleteMany({ where: { id: { in: [managerId, agentId] } } });
    await prisma.deliveryHub.deleteMany({ where: { id: { in: hubIds } } });
    await prisma.role.deleteMany({ where: { id: managerRoleId } });
    await disconnectDatabase();
  });

  it("creates normalized hubs, rejects duplicate codes, and lists active hubs", async () => {
    const first = await createDeliveryHub({
      code: hubCode.toLowerCase(),
      name: "Abuja Central Hub",
      address: "Central Area",
      city: "Abuja",
      state: "FCT",
    });
    hubIds.push(first.id);

    expect(first).toMatchObject({
      code: hubCode,
      name: "Abuja Central Hub",
      city: "Abuja",
      state: "FCT",
      country: "Nigeria",
      isActive: true,
      assignments: [],
    });

    await expect(createDeliveryHub({
      code: hubCode.toLowerCase(),
      name: "Duplicate Hub",
    })).rejects.toMatchObject({ statusCode: 409 });

    const hubs = await listDeliveryHubs();
    expect(hubs.some((hub) => hub.id === first.id)).toBe(true);
  });

  it("assigns an agent, transfers them while preserving history, and unassigns them", async () => {
    const first = await createDeliveryHub({ code: `${hubCode}-A`, name: "Abuja North Hub" });
    const second = await createDeliveryHub({ code: `${hubCode}-B`, name: "Abuja South Hub" });
    hubIds.push(first.id, second.id);

    const initial = await assignDeliveryAgentToHub(first.id, agentId, managerId);
    expect(initial).toMatchObject({
      deliveryHubId: first.id,
      assignedByStaffAccountId: managerId,
      unassignedAt: null,
      profile: { staffAccountId: agentId },
    });

    const repeated = await assignDeliveryAgentToHub(first.id, agentId, managerId);
    expect(repeated.id).toBe(initial.id);
    expect(await prisma.deliveryAgentHubAssignment.count({
      where: { deliveryAgentProfileId: initial.deliveryAgentProfileId, unassignedAt: null },
    })).toBe(1);

    const transferred = await assignDeliveryAgentToHub(second.id, agentId, managerId);
    expect(transferred.deliveryHubId).toBe(second.id);
    expect(transferred.unassignedAt).toBeNull();

    const previousAssignment = await prisma.deliveryAgentHubAssignment.findUnique({
      where: { id: initial.id },
    });
    expect(previousAssignment?.unassignedAt).toBeTruthy();
    expect(await prisma.deliveryAgentHubAssignment.count({
      where: { deliveryAgentProfileId: initial.deliveryAgentProfileId },
    })).toBe(2);
    expect(await prisma.deliveryAgentHubAssignment.count({
      where: { deliveryAgentProfileId: initial.deliveryAgentProfileId, unassignedAt: null },
    })).toBe(1);

    const unassigned = await unassignDeliveryAgentFromHub(second.id, agentId);
    expect(unassigned.unassignedAt).toBeTruthy();
    expect(await prisma.deliveryAgentHubAssignment.count({
      where: { deliveryAgentProfileId: initial.deliveryAgentProfileId, unassignedAt: null },
    })).toBe(0);
  });

  it("prevents deactivating a hub with assigned agents and prevents assignments to inactive hubs", async () => {
    const active = await createDeliveryHub({ code: `${hubCode}-C`, name: "Abuja East Hub" });
    const inactive = await createDeliveryHub({ code: `${hubCode}-D`, name: "Abuja West Hub" });
    hubIds.push(active.id, inactive.id);

    await assignDeliveryAgentToHub(active.id, agentId, managerId);
    await expect(updateDeliveryHub(active.id, { isActive: false })).rejects.toMatchObject({
      statusCode: 409,
      message: "Unassign all delivery agents before deactivating this hub",
    });

    await unassignDeliveryAgentFromHub(active.id, agentId);
    const disabled = await updateDeliveryHub(inactive.id, { isActive: false });
    expect(disabled.isActive).toBe(false);

    await expect(assignDeliveryAgentToHub(inactive.id, agentId, managerId)).rejects.toMatchObject({
      statusCode: 409,
      message: "Cannot assign an agent to an inactive hub",
    });
    expect((await listDeliveryHubs()).some((hub) => hub.id === inactive.id)).toBe(false);
    expect((await listDeliveryHubs({ includeInactive: true })).some((hub) => hub.id === inactive.id)).toBe(true);
  });

  it("rejects non-agent staff and unknown hub IDs", async () => {
    const hub = await createDeliveryHub({ code: `${hubCode}-E`, name: "Abuja Test Hub" });
    hubIds.push(hub.id);

    await expect(assignDeliveryAgentToHub(hub.id, managerId, managerId)).rejects.toMatchObject({
      statusCode: 400,
      message: "An active DELIVERY_AGENT staff account is required",
    });
    await expect(updateDeliveryHub(randomUUID(), { name: "Missing Hub" })).rejects.toMatchObject({
      statusCode: 404,
      message: "Delivery hub not found",
    });
  });
});
