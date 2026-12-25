import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type {
  CreateDeliveryInput,
  UpdateDeliveryStatusInput,
  CreateDeliveryAttemptInput,
} from "./delivery.validation";
import { completeDelivery } from "./delivery-completion.service";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";

export async function createDelivery(input: CreateDeliveryInput) {
  return prisma.$transaction(async (tx) => {
    // Serialize delivery creation for a package; packageId is also unique on Delivery.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM packages WHERE id = ${input.packageId}::uuid FOR UPDATE`,
    );

    const pkg = await tx.package.findUnique({
      where: { id: input.packageId },
      include: {
        delivery: true,
      },
    });

    if (!pkg) {
      throw new AppError("Package not found", 404);
    }

    if (pkg.delivery) {
      throw new AppError("Delivery already exists for this package", 409);
    }

    if (pkg.status !== "HANDED_TO_COURIER") {
      throw new AppError(
        `Delivery cannot be created for a package with status ${pkg.status}`,
        400,
      );
    }

    return tx.delivery.create({
      data: {
        packageId: pkg.id,
        status: "PENDING",
      },
    });
  });
}

export async function assignDelivery(
  deliveryId: string,
  deliveryAgentAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE`,
    );

    const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw new AppError("Delivery not found", 404);
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Delivery partners can only be assigned to internal deliveries", 409);
    }
    if (["DELIVERED", "CANCELLED", "RETURNED"].includes(delivery.status)) {
      throw new AppError("A closed delivery cannot be assigned", 409);
    }

    const agent = await tx.deliveryAgentAccount.findFirst({
      where: { id: deliveryAgentAccountId, status: "ACTIVE", emailVerifiedAt: { not: null }, profile: { isNot: null } },
      select: { id: true },
    });
    if (!agent) throw new AppError("An active delivery partner account is required", 400);

    const updated = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        assignedStaffAccountId: null,
        assignedDeliveryAgentAccountId: agent.id,
        ...(delivery.status === "PENDING" || delivery.status === "FAILED"
          ? { status: "ASSIGNED" }
          : {}),
      },
    });

    // Persist the actionable agent alert in the same transaction as assignment.
    await publishNotificationEvent(tx, {
      eventType: "delivery.assigned",
      aggregateType: "DELIVERY",
      aggregateId: delivery.id,
      deduplicationKey: randomUUID(),
      payload: {
        deliveryId: delivery.id,
        assignedDeliveryAgentAccountId: agent.id,
        previousDeliveryAgentAccountId: delivery.assignedDeliveryAgentAccountId,
      },
    });

    return updated;
  });
}

export type DispatchQueueFilters = {
  page: number;
  pageSize: number;
  search?: string;
  status?: "PENDING" | "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED" | "CANCELLED" | "RETURNED";
  channel?: "INTERNAL" | "EXTERNAL";
};

export async function listDispatchDeliveries(filters: DispatchQueueFilters) {
  const search = filters.search?.trim();
  const where: Prisma.DeliveryWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.channel ? { channel: filters.channel } : {}),
    ...(search ? {
      package: {
        is: {
          fulfillment: {
            is: {
              order: {
                is: {
                  OR: [
                    { orderNumber: { contains: search, mode: "insensitive" } },
                    { customerName: { contains: search, mode: "insensitive" } },
                    { customerEmail: { contains: search, mode: "insensitive" } },
                    { customerPhone: { contains: search, mode: "insensitive" } },
                  ],
                },
              },
            },
          },
        },
      },
    } : {}),
  };

  const [items, total] = await prisma.$transaction([
    prisma.delivery.findMany({
      where,
      orderBy: { package: { fulfillment: { order: { createdAt: "desc" } } } },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      include: {
        assignedStaff: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
        assignedDeliveryAgent: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
        package: {
          include: {
            fulfillment: {
              include: {
                order: {
                  select: {
                    id: true, orderNumber: true, status: true, customerName: true,
                    customerEmail: true, customerPhone: true, shippingAddress: true, createdAt: true,
                  },
                },
              },
            },
          },
        },
        attempts: { orderBy: { attemptedAt: "desc" }, take: 3 },
      },
    }),
    prisma.delivery.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    },
  };
}

export async function listDeliveryAgents() {
  return prisma.deliveryAgentAccount.findMany({
    where: { status: "ACTIVE", emailVerifiedAt: { not: null } },
    select: {
      id: true, firstName: true, lastName: true, email: true, status: true,
      profile: {
        include: {
          hubAssignments: { where: { unassignedAt: null }, include: { hub: true }, take: 1 },
          vehicles: { where: { isActive: true }, orderBy: { createdAt: "desc" } },
        },
      },
      _count: {
        select: {
          deliveries: { where: { status: { in: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] } } },
        },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

export async function listAssignedDeliveries(deliveryAgentAccountId: string) {
  return prisma.delivery.findMany({
    where: { assignedDeliveryAgentAccountId: deliveryAgentAccountId },
    orderBy: { package: { fulfillment: { order: { createdAt: "desc" } } } },
    include: {
      package: {
        include: {
          fulfillment: {
            include: {
              order: {
                select: {
                  id: true,
                  orderNumber: true,
                  status: true,
                  customerName: true,
                  customerEmail: true,
                  customerPhone: true,
                  totalAmount: true,
                  currency: true,
                  shippingAddress: true,
                  createdAt: true,
                },
              },
            },
          },
          items: {
            include: {
              orderItem: { select: { productName: true, variantName: true } },
            },
          },
        },
      },
      attempts: { orderBy: { attemptedAt: "desc" } },
    },
  });
}

type DeliveryActor = {
  deliveryAgentAccountId: string;
  canManageAllDeliveries: boolean;
};

function assertDeliveryAssignment(
  delivery: { assignedDeliveryAgentAccountId: string | null },
  actor?: DeliveryActor,
): void {
  if (
    actor &&
    !actor.canManageAllDeliveries &&
    delivery.assignedDeliveryAgentAccountId !== actor.deliveryAgentAccountId
  ) {
    // Do not disclose whether another agent's delivery exists.
    throw new AppError("Delivery not found", 404);
  }
}

export async function updateDeliveryStatus(
  deliveryId: string,
  status: UpdateDeliveryStatusInput["status"],
  actor?: DeliveryActor,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`
    SELECT id
    FROM deliveries
    WHERE id = ${deliveryId}::uuid
    FOR UPDATE
  `,
    );
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new AppError("Delivery not found", 404);
    }
    assertDeliveryAssignment(delivery, actor);
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Internal delivery status updates cannot be used for external deliveries", 409);
    }
    if (
      actor &&
      !actor.canManageAllDeliveries &&
      !["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED"].includes(status)
    ) {
      throw new AppError("Delivery agents cannot perform this status transition", 403);
    }

    const allowedTransitions: Record<string, string[]> = {
      PENDING: ["ASSIGNED", "CANCELLED"],
      ASSIGNED: ["PICKED_UP", "CANCELLED"],
      PICKED_UP: ["IN_TRANSIT"],
      IN_TRANSIT: ["OUT_FOR_DELIVERY", "FAILED"],
      OUT_FOR_DELIVERY: ["DELIVERED", "FAILED"],
      DELIVERED: [],
      FAILED: ["ASSIGNED", "CANCELLED"],
      CANCELLED: [],
      RETURNED: [],
    };

    const allowed = allowedTransitions[delivery.status] ?? [];

    if (!allowed.includes(status)) {
      throw new AppError(
        `Delivery cannot move from ${delivery.status} to ${status}`,
        400,
      );
    }

    const now = new Date();

    // The shared service updates both Delivery and Package,
    // then checks whether warranties can be activated.
    if (status === "DELIVERED") {
      return completeDelivery(tx, delivery.id, now);
    }

    const updatedDelivery = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        status,
        ...(status === "PICKED_UP" && { shippedAt: now }),
      },
    });

    if (status === "CANCELLED" && delivery.assignedDeliveryAgentAccountId) {
      await publishNotificationEvent(tx, {
        eventType: "delivery.cancelled",
        aggregateType: "DELIVERY",
        aggregateId: delivery.id,
        deduplicationKey: randomUUID(),
        payload: {
          deliveryId: delivery.id,
          assignedDeliveryAgentAccountId: delivery.assignedDeliveryAgentAccountId,
          previousStatus: delivery.status,
          status,
        },
      });
    }

    if (status === "FAILED") {
      await publishNotificationEvent(tx, {
        eventType: "delivery.exception",
        aggregateType: "DELIVERY",
        aggregateId: delivery.id,
        deduplicationKey: randomUUID(),
        payload: {
          deliveryId: delivery.id,
          previousStatus: delivery.status,
          status,
          failedAt: now.toISOString(),
        },
      });
    }

    if (["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(status)) {
      await publishNotificationEvent(tx, {
        eventType: "delivery.progress",
        aggregateType: "DELIVERY",
        aggregateId: delivery.id,
        deduplicationKey: randomUUID(),
        payload: {
          deliveryId: delivery.id,
          previousStatus: delivery.status,
          status,
        },
      });
    }

    // Once the courier has the parcel moving, mirror that state on the package.
    if (status === "IN_TRANSIT") {
      await tx.package.update({
        where: { id: delivery.packageId },
        data: { status: "IN_TRANSIT" },
      });
    }

    return updatedDelivery;
  });
}

export async function createDeliveryAttempt(
  deliveryId: string,
  input: CreateDeliveryAttemptInput,
  actor?: DeliveryActor,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`
    SELECT id
    FROM deliveries
    WHERE id = ${deliveryId}::uuid
    FOR UPDATE
  `,
    );
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new AppError("Delivery not found", 404);
    }
    assertDeliveryAssignment(delivery, actor);
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Internal delivery attempts cannot be recorded for external deliveries", 409);
    }

    if (delivery.status === "CANCELLED") {
      throw new AppError(
        "Cannot create an attempt for a cancelled delivery",
        400,
      );
    }

    if (delivery.status === "DELIVERED") {
      throw new AppError("Cannot create an attempt for a delivered order", 400);
    }

    if (input.status === "SUCCESSFUL" && delivery.status !== "OUT_FOR_DELIVERY") {
      throw new AppError(
        `A successful delivery attempt requires OUT_FOR_DELIVERY status; current status is ${delivery.status}`,
        400,
      );
    }

    const attempt = await tx.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        status: input.status,
        ...(input.notes !== undefined && {
          notes: input.notes,
        }),
        ...(input.location !== undefined && {
          location: input.location,
        }),
      },
    });

    if (input.status === "SUCCESSFUL") {
      const completedDelivery = await completeDelivery(
        tx,
        delivery.id,
        new Date(),
      );

      return {
        attempt,
        delivery: completedDelivery,
      };
    }

    return {
      attempt,
      delivery: await tx.delivery.findUnique({
        where: { id: delivery.id },
      }),
    };
  });
}


export async function getDeliveryAgentProfile(deliveryAgentAccountId: string) {
  const account = await prisma.deliveryAgentAccount.findFirst({
    where: { id: deliveryAgentAccountId, status: "ACTIVE", emailVerifiedAt: { not: null } },
    select: { id: true },
  });
  if (!account) throw new AppError("Delivery partner account not found", 404);
  const agentCode = `CCB-AG-${account.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  return prisma.deliveryAgentProfile.upsert({
    where: { deliveryAgentAccountId },
    create: { deliveryAgentAccountId, agentCode },
    update: {},
    include: {
      deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
      hubAssignments: { where: { unassignedAt: null }, include: { hub: true }, take: 1 },
      vehicles: { orderBy: { createdAt: "desc" } },
      shifts: { orderBy: { startsAt: "desc" }, take: 10 },
    },
  });
}

export async function updateDeliveryAgentProfile(
  deliveryAgentAccountId: string,
  input: {
    phone?: string | null;
    photoUrl?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    emergencyContactRelationship?: string | null;
    availabilityStatus?: "OFFLINE" | "AVAILABLE" | "ON_DELIVERY" | "UNAVAILABLE";
  },
) {
  await getDeliveryAgentProfile(deliveryAgentAccountId);
  return prisma.deliveryAgentProfile.update({
    where: { deliveryAgentAccountId },
    data: input,
    include: {
      deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
      hubAssignments: { where: { unassignedAt: null }, include: { hub: true }, take: 1 },
      vehicles: { orderBy: { createdAt: "desc" } },
      shifts: { orderBy: { startsAt: "desc" }, take: 10 },
    },
  });
}


export type CreateDeliveryHubInput = {
  code: string;
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string;
};
export type UpdateDeliveryHubInput = Partial<CreateDeliveryHubInput> & { isActive?: boolean };

const deliveryHubInclude = {
  assignments: {
    where: { unassignedAt: null },
    include: { profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } } } } },
    orderBy: { assignedAt: "desc" as const },
  },
};

