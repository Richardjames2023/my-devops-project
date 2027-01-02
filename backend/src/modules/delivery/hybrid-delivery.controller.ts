import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../../common/middleware/authenticate";
import { AppError } from "../../common/errors/AppError";
import {
  createCourierProviderSchema,
  updateCourierProviderSchema,
  staffRecordTrackingEventSchema,
  agentLocationUpdateSchema,
  deliveryEventsParamsSchema,
  courierProviderCredentialsSchema,
  courierShipmentParamsSchema,
  courierShipmentIdParamsSchema,
  requestCourierShipmentSchema,
  cancelCourierShipmentSchema,
} from "./hybrid-delivery.validation";
import {
  createCourierProvider,
  listCourierProviders,
  updateCourierProvider,
  listDeliveryTrackingEvents,
  recordDeliveryTrackingEvent,
  recordAssignedAgentLocation,
  saveCourierProviderCredentials,
  getCourierProviderCredentialStatus,
} from "./hybrid-delivery.service";
import {
  requestCourierShipment,
  requestCourierTracking,
  requestCourierCancellation,
  requestCourierReconciliation,
  getCourierShipmentOperations,
} from "./courier-shipment.service";

const providerCodeSchema = z.object({
  code: z.string().trim().min(2).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i),
});

export async function getCourierProviders(req: AuthenticatedRequest, res: Response): Promise<void> {
  const includeInactive = req.query.includeInactive === "true";
  res.status(200).json({
    message: "Courier providers retrieved successfully",
    providers: await listCourierProviders(includeInactive),
  });
}

export async function postCourierProvider(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createCourierProviderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: z.flattenError(parsed.error).fieldErrors });
    return;
  }
  const provider = await createCourierProvider(parsed.data);
  res.status(201).json({ message: "Courier provider created successfully", provider });
}

export async function patchCourierProvider(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = providerCodeSchema.safeParse(req.params);
  const body = updateCourierProviderSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { code: ["Invalid provider code"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const provider = await updateCourierProvider(params.data.code, body.data);
  res.status(200).json({ message: "Courier provider updated successfully", provider });
}

export async function postMyDeliveryLocation(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user || req.user.identityType !== "DELIVERY_AGENT") {
    throw new AppError("Delivery partner authentication required", 401);
  }
  const params = deliveryEventsParamsSchema.safeParse(req.params);
  const body = agentLocationUpdateSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { deliveryId: ["Invalid delivery ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const result = await recordAssignedAgentLocation(params.data.deliveryId, req.user.id, body.data);
  res.status(result.duplicate ? 200 : 201).json({
    message: result.duplicate ? "Location update already recorded" : "Location update recorded successfully",
    ...result,
  });
}

export async function getDeliveryTrackingEvents(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = deliveryEventsParamsSchema.safeParse(req.params);
  if (!params.success) throw new AppError("Invalid delivery ID", 400);
  const events = await listDeliveryTrackingEvents(params.data.deliveryId);
  res.status(200).json({ message: "Delivery tracking events retrieved successfully", events });
}

export async function postDeliveryTrackingEvent(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = deliveryEventsParamsSchema.safeParse(req.params);
  const body = staffRecordTrackingEventSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { deliveryId: ["Invalid delivery ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const result = await recordDeliveryTrackingEvent(params.data.deliveryId, body.data);
  res.status(result.duplicate ? 200 : 201).json({
    message: result.duplicate ? "Tracking event already recorded" : "Tracking event recorded successfully",
    ...result,
  });
}


export async function putCourierProviderCredentials(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = providerCodeSchema.safeParse(req.params);
  const body = courierProviderCredentialsSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { code: ["Invalid provider code"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const credential = await saveCourierProviderCredentials(params.data.code.toLowerCase(), body.data.credentials);
  res.status(200).json({
    message: "Courier provider credentials encrypted and saved successfully",
    credential,
  });
}

export async function getCourierProviderCredentialsStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = providerCodeSchema.safeParse(req.params);
  if (!params.success) throw new AppError("Invalid provider code", 400);
  const credential = await getCourierProviderCredentialStatus(params.data.code.toLowerCase());
  res.status(200).json({
    message: "Courier provider credential status retrieved successfully",
    credential,
  });
}


export async function postCourierShipment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = courierShipmentParamsSchema.safeParse(req.params);
  const body = requestCourierShipmentSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { deliveryId: ["Invalid delivery ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const result = await requestCourierShipment(params.data.deliveryId, body.data.idempotencyKey);
  res.status(result.duplicate ? 200 : 202).json({
    message: result.duplicate ? "Courier shipment request already exists" : "Courier shipment creation queued",
    ...result,
  });
}

export async function postCourierTrackingQuery(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = courierShipmentIdParamsSchema.safeParse(req.params);
  if (!params.success) throw new AppError("Invalid courier shipment ID", 400);
  const result = await requestCourierTracking(params.data.shipmentId);
  res.status(202).json({ message: "Courier tracking query queued", ...result });
}

export async function postCourierShipmentCancellation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = courierShipmentIdParamsSchema.safeParse(req.params);
  const body = cancelCourierShipmentSchema.safeParse(req.body ?? {});
  if (!params.success || !body.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: {
        ...(!params.success ? { shipmentId: ["Invalid courier shipment ID"] } : {}),
        ...(body.success ? {} : z.flattenError(body.error).fieldErrors),
      },
    });
    return;
  }
  const result = await requestCourierCancellation(params.data.shipmentId, body.data.reason);
  res.status(202).json({ message: "Courier shipment cancellation queued", ...result });
}


export async function postCourierShipmentReconciliation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = courierShipmentIdParamsSchema.safeParse(req.params);
  if (!params.success) throw new AppError("Invalid courier shipment ID", 400);
  const result = await requestCourierReconciliation(params.data.shipmentId);
  res.status(202).json({ message: "Courier shipment reconciliation queued", ...result });
}


export async function getCourierShipmentOperationsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const params = courierShipmentIdParamsSchema.safeParse(req.params);
  if (!params.success) throw new AppError("Invalid courier shipment ID", 400);
  const shipment = await getCourierShipmentOperations(params.data.shipmentId);
  res.status(200).json({
    message: "Courier shipment and operation history retrieved successfully",
    shipment,
  });
}
