import type { Response } from "express";
import { z } from "zod";
import {
  createDeliverySchema,
  updateDeliveryStatusSchema,
  assignDeliverySchema,
  createDeliveryAttemptSchema,
  dispatchQueueQuerySchema,
  updateDeliveryAgentProfileSchema,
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
} from "./delivery.service";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";

const deliveryIdSchema = z.object({
  deliveryId: z.uuid("Invalid delivery ID"),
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
    bodyResult.data.staffAccountId,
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
      staffAccountId: req.user.id,
      canManageAllDeliveries: req.user.permissions.includes("orders.manage"),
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
      staffAccountId: req.user.id,
      canManageAllDeliveries: req.user.permissions.includes("orders.manage"),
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
  if (!req.user || req.user.identityType !== "STAFF") {
    res.status(401).json({ message: "Staff authentication required" });
    return;
  }
  const profile = await getDeliveryAgentProfile(req.user.id);
  res.status(200).json({ message: "Delivery agent profile retrieved successfully", profile });
}

export async function updateMyDeliveryAgentProfileController(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.user || req.user.identityType !== "STAFF") {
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
  } = parsed.data;
  const profile = await updateDeliveryAgentProfile(req.user.id, {
    ...(phone !== undefined ? { phone } : {}),
    ...(photoUrl !== undefined ? { photoUrl } : {}),
    ...(emergencyContactName !== undefined ? { emergencyContactName } : {}),
    ...(emergencyContactPhone !== undefined ? { emergencyContactPhone } : {}),
    ...(emergencyContactRelationship !== undefined ? { emergencyContactRelationship } : {}),
  });
  res.status(200).json({ message: "Delivery agent profile updated successfully", profile });
}
