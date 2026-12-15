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
import { authorize, requireCustomer, requireStaff } from "../../common/middleware/authorize";
import { guestOrderRetrievalLimiter } from "../../common/middleware/rate-limit.middleware";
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
  authorize("orders.manage"),
  listDispatchDeliveriesController,
);

router.get(
  "/agents",
  authenticate,
  authorize("orders.manage"),
  listDeliveryAgentsController,
);

router.get("/hubs", authenticate, authorize("orders.manage"), listDeliveryHubsController);
router.post("/hubs", authenticate, authorize("orders.manage"), createDeliveryHubController);
router.patch("/hubs/:hubId", authenticate, authorize("orders.manage"), updateDeliveryHubController);
router.post("/hubs/:hubId/agents/:staffAccountId", authenticate, authorize("orders.manage"), assignDeliveryAgentToHubController);
router.delete("/hubs/:hubId/agents/:staffAccountId", authenticate, authorize("orders.manage"), unassignDeliveryAgentFromHubController);

router.get(
  "/agent-profile/me",
  authenticate,
  requireStaff,
  getMyDeliveryAgentProfileController,
);

router.patch(
  "/agent-profile/me",
  authenticate,
  requireStaff,
  updateMyDeliveryAgentProfileController,
);

// Delivery agents manage only their own registered vehicles.
router.get("/agent-profile/me/vehicles", authenticate, requireStaff, listMyAgentVehiclesController);
router.post("/agent-profile/me/vehicles", authenticate, requireStaff, createMyAgentVehicleController);
router.patch("/agent-profile/me/vehicles/:vehicleId", authenticate, requireStaff, updateMyAgentVehicleController);
router.post("/agent-profile/me/vehicles/:vehicleId/resubmit", authenticate, requireStaff, resubmitMyAgentVehicleController);
router.delete("/agent-profile/me/vehicles/:vehicleId", authenticate, requireStaff, deactivateMyAgentVehicleController);
router.post(
  "/agent-profile/me/vehicles/:vehicleId/documents/:documentType",
  authenticate,
  requireStaff,
  uploadAgentVehicleDocument,
  uploadMyAgentVehicleDocumentController,
);
router.get(
  "/agent-profile/me/vehicles/:vehicleId/documents/:documentType",
  authenticate,
  requireStaff,
  getMyAgentVehicleDocumentController,
);


// Operations staff review submitted vehicle registrations and evidence.
router.get("/agent-vehicles/review", authenticate, authorize("orders.manage"), listAgentVehiclesForReviewController);
router.patch("/agent-vehicles/:vehicleId/review", authenticate, authorize("orders.manage"), reviewAgentVehicleController);
router.get(
  "/agent-vehicles/:vehicleId/documents/:documentType",
  authenticate,
  authorize("orders.manage"),
  getAgentVehicleDocumentForReviewController,
);


router.get(
  "/mine",
  authenticate,
  requireStaff,
  authorize("deliveries.read"),
  listAssignedDeliveriesController,
);

router.post(
  "/",
  authenticate,
  authorize("fulfillment.manage"),
  create,
);

router.patch(
  "/:deliveryId/assignment",
  authenticate,
  authorize("orders.manage"),
  assignDeliveryController,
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
  authorize("deliveries.manage"),
  updateStatus,
);

router.post(
  "/:deliveryId/attempts",
  authenticate,
  authorize("deliveries.manage"),
  createDeliveryAttemptController,
);

export default router;