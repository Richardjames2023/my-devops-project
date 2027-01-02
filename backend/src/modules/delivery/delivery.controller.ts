import type { Response } from "express";
import { z } from "zod";
import {
  createDeliverySchema,
  updateDeliveryStatusSchema,
  assignDeliverySchema,
  createDeliveryAttemptSchema,
  dispatchQueueQuerySchema,
  updateDeliveryAgentProfileSchema,
  createDeliveryHubSchema,
  updateDeliveryHubSchema,
  createAgentVehicleSchema,
  updateAgentVehicleSchema,
  reviewAgentVehicleSchema,
} from "./delivery.validation";
import {
  createDelivery,
  assignDelivery,
  listAssignedDeliveries,
  updateDeliveryStatus,
  createDeliveryAttempt,
  listDispatchDeliveries,
  listDeliveryAgents,
  getDeliveryAgentProfile,
  updateDeliveryAgentProfile,
  createDeliveryHub,
  listDeliveryHubs,
  updateDeliveryHub,
  assignDeliveryAgentToHub,
  unassignDeliveryAgentFromHub,
  createAgentVehicle,
  listMyAgentVehicles,
  updateMyAgentVehicle,
  deactivateMyAgentVehicle,
  resubmitMyAgentVehicle,
  listAgentVehiclesForReview,
  reviewAgentVehicle,
} from "./delivery.service";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";

const deliveryIdSchema = z.object({
  deliveryId: z.uuid("Invalid delivery ID"),
});
const hubIdSchema = z.object({ hubId: z.uuid("Invalid delivery hub ID") });
const vehicleIdSchema = z.object({ vehicleId: z.uuid("Invalid vehicle ID") });
const hubAgentParamsSchema = z.object({
  hubId: z.uuid("Invalid delivery hub ID"),
  deliveryAgentAccountId: z.uuid("Invalid delivery partner account ID"),
});

export async function listDispatchDeliveriesController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = dispatchQueueQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }

  const result = await listDispatchDeliveries({
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    ...(parsed.data.search !== undefined ? { search: parsed.data.search } : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.channel !== undefined ? { channel: parsed.data.channel } : {}),
  });
  res.status(200).json({
    message: "Dispatch queue retrieved successfully",
    ...result,
  });
}

export async function listDeliveryAgentsController(
  _req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  res.status(200).json({
    message: "Delivery agents retrieved successfully",
    agents: await listDeliveryAgents(),
  });
}

export async function listAssignedDeliveriesController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }

  const deliveries = await listAssignedDeliveries(req.user.id);
  res.status(200).json({
    message: "Assigned deliveries retrieved successfully",
    deliveries,
  });
}

export async function assignDeliveryController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const paramsResult = deliveryIdSchema.safeParse(req.params);
  const bodyResult = assignDeliverySchema.safeParse(req.body);

  if (!paramsResult.success || !bodyResult.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!paramsResult.success ? { deliveryId: ["Invalid delivery ID"] } : {}),
        ...(bodyResult.success ? {} : z.flattenError(bodyResult.error).fieldErrors),
      },
    });
    return;
  }

  const delivery = await assignDelivery(
    paramsResult.data.deliveryId,
    bodyResult.data.deliveryAgentAccountId,
  );
  res.status(200).json({
    message: "Delivery assigned successfully",
    delivery,
  });
}

export async function create(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const result = createDeliverySchema.safeParse(req.body);

  if (!result.success) {
    const { fieldErrors } = z.flattenError(result.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });

    return;
  }

  if (!req.user) {
    res.status(401).json({
      message: "Authentication required",
    });

    return;
  }

  const delivery = await createDelivery(result.data);

  res.status(201).json({
    message: "Delivery created successfully",
    delivery,
  });
}

export async function updateStatus(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const paramsResult = deliveryIdSchema.safeParse(req.params);

  if (!paramsResult.success) {
    const { fieldErrors } = z.flattenError(paramsResult.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });

    return;
  }

  const bodyResult = updateDeliveryStatusSchema.safeParse(req.body);

  if (!bodyResult.success) {
    const { fieldErrors } = z.flattenError(bodyResult.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });

    return;
  }

  if (!req.user) {
    res.status(401).json({
      message: "Authentication required",
    });

    return;
  }

  const delivery = await updateDeliveryStatus(
    paramsResult.data.deliveryId,
    bodyResult.data.status,
    {
      deliveryAgentAccountId: req.user.id,
      canManageAllDeliveries: req.user.identityType === "STAFF",
    },
  );

  res.status(200).json({
    message: "Delivery status updated successfully",
    delivery,
  });
}

