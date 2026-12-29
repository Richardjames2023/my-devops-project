import { Router } from "express";
import {
  create,
  assignDeliveryController,
  listAssignedDeliveriesController,
  updateStatus,
  createDeliveryAttemptController,
  listDispatchDeliveriesController,
  listDeliveryAgentsController,
  getMyDeliveryAgentProfileController,
  updateMyDeliveryAgentProfileController,
  listDeliveryHubsController,
  createDeliveryHubController,
  updateDeliveryHubController,
  assignDeliveryAgentToHubController,
  unassignDeliveryAgentFromHubController,
  listMyAgentVehiclesController,
  createMyAgentVehicleController,
  updateMyAgentVehicleController,
  deactivateMyAgentVehicleController,
  resubmitMyAgentVehicleController,
  listAgentVehiclesForReviewController,
  reviewAgentVehicleController,
} from "./delivery.controller";
import {
  uploadMyAgentVehicleDocumentController,
  getMyAgentVehicleDocumentController,
  getAgentVehicleDocumentForReviewController,
} from "./agent-vehicle-document.controller";
import { uploadAgentVehicleDocument } from "./agent-vehicle-document.upload";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize, requireCustomer } from "../../common/middleware/authorize";
import { requireDeliveryAgent, requireDeliveryAgentOrDeliveryManager } from "../../common/middleware/identity";
import { guestOrderRetrievalLimiter, deliveryAgentLocationLimiter } from "../../common/middleware/rate-limit.middleware";
import { recordMyDeliveryLocationController } from "./agent-location.controller";
import { requireDeliveryTrackingToken } from "./agent-location-tracking.middleware";
import {
  updateTracking,
  getCustomerTracking,
  getGuestTracking,
} from "./delivery-tracking.controller";

const router = Router();

// Customer tracking: ownership is checked against the authenticated user.
router.get("/orders/:orderId/tracking", authenticate, requireCustomer, getCustomerTracking);

// Guest tracking requires the original high-entropy guest order token.
router.get(
  "/guest/orders/:orderId/tracking",
  guestOrderRetrievalLimiter,
  getGuestTracking,
);

router.get(
  "/dispatch",
  authenticate,
  authorize("deliveries.read"),
  listDispatchDeliveriesController,
);

router.get(
  "/agents",
  authenticate,
  authorize("deliveries.read"),
  listDeliveryAgentsController,
);

router.get("/hubs", authenticate, authorize("deliveries.read"), listDeliveryHubsController);
router.post("/hubs", authenticate, authorize("deliveries.manage"), createDeliveryHubController);
router.patch("/hubs/:hubId", authenticate, authorize("deliveries.manage"), updateDeliveryHubController);
router.post("/hubs/:hubId/agents/:deliveryAgentAccountId", authenticate, authorize("deliveries.manage"), assignDeliveryAgentToHubController);
router.delete("/hubs/:hubId/agents/:deliveryAgentAccountId", authenticate, authorize("deliveries.manage"), unassignDeliveryAgentFromHubController);

router.get(
  "/agent-profile/me",
  authenticate,
  requireDeliveryAgent,
  getMyDeliveryAgentProfileController,
);

router.patch(
  "/agent-profile/me",
  authenticate,
  requireDeliveryAgent,
  updateMyDeliveryAgentProfileController,
);

// Delivery agents manage only their own registered vehicles.
router.get("/agent-profile/me/vehicles", authenticate, requireDeliveryAgent, listMyAgentVehiclesController);
router.post("/agent-profile/me/vehicles", authenticate, requireDeliveryAgent, createMyAgentVehicleController);
router.patch("/agent-profile/me/vehicles/:vehicleId", authenticate, requireDeliveryAgent, updateMyAgentVehicleController);
router.post("/agent-profile/me/vehicles/:vehicleId/resubmit", authenticate, requireDeliveryAgent, resubmitMyAgentVehicleController);
router.delete("/agent-profile/me/vehicles/:vehicleId", authenticate, requireDeliveryAgent, deactivateMyAgentVehicleController);
router.post(
  "/agent-profile/me/vehicles/:vehicleId/documents/:documentType",
  authenticate,
  requireDeliveryAgent,
  uploadAgentVehicleDocument,
  uploadMyAgentVehicleDocumentController,
);
router.get(
  "/agent-profile/me/vehicles/:vehicleId/documents/:documentType",
  authenticate,
  requireDeliveryAgent,
  getMyAgentVehicleDocumentController,
);


// Operations staff review submitted vehicle registrations and evidence.
router.get("/agent-vehicles/review", authenticate, authorize("deliveries.manage"), listAgentVehiclesForReviewController);
router.patch("/agent-vehicles/:vehicleId/review", authenticate, authorize("deliveries.manage"), reviewAgentVehicleController);
router.get(
  "/agent-vehicles/:vehicleId/documents/:documentType",
  authenticate,
  authorize("deliveries.manage"),
  getAgentVehicleDocumentForReviewController,
);


router.get(
  "/mine",
  authenticate,
  requireDeliveryAgent,
  listAssignedDeliveriesController,
);

router.post(
  "/",
  authenticate,
  authorize("deliveries.manage"),
  create,
);

router.patch(
  "/:deliveryId/assignment",
  authenticate,
  authorize("deliveries.manage"),
  assignDeliveryController,
);

router.post(
  "/:deliveryId/location",
  (req, res, next) => {
    if (req.headers["x-delivery-tracking-token"] !== undefined) {
      return requireDeliveryTrackingToken(req as never, res, next);
    }
    return authenticate(req as never, res, next);
  },
  (req, res, next) => {
    if (req.headers["x-delivery-tracking-token"] !== undefined) return next();
    return requireDeliveryAgent(req as never, res, next);
  },
  deliveryAgentLocationLimiter,
  recordMyDeliveryLocationController,
);

router.patch(
  "/:deliveryId/tracking",
  authenticate,
  authorize("deliveries.manage"),
  updateTracking,
);

router.patch(
  "/:deliveryId/status",
  authenticate,
  requireDeliveryAgentOrDeliveryManager,
  updateStatus,
);

router.post(
  "/:deliveryId/attempts",
  authenticate,
  requireDeliveryAgentOrDeliveryManager,
  createDeliveryAttemptController,
);

export default router;