import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import { assign, get, hold, list, note } from "./staff-order.controller";

const router = Router();

router.use(authenticate);
router.get("/", authorize("orders.read"), list);
router.get("/:orderId", authorize("orders.read"), get);
router.patch("/:orderId/assignment", authorize("orders.manage"), assign);
router.patch("/:orderId/hold", authorize("orders.manage"), hold);
router.post("/:orderId/notes", authorize("orders.manage"), note);

export default router;
