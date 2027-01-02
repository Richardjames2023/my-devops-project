import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
} from "./auth.controller";
import { authenticate } from "../../common/middleware/authenticate";
import { requireCustomer } from "../../common/middleware/authorize";
import {
  registrationLimiter,
  loginLimiter,
  refreshLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
} from "../../common/middleware/rate-limit.middleware";
import {
  googleSignIn,
  facebookSignIn,
  linkGoogle,
  linkFacebook,
} from "./social-auth.controller";

const router = Router();

router.post("/register", registrationLimiter, register);
router.post("/verify-email", registrationLimiter, verifyEmail);
router.post("/verify-email/resend", registrationLimiter, resendVerificationEmail);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);
router.post("/login", loginLimiter, login);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", logout);
router.post("/google", loginLimiter, googleSignIn);
router.post("/facebook", loginLimiter, facebookSignIn);

router.post("/google/link", authenticate, requireCustomer, linkGoogle);
router.post("/facebook/link", authenticate, requireCustomer, linkFacebook);

router.get("/me", authenticate, requireCustomer, getMe);

export default router;
