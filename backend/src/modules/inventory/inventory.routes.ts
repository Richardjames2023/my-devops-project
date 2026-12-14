import { Router } from "express";
import { availability, create, expiryReport, expireStaleReservations, replenishment } from "./inventory.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";

const router = Router();

router.get("/availability", authenticate, authorize("inventory.receive"), availability);
router.get("/replenishment", authenticate, authorize("inventory.receive"), replenishment);\nrouter.get("/expiry", authenticate, authorize("inventory.receive"), expiryReport);

router.post(
  "/reservations/expire-stale",
  authenticate,
  authorize("inventory.manage"),
  expireStaleReservations,
);


router.post(
  "/",
  authenticate,
  authorize("inventory.manage"),
  create,
);

export default router;