export async function createDeliveryAttemptController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const paramsResult = deliveryIdSchema.safeParse(req.params);

  if (!paramsResult.success) {
    const { fieldErrors } = z.flattenError(paramsResult.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });

    return;
  }

  const bodyResult = createDeliveryAttemptSchema.safeParse(req.body);

  if (!bodyResult.success) {
    const { fieldErrors } = z.flattenError(bodyResult.error);

    res.status(400).json({
      message: "Validation failed",
      errors: fieldErrors,
    });

    return;
  }

  if (!req.user) {
    res.status(401).json({
      message: "Authentication required",
    });

    return;
  }

  const result = await createDeliveryAttempt(
    paramsResult.data.deliveryId,
    bodyResult.data,
    {
      deliveryAgentAccountId: req.user.id,
      canManageAllDeliveries: req.user.identityType === "STAFF",
    },
  );

  res.status(201).json({
    message: "Delivery attempt recorded successfully",
    ...result,
  });
}


export async function getMyDeliveryAgentProfileController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const profile = await getDeliveryAgentProfile(req.user.id);
  res.status(200).json({ message: "Delivery agent profile retrieved successfully", profile });
}

export async function updateMyDeliveryAgentProfileController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const parsed = updateDeliveryAgentProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: z.flattenError(parsed.error).fieldErrors,
    });
    return;
  }
  const {
    phone,
    photoUrl,
    emergencyContactName,
    emergencyContactPhone,
    emergencyContactRelationship,
    availabilityStatus,
  } = parsed.data;
  const profile = await updateDeliveryAgentProfile(req.user.id, {
    ...(phone !== undefined ? { phone } : {}),
    ...(photoUrl !== undefined ? { photoUrl } : {}),
    ...(emergencyContactName !== undefined ? { emergencyContactName } : {}),
    ...(emergencyContactPhone !== undefined ? { emergencyContactPhone } : {}),
    ...(emergencyContactRelationship !== undefined ? { emergencyContactRelationship } : {}),
    ...(availabilityStatus !== undefined ? { availabilityStatus } : {}),
  });
  res.status(200).json({ message: "Delivery agent profile updated successfully", profile });
}


export async function listDeliveryHubsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const includeInactive = req.query.includeInactive === "true";
  res.status(200).json({ message: "Delivery hubs retrieved successfully", hubs: await listDeliveryHubs({ includeInactive }) });
}

export async function createDeliveryHubController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createDeliveryHubSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const { code, name, address, city, state, country } = parsed.data;
  const hub = await createDeliveryHub({
    code,
    name,
    ...(address !== undefined ? { address } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(country !== undefined ? { country } : {}),
  });
  res.status(201).json({ message: "Delivery hub created successfully", hub });
}

export async function updateDeliveryHubController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = hubIdSchema.safeParse(req.params);
  const body = updateDeliveryHubSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { hubId: ["Invalid delivery hub ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const { code, name, address, city, state, country, isActive } = body.data;
  const hub = await updateDeliveryHub(params.data.hubId, {
    ...(code !== undefined ? { code } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(address !== undefined ? { address } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(country !== undefined ? { country } : {}),
    ...(isActive !== undefined ? { isActive } : {}),
  });
  res.status(200).json({ message: "Delivery hub updated successfully", hub });
}

export async function assignDeliveryAgentToHubController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = hubAgentParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(params.error).fieldErrors });
    return;
  }
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const assignment = await assignDeliveryAgentToHub(params.data.hubId, params.data.deliveryAgentAccountId, req.user.id);
  res.status(200).json({ message: "Delivery agent assigned to hub successfully", assignment });
}

export async function unassignDeliveryAgentFromHubController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = hubAgentParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(params.error).fieldErrors });
    return;
  }
  const assignment = await unassignDeliveryAgentFromHub(params.data.hubId, params.data.deliveryAgentAccountId);
  res.status(200).json({ message: "Delivery agent unassigned from hub successfully", assignment });
}


