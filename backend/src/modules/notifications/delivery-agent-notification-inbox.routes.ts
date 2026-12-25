import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { requireDeliveryAgent } from "../../common/middleware/authorize";
import { getInbox, markAllRead, markRead } from "./notification-inbox.controller";

const router = Router();
router.use(authenticate, requireDeliveryAgent);
router.get("/", getInbox);
router.patch("/read-all", markAllRead);
router.patch("/:notificationId/read", markRead);

export default router;
