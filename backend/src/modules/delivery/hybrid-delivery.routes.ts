import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import {
  getCourierProviders,
  postCourierProvider,
  patchCourierProvider,
  getDeliveryTrackingEvents,
  postDeliveryTrackingEvent,
} from "./hybrid-delivery.controller";

const router = Router();

router.get("/courier-providers", authenticate, authorize("deliveries.read"), getCourierProviders);
router.post("/courier-providers", authenticate, authorize("deliveries.manage"), postCourierProvider);
router.patch("/courier-providers/:code", authenticate, authorize("deliveries.manage"), patchCourierProvider);
router.get("/:deliveryId/tracking-events", authenticate, authorize("deliveries.read"), getDeliveryTrackingEvents);
router.post("/:deliveryId/tracking-events", authenticate, authorize("deliveries.manage"), postDeliveryTrackingEvent);

export default router;
