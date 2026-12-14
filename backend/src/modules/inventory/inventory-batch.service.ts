import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";

/** Keep FIFO cost layers aligned with a location-level quantity adjustment. */
export async function applyFifoLocationDelta(
  tx: Prisma.TransactionClient,
  input: { locationId: string; productVariantId: string; delta: number; reference: string },
): Promise<void> {
  if (!Number.isSafeInteger(input.delta) || input.delta === 0) return;
  const variant = await tx.productVariant.findUnique({
    where: { id: input.productVariantId },
    select: { costPrice: true, product: { select: { category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
  });
  if (!variant) throw new AppError("Product variant not found while creating inventory cost layer", 404);
  if (input.delta > 0) {
    if (variant.product.category.requiresBatchTracking || variant.product.category.requiresExpiryTracking || variant.product.category.requiresSerialTracking) {
      throw new AppError("This category requires batch, expiry or serial details. Increase stock through a recorded goods receipt instead of a generic adjustment.", 409);
    }
    const batch = await tx.inventoryBatch.create({
      data: {
        productVariantId: input.productVariantId,
        batchNumber: input.reference.slice(0, 100),
        unitCost: variant.costPrice ?? 0,
        isCostEstimated: variant.costPrice === null,
      },
    });
    await tx.inventoryBatchLocationBalance.create({
      data: { batchId: batch.id, locationId: input.locationId, quantity: input.delta },
    });
    return;
  }
  if (variant.product.category.requiresSerialTracking) {
    const serialUnits = await tx.inventorySerialUnit.findMany({
      where: { productVariantId: input.productVariantId, locationId: input.locationId, status: "AVAILABLE" },
      orderBy: { serialNumber: "asc" },
      take: Math.abs(input.delta),
      select: { id: true },
    });
    if (serialUnits.length !== Math.abs(input.delta)) {
      throw new AppError("Serial-tracked stock does not have enough serial records to support this reduction", 409);
    }
    await tx.inventorySerialUnit.updateMany({
      where: { id: { in: serialUnits.map(unit => unit.id) } },
      data: { locationId: null, status: "WRITTEN_OFF" },
    });
  }
  const balances = await tx.inventoryBatchLocationBalance.findMany({
    where: { locationId: input.locationId, quantity: { gt: 0 }, batch: { productVariantId: input.productVariantId } },
    include: { batch: { select: { id: true, receivedAt: true, expiryDate: true } } },
    orderBy: variant.product.category.requiresExpiryTracking
      ? [{ batch: { expiryDate: "asc" } }, { batch: { receivedAt: "asc" } }, { batchId: "asc" }]
      : [{ batch: { receivedAt: "asc" } }, { batchId: "asc" }],
  });
  let remaining = Math.abs(input.delta);
  for (const balance of balances) {
    if (!remaining) break;
    const take = Math.min(balance.quantity, remaining);
    const updated = await tx.inventoryBatchLocationBalance.updateMany({
      where: { id: balance.id, quantity: { gte: take } },
      data: { quantity: { decrement: take } },
    });
    if (updated.count !== 1) throw new AppError("FIFO batch changed during inventory adjustment", 409);
    remaining -= take;
  }
  if (remaining > 0) throw new AppError("FIFO cost layers do not cover this location balance; reconcile batches before reducing stock", 409);
}
