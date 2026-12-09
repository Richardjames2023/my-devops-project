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
} from "./delivery.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize, requireCustomer } from "../../common/middleware/authorize";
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
  getMyDeliveryAgentProfileController,
);

router.patch(
  "/agent-profile/me",
  authenticate,
  updateMyDeliveryAgentProfileController,
);

router.get(
  "/mine",
  authenticate,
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