import { Router } from "express";
import { login, refresh, logout, me, createTrackingSession, deleteTrackingSession } from "./delivery-agent-auth.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { requireDeliveryAgent } from "../../common/middleware/identity";
import { loginLimiter, refreshLimiter } from "../../common/middleware/rate-limit.middleware";

const router = Router();
router.post("/login", loginLimiter, login);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", refreshLimiter, logout);
router.get("/me", authenticate, requireDeliveryAgent, me);
router.post("/tracking-sessions", authenticate, requireDeliveryAgent, createTrackingSession);
router.delete("/tracking-sessions/:sessionId", authenticate, requireDeliveryAgent, deleteTrackingSession);
export default router;