export async function listMyAgentVehiclesController(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const vehicles = await listMyAgentVehicles(req.user.id);
  res.status(200).json({ message: "Delivery agent vehicles retrieved successfully", vehicles });
}

export async function createMyAgentVehicleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const parsed = createAgentVehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const { vehicleType, ownershipType, registrationNumber, make, model, registrationDocumentUrl, insuranceDocumentUrl, roadworthinessDocumentUrl } = parsed.data;
  const vehicle = await createAgentVehicle(req.user.id, {
    vehicleType,
    registrationNumber,
    ...(ownershipType !== undefined ? { ownershipType } : {}),
    ...(make !== undefined ? { make } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(registrationDocumentUrl !== undefined ? { registrationDocumentUrl } : {}),
    ...(insuranceDocumentUrl !== undefined ? { insuranceDocumentUrl } : {}),
    ...(roadworthinessDocumentUrl !== undefined ? { roadworthinessDocumentUrl } : {}),
  });
  res.status(201).json({ message: "Vehicle registered successfully and submitted for verification", vehicle });
}

export async function updateMyAgentVehicleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const params = vehicleIdSchema.safeParse(req.params);
  const body = updateAgentVehicleSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: { ...(!params.success ? { vehicleId: ["Invalid vehicle ID"] } : {}), ...(body.success ? {} : z.flattenError(body.error).fieldErrors) } });
    return;
  }
  const { vehicleType, ownershipType, registrationNumber, make, model, registrationDocumentUrl, insuranceDocumentUrl, roadworthinessDocumentUrl } = body.data;
  const vehicle = await updateMyAgentVehicle(req.user.id, params.data.vehicleId, {
    ...(vehicleType !== undefined ? { vehicleType } : {}),
    ...(ownershipType !== undefined ? { ownershipType } : {}),
    ...(registrationNumber !== undefined ? { registrationNumber } : {}),
    ...(make !== undefined ? { make } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(registrationDocumentUrl !== undefined ? { registrationDocumentUrl } : {}),
    ...(insuranceDocumentUrl !== undefined ? { insuranceDocumentUrl } : {}),
    ...(roadworthinessDocumentUrl !== undefined ? { roadworthinessDocumentUrl } : {}),
  });
  res.status(200).json({ message: "Vehicle updated and returned to pending verification", vehicle });
}

export async function resubmitMyAgentVehicleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const params = vehicleIdSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(params.error).fieldErrors });
    return;
  }
  const vehicle = await resubmitMyAgentVehicle(req.user.id, params.data.vehicleId);
  res.status(200).json({ message: "Vehicle resubmitted for verification", vehicle });
}

export async function deactivateMyAgentVehicleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    res.status(401).json({ message: "Delivery partner authentication required" });
    return;
  }
  const params = vehicleIdSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(params.error).fieldErrors });
    return;
  }
  const vehicle = await deactivateMyAgentVehicle(req.user.id, params.data.vehicleId);
  res.status(200).json({ message: "Vehicle deactivated successfully", vehicle });
}

export async function listAgentVehiclesForReviewController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const statusSchema = z.enum(["PENDING", "VERIFIED", "REJECTED", "EXPIRED"]).optional();
  const parsed = statusSchema.safeParse(req.query.status);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid vehicle verification status", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const vehicles = await listAgentVehiclesForReview(parsed.data ? { verificationStatus: parsed.data } : {});
  res.status(200).json({ message: "Agent vehicles retrieved successfully", vehicles });
}

export async function reviewAgentVehicleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = vehicleIdSchema.safeParse(req.params);
  const body = reviewAgentVehicleSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: { ...(!params.success ? { vehicleId: ["Invalid vehicle ID"] } : {}), ...(body.success ? {} : z.flattenError(body.error).fieldErrors) } });
    return;
  }
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const vehicle = await reviewAgentVehicle(params.data.vehicleId, req.user.id, body.data.decision, body.data.notes);
  res.status(200).json({ message: body.data.decision === "VERIFIED" ? "Vehicle verified successfully" : "Vehicle rejected", vehicle });
}
