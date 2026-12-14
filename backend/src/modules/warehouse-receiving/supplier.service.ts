import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";

export interface SupplierInput {
  code: string; name: string; email?: string | undefined; phone?: string | undefined; contactName?: string | undefined;
  address?: string | undefined; city?: string | undefined; state?: string | undefined; notes?: string | undefined; paymentTerms?: string | undefined; defaultCurrency?: string | undefined;
}
export async function listSuppliers(includeInactive = false) {
  return prisma.supplier.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { purchaseOrders: true } } },
  });
}
export async function getSupplier(id: string) {
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: { purchaseOrders: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, reference: true, supplierName: true, status: true, currency: true, createdAt: true } } },
  });
  if (!supplier) throw new AppError("Supplier not found", 404);
  return supplier;
}
export async function createSupplier(actorId: string, input: SupplierInput) {
  const supplier = await prisma.$transaction(async tx => {
    const created = await tx.supplier.create({ data: {
      code: input.code.trim().toUpperCase(), name: input.name.trim(),
      ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() || null } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
      ...(input.contactName !== undefined ? { contactName: input.contactName.trim() || null } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() || null } : {}),
      ...(input.city !== undefined ? { city: input.city.trim() || null } : {}),
      ...(input.state !== undefined ? { state: input.state.trim() || null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
      ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms.trim() || null } : {}),
      ...(input.defaultCurrency !== undefined ? { defaultCurrency: input.defaultCurrency.trim().toUpperCase() || null } : {}),
    }});
    await createAuditLog(tx, { staffAccountId: actorId, action: "SUPPLIER_CREATED", entity: "Supplier", entityId: created.id, newValues: { code: created.code, name: created.name } });
    return created;
  });
  return supplier;
}
export type SupplierUpdateInput = { [K in keyof SupplierInput]?: SupplierInput[K] | undefined } & { isActive?: boolean | undefined };
export async function updateSupplier(actorId: string, id: string, input: SupplierUpdateInput) {
  return prisma.$transaction(async tx => {
    const existing = await tx.supplier.findUnique({ where: { id } });
    if (!existing) throw new AppError("Supplier not found", 404);
    const updated = await tx.supplier.update({ where: { id }, data: {
      ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() || null } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
      ...(input.contactName !== undefined ? { contactName: input.contactName.trim() || null } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() || null } : {}),
      ...(input.city !== undefined ? { city: input.city.trim() || null } : {}),
      ...(input.state !== undefined ? { state: input.state.trim() || null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
      ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms.trim() || null } : {}),
      ...(input.defaultCurrency !== undefined ? { defaultCurrency: input.defaultCurrency.trim().toUpperCase() || null } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    }});
    await createAuditLog(tx, { staffAccountId: actorId, action: "SUPPLIER_UPDATED", entity: "Supplier", entityId: id, oldValues: { code: existing.code, name: existing.name, isActive: existing.isActive, paymentTerms: existing.paymentTerms, defaultCurrency: existing.defaultCurrency }, newValues: { code: updated.code, name: updated.name, isActive: updated.isActive, paymentTerms: updated.paymentTerms, defaultCurrency: updated.defaultCurrency } });
    return updated;
  });
}
