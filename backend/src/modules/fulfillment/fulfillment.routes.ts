import { Router } from "express";
import { allocate, create, listReady, listWorkQueue, updateStatus, pickItem, reconcileWorkQueueReservations } from "./fulfillment.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";

const router = Router();

router.get("/ready-orders", authenticate, authorize("fulfillment.read"), listReady);
router.get("/work-queue", authenticate, authorize("fulfillment.read"), listWorkQueue);
router.post("/work-queue/reconcile-legacy-reservations", authenticate, authorize("fulfillment.manage"), reconcileWorkQueueReservations);
router.post("/", authenticate, authorize("fulfillment.manage"), create);
router.post(
  "/:fulfillmentId/packages",
  authenticate,
  authorize("fulfillment.manage"),
  allocate,
);
router.post(
  "/package-items/:packageItemId/picks",
  authenticate,
  authorize("fulfillment.manage"),
  pickItem,
);
router.patch(
  "/packages/:packageId/status",
  authenticate,
  authorize("fulfillment.manage"),
  updateStatus,
);

export default router;
