import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import { registrationLimiter } from "../../common/middleware/rate-limit.middleware";
import {
  createInvitation, listInvitations, revokeInvitation, exchangeInvitation, acceptInvitation,
} from "./delivery-agent-invitation.controller";

const router = Router();
router.get("/invitations", authenticate, authorize("orders.manage"), listInvitations);
router.post("/invitations", authenticate, authorize("orders.manage"), registrationLimiter, createInvitation);
router.delete("/invitations/:invitationId", authenticate, authorize("orders.manage"), revokeInvitation);
router.post("/invitation/exchange", registrationLimiter, exchangeInvitation);
router.post("/accept-invitation", registrationLimiter, acceptInvitation);
export default router;
