import type { CookieOptions, Response } from "express";
import { env } from "../../config/env";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";

export const DELIVERY_AGENT_REFRESH_COOKIE = "cc_delivery_agent_refresh";
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
  sameSite: env.COOKIE_SAME_SITE,
  path: "/api/v1/delivery-agent-auth",
  maxAge: REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
};

export function setDeliveryAgentRefreshCookie(res: Response, token: string): void {
  res.cookie(DELIVERY_AGENT_REFRESH_COOKIE, token, cookieOptions);
}
export function clearDeliveryAgentRefreshCookie(res: Response): void {
  const { maxAge: _maxAge, ...options } = cookieOptions;
  res.clearCookie(DELIVERY_AGENT_REFRESH_COOKIE, options);
}