export async function createDeliveryHub(input: CreateDeliveryHubInput) {
  const code = input.code.trim().toUpperCase();
  const existing = await prisma.deliveryHub.findUnique({ where: { code }, select: { id: true } });
  if (existing) throw new AppError("A delivery hub with this code already exists", 409);
  return prisma.deliveryHub.create({
    data: {
      code, name: input.name.trim(),
      ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
      ...(input.city !== undefined ? { city: input.city?.trim() || null } : {}),
      ...(input.state !== undefined ? { state: input.state?.trim() || null } : {}),
      ...(input.country !== undefined ? { country: input.country.trim() } : {}),
    },
    include: deliveryHubInclude,
  });
}

export async function listDeliveryHubs(filters: { includeInactive?: boolean } = {}) {
  return prisma.deliveryHub.findMany({
    where: filters.includeInactive ? {} : { isActive: true },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: {
      ...deliveryHubInclude,
      _count: { select: { assignments: { where: { unassignedAt: null } } } },
    },
  });
}

export async function updateDeliveryHub(hubId: string, input: UpdateDeliveryHubInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM delivery_hubs WHERE id = ${hubId}::uuid FOR UPDATE`;
    const hub = await tx.deliveryHub.findUnique({ where: { id: hubId } });
    if (!hub) throw new AppError("Delivery hub not found", 404);
    if (input.isActive === false) {
      const activeAssignments = await tx.deliveryAgentHubAssignment.count({ where: { deliveryHubId: hubId, unassignedAt: null } });
      if (activeAssignments > 0) throw new AppError("Unassign all delivery agents before deactivating this hub", 409);
    }
    const code = input.code?.trim().toUpperCase();
    if (code && code !== hub.code) {
      const duplicate = await tx.deliveryHub.findUnique({ where: { code }, select: { id: true } });
      if (duplicate) throw new AppError("A delivery hub with this code already exists", 409);
    }
    return tx.deliveryHub.update({
      where: { id: hubId },
      data: {
        ...(code !== undefined ? { code } : {}),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
        ...(input.city !== undefined ? { city: input.city?.trim() || null } : {}),
        ...(input.state !== undefined ? { state: input.state?.trim() || null } : {}),
        ...(input.country !== undefined ? { country: input.country.trim() } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: deliveryHubInclude,
    });
  });
}

export async function assignDeliveryAgentToHub(hubId: string, deliveryAgentAccountId: string, assignedByStaffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM delivery_hubs WHERE id = ${hubId}::uuid FOR UPDATE`;
    const hub = await tx.deliveryHub.findUnique({ where: { id: hubId } });
    if (!hub) throw new AppError("Delivery hub not found", 404);
    if (!hub.isActive) throw new AppError("Cannot assign an agent to an inactive hub", 409);
    const account = await tx.deliveryAgentAccount.findFirst({
      where: { id: deliveryAgentAccountId, status: "ACTIVE", emailVerifiedAt: { not: null } },
      select: { id: true },
    });
    if (!account) throw new AppError("An active delivery partner account is required", 400);
    const agentCode = `CCB-AG-${account.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
    const profile = await tx.deliveryAgentProfile.upsert({
      where: { deliveryAgentAccountId }, create: { deliveryAgentAccountId, agentCode }, update: {}, select: { id: true },
    });
    await tx.$queryRaw`SELECT id FROM delivery_agent_profiles WHERE id = ${profile.id}::uuid FOR UPDATE`;
    const current = await tx.deliveryAgentHubAssignment.findFirst({
      where: { deliveryAgentProfileId: profile.id, unassignedAt: null },
      include: { hub: true, profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true } } } } },
    });
    if (current?.deliveryHubId === hubId) return current;
    const now = new Date();
    await tx.deliveryAgentHubAssignment.updateMany({
      where: { deliveryAgentProfileId: profile.id, unassignedAt: null }, data: { unassignedAt: now },
    });
    return tx.deliveryAgentHubAssignment.create({
      data: { deliveryAgentProfileId: profile.id, deliveryHubId: hubId, assignedByStaffAccountId },
      include: { hub: true, profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true } } } } },
    });
  });
}

export async function unassignDeliveryAgentFromHub(hubId: string, deliveryAgentAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const profile = await tx.deliveryAgentProfile.findUnique({ where: { deliveryAgentAccountId }, select: { id: true } });
    if (!profile) throw new AppError("Delivery agent profile not found", 404);
    await tx.$queryRaw`SELECT id FROM delivery_agent_profiles WHERE id = ${profile.id}::uuid FOR UPDATE`;
    const current = await tx.deliveryAgentHubAssignment.findFirst({
      where: { deliveryAgentProfileId: profile.id, deliveryHubId: hubId, unassignedAt: null },
    });
    if (!current) throw new AppError("Agent is not currently assigned to this hub", 404);
    return tx.deliveryAgentHubAssignment.update({
      where: { id: current.id }, data: { unassignedAt: new Date() },
      include: { hub: true, profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true } } } } },
    });
  });
}


type AgentVehicleInput = {
  vehicleType: "MOTORCYCLE" | "CAR" | "VAN" | "BICYCLE" | "TRUCK" | "OTHER";
  ownershipType?: "PERSONAL" | "COMPANY" | "LEASED" | "OTHER";
  registrationNumber: string;
  make?: string | null;
  model?: string | null;
  registrationDocumentUrl?: string | null;
  insuranceDocumentUrl?: string | null;
  roadworthinessDocumentUrl?: string | null;
};

const agentVehicleInclude = {
  verifiedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  reviewHistory: {
    orderBy: { reviewedAt: "desc" as const },
    include: { reviewer: { select: { id: true, firstName: true, lastName: true } } },
  },
};

async function requireDeliveryAgentProfile(deliveryAgentAccountId: string) {
  await getDeliveryAgentProfile(deliveryAgentAccountId);
  const profile = await prisma.deliveryAgentProfile.findUnique({ where: { deliveryAgentAccountId }, select: { id: true } });
  if (!profile) throw new AppError("Delivery agent profile not found", 404);
  return profile;
}

export async function createAgentVehicle(deliveryAgentAccountId: string, input: AgentVehicleInput) {
  const profile = await requireDeliveryAgentProfile(deliveryAgentAccountId);
  const registrationNumber = input.registrationNumber.trim().toUpperCase();
  const duplicate = await prisma.agentVehicle.findUnique({ where: { registrationNumber }, select: { id: true } });
  if (duplicate) throw new AppError("A vehicle with this registration number already exists", 409);
  return prisma.agentVehicle.create({
    data: {
      deliveryAgentProfileId: profile.id,
      vehicleType: input.vehicleType,
      ownershipType: input.ownershipType ?? "PERSONAL",
      registrationNumber,
      ...(input.make !== undefined ? { make: input.make?.trim() || null } : {}),
      ...(input.model !== undefined ? { model: input.model?.trim() || null } : {}),
      ...(input.registrationDocumentUrl !== undefined ? { registrationDocumentUrl: input.registrationDocumentUrl } : {}),
      ...(input.insuranceDocumentUrl !== undefined ? { insuranceDocumentUrl: input.insuranceDocumentUrl } : {}),
      ...(input.roadworthinessDocumentUrl !== undefined ? { roadworthinessDocumentUrl: input.roadworthinessDocumentUrl } : {}),
    },
    include: agentVehicleInclude,
  });
}

export async function listMyAgentVehicles(deliveryAgentAccountId: string) {
  const profile = await requireDeliveryAgentProfile(deliveryAgentAccountId);
  return prisma.agentVehicle.findMany({
    where: { deliveryAgentProfileId: profile.id },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: agentVehicleInclude,
  });
}

export async function updateMyAgentVehicle(deliveryAgentAccountId: string, vehicleId: string, input: Partial<AgentVehicleInput>) {
  const profile = await requireDeliveryAgentProfile(deliveryAgentAccountId);
  const current = await prisma.agentVehicle.findFirst({ where: { id: vehicleId, deliveryAgentProfileId: profile.id, isActive: true } });
  if (!current) throw new AppError("Vehicle not found", 404);
  const registrationNumber = input.registrationNumber?.trim().toUpperCase();
  if (registrationNumber && registrationNumber !== current.registrationNumber) {
    const duplicate = await prisma.agentVehicle.findUnique({ where: { registrationNumber }, select: { id: true } });
    if (duplicate) throw new AppError("A vehicle with this registration number already exists", 409);
  }
  return prisma.agentVehicle.update({
    where: { id: vehicleId },
    data: {
      ...(input.vehicleType !== undefined ? { vehicleType: input.vehicleType } : {}),
      ...(input.ownershipType !== undefined ? { ownershipType: input.ownershipType } : {}),
      ...(registrationNumber !== undefined ? { registrationNumber } : {}),
      ...(input.make !== undefined ? { make: input.make?.trim() || null } : {}),
      ...(input.model !== undefined ? { model: input.model?.trim() || null } : {}),
      ...(input.registrationDocumentUrl !== undefined ? { registrationDocumentUrl: input.registrationDocumentUrl } : {}),
      ...(input.insuranceDocumentUrl !== undefined ? { insuranceDocumentUrl: input.insuranceDocumentUrl } : {}),
      ...(input.roadworthinessDocumentUrl !== undefined ? { roadworthinessDocumentUrl: input.roadworthinessDocumentUrl } : {}),
      ...(current.verificationStatus !== "REJECTED" ? {
        verificationStatus: "PENDING",
        verifiedAt: null,
        verifiedByStaffAccountId: null,
        verificationNotes: null,
      } : {}),
    },
    include: agentVehicleInclude,
  });
}

export async function resubmitMyAgentVehicle(deliveryAgentAccountId: string, vehicleId: string) {
  const profile = await requireDeliveryAgentProfile(deliveryAgentAccountId);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM agent_vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const vehicle = await tx.agentVehicle.findFirst({
      where: { id: vehicleId, deliveryAgentProfileId: profile.id, isActive: true },
    });
    if (!vehicle) throw new AppError("Vehicle not found", 404);
    if (vehicle.verificationStatus !== "REJECTED") {
      throw new AppError("Only rejected vehicles can be resubmitted", 409);
    }
    const missingDocuments = [
      !vehicle.registrationDocumentPublicId && "registration",
      !vehicle.insuranceDocumentPublicId && "insurance",
      !vehicle.roadworthinessDocumentPublicId && "roadworthiness",
    ].filter(Boolean);
    if (missingDocuments.length) {
      throw new AppError(`Upload the required documents before resubmitting: ${missingDocuments.join(", ")}`, 400);
    }
    return tx.agentVehicle.update({
      where: { id: vehicle.id },
      data: {
        verificationStatus: "PENDING",
        verifiedAt: null,
        verifiedByStaffAccountId: null,
      },
      include: agentVehicleInclude,
    });
  });
}

export async function deactivateMyAgentVehicle(deliveryAgentAccountId: string, vehicleId: string) {
  const profile = await requireDeliveryAgentProfile(deliveryAgentAccountId);
  const vehicle = await prisma.agentVehicle.findFirst({ where: { id: vehicleId, deliveryAgentProfileId: profile.id, isActive: true }, select: { id: true } });
  if (!vehicle) throw new AppError("Vehicle not found", 404);
  return prisma.agentVehicle.update({ where: { id: vehicleId }, data: { isActive: false }, include: agentVehicleInclude });
}

export async function listAgentVehiclesForReview(filters: { verificationStatus?: "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED" } = {}) {
  return prisma.agentVehicle.findMany({
    where: { ...(filters.verificationStatus ? { verificationStatus: filters.verificationStatus } : {}), isActive: true },
    orderBy: [{ updatedAt: "desc" }],
    include: {
      ...agentVehicleInclude,
      profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } } } },
    },
  });
}

export async function reviewAgentVehicle(vehicleId: string, reviewerStaffAccountId: string, decision: "VERIFIED" | "REJECTED", notes?: string | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM agent_vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const vehicle = await tx.agentVehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle || !vehicle.isActive) throw new AppError("Active vehicle not found", 404);
    if (vehicle.verificationStatus !== "PENDING") throw new AppError("Only pending vehicles can be reviewed", 409);
    if (decision === "REJECTED" && !notes?.trim()) throw new AppError("A reason is required when rejecting a vehicle", 400);
    const reviewedAt = new Date();
    await tx.agentVehicleReview.create({
      data: {
        agentVehicleId: vehicle.id,
        reviewerStaffAccountId,
        decision,
        notes: notes?.trim() || null,
        reviewedAt,
      },
    });
    return tx.agentVehicle.update({
      where: { id: vehicleId },
      data: {
        verificationStatus: decision,
        verifiedAt: decision === "VERIFIED" ? reviewedAt : null,
        verifiedByStaffAccountId: reviewerStaffAccountId,
        verificationNotes: notes?.trim() || null,
      },
      include: {
        ...agentVehicleInclude,
        profile: { include: { staffAccount: { select: { id: true, firstName: true, lastName: true, email: true } }, deliveryAgentAccount: { select: { id: true, firstName: true, lastName: true, email: true } } } },
      },
    });
  });
}
