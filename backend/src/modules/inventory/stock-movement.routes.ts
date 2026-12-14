import { Router } from "express";
import { adjust, create, list } from "./stock-movement.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";

const router = Router();\n\nrouter.get("/", authenticate, authorize("inventory.receive"), list);

router.post(
  "/adjustments",
  authenticate,
  authorize("inventory.manage"),
  adjust,
);

router.post(
  "/",
  authenticate,
  authorize("inventory.manage"),
  create,
);

export default router;
