import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Delivery vehicle tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const [{ default: prisma, disconnectDatabase }, deliveryService] = await Promise.all([
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/delivery/delivery.service"),
]);

const {
  createAgentVehicle,
  listMyAgentVehicles,
  updateMyAgentVehicle,
  deactivateMyAgentVehicle,
  resubmitMyAgentVehicle,
  listAgentVehiclesForReview,
  reviewAgentVehicle,
} = deliveryService;

const suffix = randomUUID().replaceAll("-", "").toUpperCase();
const agentId = randomUUID();
const reviewerId = randomUUID();
const agentRoleId = randomUUID();
const reviewerRoleId = randomUUID();
const registrationNumber = `TEST-${suffix.slice(0, 12)}`;

describe("PostgreSQL delivery agent vehicle registration and verification", () => {
  beforeAll(async () => {
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database[0]?.name !== "shop_db_test") throw new Error("Safety check failed: connected to the wrong database");
    const deliveryAgentRole = await prisma.role.findUnique({ where: { name: "DELIVERY_AGENT" }, select: { id: true } });
    if (!deliveryAgentRole) throw new Error("The DELIVERY_AGENT role must exist in shop_db_test");
    await prisma.role.createMany({
      data: [
        { id: agentRoleId, name: `TEST_VEHICLE_AGENT_${suffix}` },
        { id: reviewerRoleId, name: `TEST_VEHICLE_REVIEWER_${suffix}` },
      ],
    });
    await prisma.staffAccount.createMany({
      data: [
        { id: agentId, email: `vehicle-agent-${suffix.toLowerCase()}@test.local`, firstName: "Vehicle", lastName: "Agent", status: "ACTIVE" },
        { id: reviewerId, email: `vehicle-reviewer-${suffix.toLowerCase()}@test.local`, firstName: "Vehicle", lastName: "Reviewer", status: "ACTIVE" },
      ],
    });
    await prisma.staffAccountRole.createMany({
      data: [
        { staffAccountId: agentId, roleId: deliveryAgentRole.id },
        { staffAccountId: reviewerId, roleId: reviewerRoleId },
      ],
    });
  });

  afterAll(async () => {
    await prisma.staffAccount.deleteMany({ where: { id: { in: [agentId, reviewerId] } } });
    await prisma.role.deleteMany({ where: { id: { in: [agentRoleId, reviewerRoleId] } } });
    await disconnectDatabase();
  });

  it("registers a vehicle, normalizes its plate, and rejects duplicate registrations", async () => {
    const vehicle = await createAgentVehicle(agentId, {
      vehicleType: "MOTORCYCLE",
      registrationNumber: registrationNumber.toLowerCase(),
      make: "Honda",
      model: "Ace",
      registrationDocumentUrl: "https://res.cloudinary.com/example/registration.jpg",
    });
    expect(vehicle).toMatchObject({
      registrationNumber,
      vehicleType: "MOTORCYCLE",
      verificationStatus: "PENDING",
      isActive: true,
      registrationDocumentUrl: "https://res.cloudinary.com/example/registration.jpg",
    });
    expect(await listMyAgentVehicles(agentId)).toHaveLength(1);
    await expect(createAgentVehicle(agentId, {
      vehicleType: "CAR",
      registrationNumber,
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows review, records reviewer and notes, and resets verification after edits", async () => {
    const vehicle = (await listMyAgentVehicles(agentId))[0];
    const verified = await reviewAgentVehicle(vehicle.id, reviewerId, "VERIFIED", "Documents checked");
    expect(verified).toMatchObject({
      verificationStatus: "VERIFIED",
      verifiedByStaffAccountId: reviewerId,
      verificationNotes: "Documents checked",
    });
    expect(verified.verifiedAt).toBeInstanceOf(Date);

    const updated = await updateMyAgentVehicle(agentId, vehicle.id, { make: "Honda", model: "Cargo" });
    expect(updated).toMatchObject({
      verificationStatus: "PENDING",
      verifiedAt: null,
      verifiedByStaffAccountId: null,
      verificationNotes: null,
      model: "Cargo",
    });

    await expect(reviewAgentVehicle(vehicle.id, reviewerId, "REJECTED")).rejects.toMatchObject({ statusCode: 400 });
    const rejected = await reviewAgentVehicle(vehicle.id, reviewerId, "REJECTED", "Insurance document is unreadable");
    expect(rejected).toMatchObject({
      verificationStatus: "REJECTED",
      verifiedByStaffAccountId: reviewerId,
      verificationNotes: "Insurance document is unreadable",
      verifiedAt: null,
    });
    await expect(reviewAgentVehicle(vehicle.id, reviewerId, "VERIFIED")).rejects.toMatchObject({ statusCode: 409 });

    // Editing a rejected record must not silently bypass the explicit resubmission step.
    const rejectedEdit = await updateMyAgentVehicle(agentId, vehicle.id, { model: "Cargo Mk II" });
    expect(rejectedEdit).toMatchObject({
      id: vehicle.id,
      verificationStatus: "REJECTED",
      verificationNotes: "Insurance document is unreadable",
    });
    await expect(resubmitMyAgentVehicle(agentId, vehicle.id)).rejects.toMatchObject({ statusCode: 400 });

    await prisma.agentVehicle.update({
      where: { id: vehicle.id },
      data: {
        registrationDocumentPublicId: `vehicle-documents/${suffix}/registration.pdf`,
        insuranceDocumentPublicId: `vehicle-documents/${suffix}/insurance.pdf`,
        roadworthinessDocumentPublicId: `vehicle-documents/${suffix}/roadworthiness.pdf`,
      },
    });
    const resubmitted = await resubmitMyAgentVehicle(agentId, vehicle.id);
    expect(resubmitted).toMatchObject({
      id: vehicle.id,
      registrationNumber,
      verificationStatus: "PENDING",
      verifiedAt: null,
      verifiedByStaffAccountId: null,
      verificationNotes: "Insurance document is unreadable",
    });
    expect(await prisma.agentVehicleReview.count({ where: { agentVehicleId: vehicle.id } })).toBe(2);
    await expect(resubmitMyAgentVehicle(agentId, vehicle.id)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("filters review queues and soft-deactivates only the owner's vehicle", async () => {
    const vehicle = (await listMyAgentVehicles(agentId))[0];
    // The previous test explicitly resubmits the rejected vehicle, so create a
    // fresh rejection here rather than depending on another test's final state.
    await reviewAgentVehicle(vehicle.id, reviewerId, "REJECTED", "Test rejection for queue filtering");
    expect((await listAgentVehiclesForReview({ verificationStatus: "REJECTED" })).some((item) => item.id === vehicle.id)).toBe(true);
    const deactivated = await deactivateMyAgentVehicle(agentId, vehicle.id);
    expect(deactivated.isActive).toBe(false);
    expect(await listMyAgentVehicles(agentId)).toHaveLength(1);
    expect((await listAgentVehiclesForReview({ verificationStatus: "REJECTED" })).some((item) => item.id === vehicle.id)).toBe(false);
    await expect(deactivateMyAgentVehicle(agentId, vehicle.id)).rejects.toMatchObject({ statusCode: 404 });
  });
});
