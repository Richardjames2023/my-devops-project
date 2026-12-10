import type { CookieOptions, Response } from "express";
import { env } from "../../config/env";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";

export const STAFF_REFRESH_COOKIE = "cc_staff_refresh";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
  sameSite: env.COOKIE_SAME_SITE,
  path: "/api/v1/staff-auth",
  maxAge: REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
};

export function setStaffRefreshCookie(res: Response, token: string): void {
  res.cookie(STAFF_REFRESH_COOKIE, token, cookieOptions);
}

export function clearStaffRefreshCookie(res: Response): void {
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions;
  res.clearCookie(STAFF_REFRESH_COOKIE, clearOptions);
}
