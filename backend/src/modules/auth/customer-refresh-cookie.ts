import type { CookieOptions, Response } from "express";
import { env } from "../../config/env";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";

export const CUSTOMER_REFRESH_COOKIE = "cc_customer_refresh";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
  sameSite: env.COOKIE_SAME_SITE,
  path: "/api/v1/auth",
  maxAge: REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
};

export function setCustomerRefreshCookie(res: Response, token: string): void {
  res.cookie(CUSTOMER_REFRESH_COOKIE, token, cookieOptions);
}

export function clearCustomerRefreshCookie(res: Response): void {
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions;
  res.clearCookie(CUSTOMER_REFRESH_COOKIE, clearOptions);
}
