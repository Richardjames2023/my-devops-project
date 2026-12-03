import type { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";

async function lockCustomerAddressBook(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

export interface CustomerAddressInput {
  label: string;
  fullName: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  nearestLandmark?: string | undefined;
  isDefault?: boolean | undefined;
}

export async function listCustomerAddresses(userId: string) {
  return prisma.customerAddress.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

export async function createCustomerAddress(userId: string, input: CustomerAddressInput) {
  return prisma.$transaction(async (tx) => {
    await lockCustomerAddressBook(tx, userId);
    const count = await tx.customerAddress.count({ where: { userId } });
    const makeDefault = input.isDefault === true || count === 0;
    if (makeDefault) await tx.customerAddress.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.customerAddress.create({
      data: {
        userId,
        label: input.label,
        fullName: input.fullName,
        phone: input.phone,
        address: input.address,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        nearestLandmark: input.nearestLandmark ?? null,
        isDefault: makeDefault,
      },
    });
  });
}

export async function updateCustomerAddress(userId: string, addressId: string, input: CustomerAddressInput) {
  return prisma.$transaction(async (tx) => {
    await lockCustomerAddressBook(tx, userId);
    const existing = await tx.customerAddress.findFirst({ where: { id: addressId, userId }, select: { id: true } });
    if (!existing) throw new AppError("Address not found", 404);
    if (input.isDefault === true) await tx.customerAddress.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.customerAddress.update({
      where: { id: addressId },
      data: {
        label: input.label,
        fullName: input.fullName,
        phone: input.phone,
        address: input.address,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        nearestLandmark: input.nearestLandmark ?? null,
        ...(input.isDefault === undefined ? {} : { isDefault: input.isDefault }),
      },
    });
  });
}

export async function deleteCustomerAddress(userId: string, addressId: string) {
  return prisma.$transaction(async (tx) => {
    await lockCustomerAddressBook(tx, userId);
    const existing = await tx.customerAddress.findFirst({ where: { id: addressId, userId }, select: { id: true, isDefault: true } });
    if (!existing) throw new AppError("Address not found", 404);
    await tx.customerAddress.delete({ where: { id: addressId } });
    if (existing.isDefault) {
      const next = await tx.customerAddress.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true } });
      if (next) await tx.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return { deleted: true };
  });
}
