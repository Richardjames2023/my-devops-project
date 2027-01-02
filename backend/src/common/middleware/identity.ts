import type { NextFunction, Response } from "express";
import { AppError } from "../errors/AppError";
import prisma from "../../infrastructure/prisma/client";
import type { AuthenticatedRequest } from "./authenticate";

export async function requireCustomer(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    next(new AppError("Authentication required", 401));
    return;
  }
  if (req.user.identityType !== "CUSTOMER") {
    next(new AppError("This endpoint is available to customer accounts only", 403));
    return;
  }

  try {
    // JWT claims are not sufficient proof of a current customer identity.
    // This also invalidates legacy staff-only tokens that predate identityType.
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        isActive: true,
        emailVerified: true,
        sessionVersion: true,
        userRoles: { select: { role: { select: { name: true } } } },
      },
    });

    if (!user || !user.isActive || !user.emailVerified || user.sessionVersion !== (req.user.sessionVersion ?? 0)) {
      next(new AppError("Customer account is inactive, unverified, or unavailable", 403));
      return;
    }

    const roles = user.userRoles.map(({ role }) => role.name);
    if (!roles.includes("CUSTOMER")) {
      next(new AppError("This endpoint is available to customer accounts only", 403));
      return;
    }

    // Keep the request identity aligned with current database state.
    req.user.roles = roles;
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireStaff(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    next(new AppError("Authentication required", 401));
    return;
  }
  if (req.user.identityType !== "STAFF") {
    next(new AppError("A staff account is required", 403));
    return;
  }

  try {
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
                permissions: { select: { permission: { select: { name: true } } } },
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

    req.user.roles = staff.roles.map(({ role }) => role.name);
    req.user.permissions = [...new Set(staff.roles.flatMap(({ role }) =>
      role.permissions.map(({ permission }) => permission.name),
    ))];
    next();
  } catch (error) {
    next(error);
  }
}


export async function requireDeliveryAgent(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    next(new AppError("Authentication required", 401));
    return;
  }
  if (req.user.identityType !== "DELIVERY_AGENT") {
    next(new AppError("A delivery partner account is required", 403));
    return;
  }

  try {
    const account = await prisma.deliveryAgentAccount.findUnique({
      where: { id: req.user.id },
      select: {
        status: true,
        sessionVersion: true,
        emailVerifiedAt: true,
        profile: { select: { id: true } },
      },
    });
    if (!account || account.status !== "ACTIVE" || !account.emailVerifiedAt ||
        account.sessionVersion !== (req.user.sessionVersion ?? 0) || !account.profile) {
      next(new AppError("Delivery partner account is inactive or its session has expired", 401));
      return;
    }
    req.user.roles = ["DELIVERY_AGENT"];
    req.user.permissions = [];
    next();
  } catch (error) {
    next(error);
  }
}


export async function requireDeliveryAgentOrDeliveryManager(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) { next(new AppError("Authentication required", 401)); return; }
  try {
    if (req.user.identityType === "DELIVERY_AGENT") {
      await requireDeliveryAgent(req, _res, next);
      return;
    }
    if (req.user.identityType !== "STAFF") {
      next(new AppError("A delivery partner or delivery manager account is required", 403));
      return;
    }
    const staff = await prisma.staffAccount.findUnique({
      where: { id: req.user.id },
      select: {
        status: true, sessionVersion: true,
        roles: { select: { role: { select: { name: true, permissions: { select: { permission: { select: { name: true } } } } } } } },
      },
    });
    if (!staff || staff.status !== "ACTIVE" || staff.sessionVersion !== (req.user.sessionVersion ?? 0) ||
        staff.roles.some(({ role }) => role.name === "DELIVERY_AGENT")) {
      next(new AppError("Staff account is inactive or unavailable", 401)); return;
    }
    const roles = staff.roles.map(({ role }) => role.name);
    const permissions = [...new Set(staff.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.name)))];
    if (!roles.includes("BUSINESS_OWNER") && !permissions.includes("deliveries.manage") && !permissions.includes("orders.manage")) {
      next(new AppError("You do not have permission to manage deliveries", 403)); return;
    }
    req.user.roles = roles; req.user.permissions = permissions; next();
  } catch (error) { next(error); }
}
