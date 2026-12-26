import jwt from "jsonwebtoken";
import {
  JWT_ACCESS_SECRET,
  ACCESS_TOKEN_EXPIRES_IN,
} from "../../config/auth";

export type AuthIdentityType = "CUSTOMER" | "STAFF" | "DELIVERY_AGENT";

export interface AccessTokenPayload {
  sub: string;
  identityType?: AuthIdentityType;
  sessionVersion?: number;
  roles: string[];
  permissions: string[];
}

export function generateAccessToken(
  payload: AccessTokenPayload,
): string {
  return jwt.sign(payload, JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
  });
}
