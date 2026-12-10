import { Router } from "express";
import { acceptInvitation, exchangeInvitation, login, refresh, logout, me, forgotPassword, resetPassword } from "./staff-auth.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { requireStaff } from "../../common/middleware/authorize";
import { loginLimiter, refreshLimiter, registrationLimiter, forgotPasswordLimiter, resetPasswordLimiter } from "../../common/middleware/rate-limit.middleware";

const router = Router();
router.post("/invitation/exchange", registrationLimiter, exchangeInvitation);
router.post("/accept-invitation", registrationLimiter, acceptInvitation);
router.post("/login", loginLimiter, login);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", refreshLimiter, logout);
router.get("/me", authenticate, requireStaff, me);
export default router;
