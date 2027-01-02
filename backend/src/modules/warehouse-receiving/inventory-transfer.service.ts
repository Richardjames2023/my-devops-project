import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import { assertWarehouseStaffAccess, getAccessibleWarehouseIds } from "./warehouse-access.service";

type TransferLineInput = {
  productVariantId: string;
  sourceLocationId: string;
  destinationLocationId: string;
  quantity: number;
};

export async function createInventoryTransfer(
  input: { sourceWarehouseId: string; destinationWarehouseId: string; notes?: string | undefined; lines: TransferLineInput[] },
  staffAccountId: string,
) {
  if (input.sourceWarehouseId === input.destinationWarehouseId) {
    throw new AppError("Source and destination warehouses must be different", 400);
  }
  if (!input.lines.length) throw new AppError("A transfer requires at least one line", 400);
  return prisma.$transaction(async (tx) => {
    await assertWarehouseStaffAccess(tx, input.sourceWarehouseId, staffAccountId);
    await assertWarehouseStaffAccess(tx, input.destinationWarehouseId, staffAccountId);
    const [source, destination] = await Promise.all([
      tx.warehouse.findUnique({ where: { id: input.sourceWarehouseId } }),
      tx.warehouse.findUnique({ where: { id: input.destinationWarehouseId } }),
    ]);
    if (!source?.isActive || !destination?.isActive) {
      throw new AppError("Both transfer warehouses must be active", 409);
    }
    const lineKeys = new Set<string>();
    for (const line of input.lines) {
      if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
        throw new AppError("Transfer quantities must be positive whole numbers", 400);
      }
      const key = [line.productVariantId,line.sourceLocationId,line.destinationLocationId].join(":");
      if (lineKeys.has(key)) throw new AppError("Duplicate transfer line", 400);
      lineKeys.add(key);
      const [from,to] = await Promise.all([
        tx.warehouseLocation.findUnique({ where: { id: line.sourceLocationId } }),
        tx.warehouseLocation.findUnique({ where: { id: line.destinationLocationId } }),
      ]);
      if (!from?.isActive || from.type !== "STORAGE" || from.warehouseId !== source.id) {
        throw new AppError("Every source must be an active STORAGE location in the source warehouse", 400);
      }
      if (!to?.isActive || to.type !== "STORAGE" || to.warehouseId !== destination.id) {
        throw new AppError("Every destination must be an active STORAGE location in the destination warehouse", 400);
      }
      const balance = await tx.inventoryLocationBalance.findUnique({
        where: { locationId_productVariantId: { locationId: from.id, productVariantId: line.productVariantId } },
      });
      const reserved = await tx.inventoryReservationAllocation.aggregate({
        where: { locationId: from.id, reservation: { status: { in: ["PENDING", "CONFIRMED"] } } },
        _sum: { quantity: true, pickedQuantity: true },
      });
      if (!balance || balance.quantity - ((reserved._sum.quantity ?? 0) - (reserved._sum.pickedQuantity ?? 0)) < line.quantity) {
        throw new AppError("Transfer quantity exceeds unreserved source location stock", 409);
      }
    }
    return tx.inventoryTransfer.create({
      data: {
        reference: `TRF-${randomUUID()}`,
        sourceWarehouseId: source.id,
        destinationWarehouseId: destination.id,
        createdByStaffAccountId: staffAccountId,
        ...(input.notes ? { notes: input.notes } : {}),
        lines: { create: input.lines },
      },
      include: { lines: true, sourceWarehouse: true, destinationWarehouse: true },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
}

export async function listInventoryTransfers(staffAccountId: string) {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
  if (!warehouseIds.length) return [];
  return prisma.inventoryTransfer.findMany({
    where: { OR: [{ sourceWarehouseId: { in: warehouseIds } }, { destinationWarehouseId: { in: warehouseIds } }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    include: {
      sourceWarehouse: { select: { id: true, code: true, name: true } },
      destinationWarehouse: { select: { id: true, code: true, name: true } },
      lines: {
        include: {
          productVariant: { select: { id: true, sku: true, name: true, product: { select: { name: true } } } },
          sourceLocation: { select: { id: true, code: true, name: true } },
          destinationLocation: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
}

export async function dispatchInventoryTransfer(transferId: string, staffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{id:string}>>`
      SELECT id FROM inventory_transfers WHERE id=${transferId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new AppError("Inventory transfer not found",404);
    const transfer = await tx.inventoryTransfer.findUnique({ where:{id:transferId}, include:{lines:true} });
    if (!transfer) throw new AppError("Inventory transfer not found",404);
    if (transfer.status !== "DRAFT") throw new AppError("Only draft transfers can be dispatched",409);
    await assertWarehouseStaffAccess(tx,transfer.sourceWarehouseId,staffAccountId);
    for (const line of transfer.lines) {
      await tx.$queryRaw`
        SELECT id FROM inventory_location_balances
        WHERE "locationId"=${line.sourceLocationId}::uuid
          AND "productVariantId"=${line.productVariantId}::uuid
        FOR UPDATE
      `;
      const reserved = await tx.inventoryReservationAllocation.aggregate({
        where:{locationId:line.sourceLocationId,reservation:{status:{in:["PENDING","CONFIRMED"]},inventory:{productVariantId:line.productVariantId}}},
        _sum:{quantity:true,pickedQuantity:true},
      });
      const changed = await tx.inventoryLocationBalance.updateMany({
        where:{locationId:line.sourceLocationId,productVariantId:line.productVariantId,quantity:{gte:line.quantity+(reserved._sum.quantity??0)-(reserved._sum.pickedQuantity??0)}},
        data:{quantity:{decrement:line.quantity}},
      });
      if(changed.count!==1) throw new AppError("Source stock changed or is reserved; transfer cannot be dispatched",409);
      const trackingPolicy = await tx.productVariant.findUnique({
        where: { id: line.productVariantId },
        select: { product: { select: { category: { select: { requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
      });
      const expiryTracked = trackingPolicy?.product.category.requiresExpiryTracking ?? false;
      const serialCountAtSource = await tx.inventorySerialUnit.count({ where: { productVariantId: line.productVariantId, locationId: line.sourceLocationId, status: { in: ["AVAILABLE", "RESERVED"] } } });
      const serialTracked = (trackingPolicy?.product.category.requiresSerialTracking ?? false) || serialCountAtSource > 0;
      const reservedSerialByBatch = serialTracked ? await tx.inventorySerialUnit.groupBy({
        by: ["batchId"],
        where: { productVariantId: line.productVariantId, locationId: line.sourceLocationId, status: "RESERVED" },
        _count: { id: true },
      }) : [];
      const reservedSerialCountByBatch = new Map(reservedSerialByBatch.map(item => [item.batchId, item._count.id]));
      const fifo = await tx.inventoryBatchLocationBalance.findMany({
        where: {
          locationId: line.sourceLocationId,
          quantity: { gt: 0 },
          batch: {
            productVariantId: line.productVariantId,
            ...(expiryTracked ? { expiryDate: { gt: new Date() } } : {}),
          },
        },
        include: { batch: { select: { id: true } } },
        orderBy: expiryTracked
          ? [{ batch: { expiryDate: "asc" } }, { batch: { receivedAt: "asc" } }, { batchId: "asc" }]
          : [{ batch: { receivedAt: "asc" } }, { batchId: "asc" }],
      });
      let batchRemaining=line.quantity;
      for(const layer of fifo){
        if(batchRemaining===0)break;
        const batchAvailable = Math.max(0, layer.quantity - (reservedSerialCountByBatch.get(layer.batch.id) ?? 0));
        if (batchAvailable === 0) continue;
        const take=Math.min(batchAvailable,batchRemaining);
        const claimed=await tx.inventoryBatchLocationBalance.updateMany({where:{id:layer.id,quantity:{gte:take}},data:{quantity:{decrement:take}}});
        if(claimed.count!==1)throw new AppError("FIFO batch changed while dispatching transfer",409);
        await tx.inventoryTransferLineBatch.create({data:{transferLineId:line.id,batchId:layer.batch.id,quantity:take}});
        const serialUnits = await tx.inventorySerialUnit.findMany({
          where: { productVariantId: line.productVariantId, locationId: line.sourceLocationId, status: "AVAILABLE", batchId: layer.batch.id },
          orderBy: { serialNumber: "asc" },
          take,
          select: { id: true },
        });
        if (serialTracked && serialUnits.length !== take) {
          throw new AppError("Serial-tracked transfer batch is missing unit identities at the source location",409);
        }
        if (serialUnits.length) {
          await tx.inventorySerialUnit.updateMany({
            where: { id: { in: serialUnits.map(unit => unit.id) } },
            data: { locationId: null, status: "IN_TRANSIT", transferLineId: line.id },
          });
        }
        batchRemaining-=take;
      }
      if(batchRemaining>0)throw new AppError("FIFO batch layers do not cover source location stock; reconcile batches before transfer",409);
      await tx.inventoryLocationMovement.create({data:{
        productVariantId:line.productVariantId,sourceLocationId:line.sourceLocationId,
        quantity:line.quantity,movementType:"TRANSFER_DISPATCHED",referenceType:"INVENTORY_TRANSFER",
        referenceId:transfer.id,actorStaffAccountId:staffAccountId,reason:"Stock dispatched and placed in transit",
      }});
    }
    const updated=await tx.inventoryTransfer.update({where:{id:transferId},data:{status:"IN_TRANSIT",dispatchedAt:new Date()}});
    await createAuditLog(tx,{staffAccountId,action:"INVENTORY_TRANSFER_DISPATCHED",entity:"InventoryTransfer",entityId:transferId,newValues:{reference:transfer.reference,lineCount:transfer.lines.length}});
    return updated;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30_000});
}

export async function receiveInventoryTransfer(
  transferId:string,
  input:{lines:Array<{lineId:string;receivedQuantity:number}>},
  staffAccountId:string,
) {
  return prisma.$transaction(async(tx)=>{
    const locked=await tx.$queryRaw<Array<{id:string}>>`
      SELECT id FROM inventory_transfers WHERE id=${transferId}::uuid FOR UPDATE
    `;
    if(!locked.length) throw new AppError("Inventory transfer not found",404);
    const transfer=await tx.inventoryTransfer.findUnique({where:{id:transferId},include:{lines:{include:{batchAllocations:true}}}});
    if(!transfer) throw new AppError("Inventory transfer not found",404);
    if(transfer.status!=="IN_TRANSIT") throw new AppError("Only in-transit transfers can be received",409);
    await assertWarehouseStaffAccess(tx,transfer.destinationWarehouseId,staffAccountId);
    const seen=new Set<string>();
    for(const received of input.lines){
      if(seen.has(received.lineId)) throw new AppError("Duplicate transfer receipt line",400);
      seen.add(received.lineId);
      if(!Number.isSafeInteger(received.receivedQuantity)||received.receivedQuantity<=0) throw new AppError("Received quantities must be positive whole numbers",400);
      const line=transfer.lines.find(item=>item.id===received.lineId);
      if(!line) throw new AppError("Transfer line does not belong to this transfer",400);
      const remaining=line.quantity-line.receivedQuantity;
      if(received.receivedQuantity>remaining) throw new AppError("Received quantity exceeds the remaining in-transit quantity",409);
      await tx.inventoryLocationBalance.upsert({
        where:{locationId_productVariantId:{locationId:line.destinationLocationId,productVariantId:line.productVariantId}},
        create:{locationId:line.destinationLocationId,productVariantId:line.productVariantId,quantity:received.receivedQuantity},
        update:{quantity:{increment:received.receivedQuantity}},
      });
      const trackingPolicy = await tx.productVariant.findUnique({
        where: { id: line.productVariantId },
        select: { product: { select: { category: { select: { requiresSerialTracking: true } } } } },
      });
      const inTransitSerialCount = await tx.inventorySerialUnit.count({ where: { transferLineId: line.id, status: "IN_TRANSIT" } });
      let batchReceiptRemaining=received.receivedQuantity;
      for(const allocation of line.batchAllocations){
        if(batchReceiptRemaining===0)break;
        const available=allocation.quantity-allocation.receivedQuantity;
        if(available<=0)continue;
        const receivedFromBatch=Math.min(available,batchReceiptRemaining);
        await tx.inventoryBatchLocationBalance.upsert({
          where:{batchId_locationId:{batchId:allocation.batchId,locationId:line.destinationLocationId}},
          create:{batchId:allocation.batchId,locationId:line.destinationLocationId,quantity:receivedFromBatch},
          update:{quantity:{increment:receivedFromBatch}},
        });
        await tx.inventoryTransferLineBatch.update({where:{id:allocation.id},data:{receivedQuantity:{increment:receivedFromBatch}}});
        const serialUnits = await tx.inventorySerialUnit.findMany({
          where: { transferLineId: line.id, batchId: allocation.batchId, status: "IN_TRANSIT" },
          orderBy: { serialNumber: "asc" },
          take: receivedFromBatch,
          select: { id: true },
        });
        if ((trackingPolicy?.product.category.requiresSerialTracking || inTransitSerialCount > 0) && serialUnits.length !== receivedFromBatch) {
          throw new AppError("Transfer is missing serial identities for the batch quantity being received",409);
        }
        if (serialUnits.length) {
          await tx.inventorySerialUnit.updateMany({
            where: { id: { in: serialUnits.map(unit => unit.id) } },
            data: { locationId: line.destinationLocationId, status: "AVAILABLE", transferLineId: null },
          });
        }
        batchReceiptRemaining-=receivedFromBatch;
      }
      if(batchReceiptRemaining>0)throw new AppError("Transfer receipt exceeds its dispatched FIFO batch allocations",409);
      await tx.inventoryTransferLine.update({where:{id:line.id},data:{receivedQuantity:{increment:received.receivedQuantity}}});
      await tx.inventoryLocationMovement.create({data:{
        productVariantId:line.productVariantId,destinationLocationId:line.destinationLocationId,
        quantity:received.receivedQuantity,movementType:"TRANSFER_RECEIVED",referenceType:"INVENTORY_TRANSFER",
        referenceId:transfer.id,actorStaffAccountId:staffAccountId,reason:"In-transit stock received into destination storage",
      }});
    }
    const refreshed=await tx.inventoryTransferLine.findMany({where:{transferId}});
    const complete=refreshed.every(line=>line.receivedQuantity===line.quantity);
    const updated=await tx.inventoryTransfer.update({
      where:{id:transferId},
      data:{status:complete?"RECEIVED":"IN_TRANSIT",...(complete?{receivedAt:new Date(),receivedByStaffAccountId:staffAccountId}:{})},
      include:{lines:true},
    });
    if(complete) await createAuditLog(tx,{staffAccountId,action:"INVENTORY_TRANSFER_RECEIVED",entity:"InventoryTransfer",entityId:transferId,newValues:{reference:transfer.reference}});
    return updated;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30_000});
}
