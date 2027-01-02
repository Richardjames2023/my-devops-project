import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import { requireDeliveryAgent } from "../../common/middleware/identity";
import {
  getCourierProviders,
  postCourierProvider,
  patchCourierProvider,
  getDeliveryTrackingEvents,
  postDeliveryTrackingEvent,
  postMyDeliveryLocation,
  putCourierProviderCredentials,
  getCourierProviderCredentialsStatus,
  postCourierShipment,
  postCourierTrackingQuery,
  postCourierShipmentCancellation,
  postCourierShipmentReconciliation,
  getCourierShipmentOperationsController,
} from "./hybrid-delivery.controller";

const router = Router();

router.get("/courier-providers", authenticate, authorize("deliveries.read"), getCourierProviders);
router.post("/courier-providers", authenticate, authorize("deliveries.manage"), postCourierProvider);
router.patch("/courier-providers/:code", authenticate, authorize("deliveries.manage"), patchCourierProvider);
router.get("/courier-providers/:code/credentials", authenticate, authorize("deliveries.read"), getCourierProviderCredentialsStatus);
router.put("/courier-providers/:code/credentials", authenticate, authorize("deliveries.manage"), putCourierProviderCredentials);
router.post("/mine/:deliveryId/location", authenticate, requireDeliveryAgent, postMyDeliveryLocation);
router.get("/:deliveryId/tracking-events", authenticate, authorize("deliveries.read"), getDeliveryTrackingEvents);
router.post("/:deliveryId/tracking-events", authenticate, authorize("deliveries.manage"), postDeliveryTrackingEvent);
router.post("/:deliveryId/courier-shipments", authenticate, authorize("deliveries.manage"), postCourierShipment);
router.post("/courier-shipments/:shipmentId/tracking-queries", authenticate, authorize("deliveries.manage"), postCourierTrackingQuery);
router.post("/courier-shipments/:shipmentId/cancellation", authenticate, authorize("deliveries.manage"), postCourierShipmentCancellation);
router.post("/courier-shipments/:shipmentId/reconciliation", authenticate, authorize("deliveries.manage"), postCourierShipmentReconciliation);
router.get("/courier-shipments/:shipmentId/operations", authenticate, authorize("deliveries.read"), getCourierShipmentOperationsController);

export default router;
