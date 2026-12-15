import type { NextFunction, Response } from "express";
import { AppError } from "../errors/AppError";
import type { AuthenticatedRequest } from "./authenticate";
import prisma from "../../infrastructure/prisma/client";

export { requireCustomer, requireStaff } from "./identity";

export function authorize(permission: string) {
  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!req.user) {
      next(new AppError("Authentication required", 401));
      return;
    }

    if (req.user.identityType !== "STAFF") {
      next(new AppError("A staff account is required", 403));
      return;
    }

    try {
      // Resolve current roles and permissions on every protected staff request.
      // This makes role revocation effective immediately instead of waiting
      // for an access token to expire.
      const staff = await prisma.staffAccount.findUnique({
        where: { id: req.user.id },
        select: {
          status: true,
          sessionVersion: true,
          roles: {
            select: {
              role: {
                select: {
                  name: true,
                  permissions: {
                    select: { permission: { select: { name: true } } },
                  },
                },
              },
            },
          },
        },
      });

      if (!staff || staff.status !== "ACTIVE" ||
          staff.roles.some(({ role }) => role.name === "DELIVERY_AGENT") ||
          staff.sessionVersion !== (req.user.sessionVersion ?? 0)) {
        next(new AppError("Staff account is inactive or its session has expired", 401));
        return;
      }

      const roles = staff.roles.map(({ role }) => role.name);
      const permissions = [...new Set(staff.roles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.name),
      ))];

      req.user.roles = roles;
      req.user.permissions = permissions;

      // BUSINESS_OWNER is the platform super-role. Treat it as authoritative
      // even if a live database is missing one of the seeded role-permission
      // join rows; ordinary roles remain strictly permission-scoped.
      if (!roles.includes("BUSINESS_OWNER") && !permissions.includes(permission)) {
        next(new AppError("You do not have permission to perform this action", 403));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
