export async function listInvoiceEligiblePurchaseOrders(){
 return prisma.purchaseOrder.findMany({where:{status:{in:["OPEN","PARTIALLY_RECEIVED","RECEIVED"]},supplierId:{not:null},receipts:{some:{}}},orderBy:{createdAt:"desc"},take:200,include:{lines:{include:{productVariant:{include:{product:{select:{name:true}}}}}}}});
}
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";

type InvoiceInput={invoiceNumber:string;purchaseOrderId:string;invoiceDate:Date;dueDate?:Date | undefined;lines:Array<{purchaseOrderLineId:string;invoicedQuantity:number;invoicedUnitCost:string}>};
export async function listSupplierInvoices(){
 return prisma.supplierInvoice.findMany({orderBy:{createdAt:"desc"},take:200,include:{supplier:{select:{id:true,name:true,code:true}},purchaseOrder:{select:{id:true,reference:true}},lines:{include:{purchaseOrderLine:{include:{productVariant:{include:{product:{select:{name:true}}}}}}}}}});
}
export async function createSupplierInvoice(input:InvoiceInput,staffAccountId:string){
 return prisma.$transaction(async tx=>{
  // Serialize invoice reconciliation for a purchase order. Without this lock,
  // two concurrent partial invoices could both observe the same unbilled receipt quantity.
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM purchase_orders WHERE id=${input.purchaseOrderId}::uuid FOR UPDATE`;
  if(!locked.length)throw new AppError("Purchase order not found",404);
  const po=await tx.purchaseOrder.findUnique({where:{id:input.purchaseOrderId},include:{lines:true,receipts:{select:{id:true}}}});
  if(!po)throw new AppError("Purchase order not found",404);
  if(!po.supplierId)throw new AppError("Link this purchase order to a supplier before invoicing",409);
  if(!po.receipts.length)throw new AppError("An invoice can only be recorded after goods have been received",409);
  if(!["OPEN","PARTIALLY_RECEIVED","RECEIVED"].includes(po.status))throw new AppError("Purchase order is not eligible for invoice reconciliation",409);
  const ids=input.lines.map(x=>x.purchaseOrderLineId);
  if(new Set(ids).size!==ids.length)throw new AppError("A purchase order line may appear only once per invoice",400);
  const poLines=po.lines.filter(x=>ids.includes(x.id));
  if(poLines.length!==input.lines.length)throw new AppError("Invoice contains a line that does not belong to the purchase order",400);
  const prepared=[];
  let expectedTotal=new Prisma.Decimal(0),invoicedTotal=new Prisma.Decimal(0),varianceTotal=new Prisma.Decimal(0),hasVariance=false;
  for(const line of input.lines){
   const poLine=poLines.find(x=>x.id===line.purchaseOrderLineId)!;
   const received=await tx.goodsReceiptLine.aggregate({where:{purchaseOrderLineId:poLine.id},_sum:{deliveredQuantity:true}});
   const receivedQuantity=received._sum.deliveredQuantity??0;
   const previouslyInvoiced=await tx.supplierInvoiceLine.aggregate({where:{purchaseOrderLineId:poLine.id,supplierInvoice:{status:{not:"REJECTED"}}},_sum:{invoicedQuantity:true}});
   const remainingReceived=Math.max(0,receivedQuantity-(previouslyInvoiced._sum.invoicedQuantity??0));
   const expectedBilledQuantity=Math.min(line.invoicedQuantity,remainingReceived);
   const expectedUnitCost=new Prisma.Decimal(poLine.unitCost);
   const invoicedUnitCost=new Prisma.Decimal(line.invoicedUnitCost);
   const expectedLine=expectedUnitCost.mul(expectedBilledQuantity);
   const invoicedLine=invoicedUnitCost.mul(line.invoicedQuantity);
   const costVariance=invoicedUnitCost.minus(expectedUnitCost);
   const lineVariance=invoicedLine.minus(expectedLine);
   const quantityVariance=Math.max(0,line.invoicedQuantity-remainingReceived);
   if(quantityVariance>0||!costVariance.isZero())hasVariance=true;
   expectedTotal=expectedTotal.plus(expectedLine);invoicedTotal=invoicedTotal.plus(invoicedLine);varianceTotal=varianceTotal.plus(lineVariance);
   prepared.push({purchaseOrderLineId:poLine.id,receivedQuantity,invoicedQuantity:line.invoicedQuantity,expectedUnitCost,invoicedUnitCost,quantityVariance,unitCostVariance:costVariance,lineVariance});
  }
  const invoice=await tx.supplierInvoice.create({data:{
   invoiceNumber:input.invoiceNumber,purchaseOrderId:po.id,supplierId:po.supplierId,invoiceDate:input.invoiceDate,
   ...(input.dueDate?{dueDate:input.dueDate}:{}),currency:po.currency,expectedTotal,invoicedTotal,varianceTotal,
   status:hasVariance?"VARIANCE":"DRAFT",createdByStaffId:staffAccountId,lines:{create:prepared}
  },include:{lines:true}});
  await createAuditLog(tx,{staffAccountId,action:"SUPPLIER_INVOICE_RECORDED",entity:"SupplierInvoice",entityId:invoice.id,newValues:{invoiceNumber:invoice.invoiceNumber,purchaseOrderId:po.id,status:invoice.status,expectedTotal:expectedTotal.toString(),invoicedTotal:invoicedTotal.toString(),varianceTotal:varianceTotal.toString()}});
  return invoice;
 },{timeout:30000}).catch(error=>{if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002")throw new AppError("An invoice with this number has already been recorded for this supplier",409);throw error;});
}
export async function reviewSupplierInvoice(id:string,decision:"APPROVED"|"REJECTED",reason:string,staffAccountId:string){
 return prisma.$transaction(async tx=>{
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM supplier_invoices WHERE id=${id}::uuid FOR UPDATE`;
  if(!locked.length)throw new AppError("Supplier invoice not found",404);
  const invoice=await tx.supplierInvoice.findUnique({where:{id},include:{lines:true}});
  if(!invoice)throw new AppError("Supplier invoice not found",404);
  if(!["DRAFT","VARIANCE"].includes(invoice.status))throw new AppError("This invoice has already been reviewed",409);
  if(decision==="APPROVED"&&invoice.status==="VARIANCE"&&!reason.trim())throw new AppError("A reason is required to approve a variance",400);
  const updated=await tx.supplierInvoice.update({where:{id},data:{status:decision,reviewReason:reason,reviewedByStaffId:staffAccountId,reviewedAt:new Date()}});
  await createAuditLog(tx,{staffAccountId,action:decision==="APPROVED"?"SUPPLIER_INVOICE_APPROVED":"SUPPLIER_INVOICE_REJECTED",entity:"SupplierInvoice",entityId:id,oldValues:{status:invoice.status},newValues:{status:decision,reason,varianceTotal:invoice.varianceTotal.toString()}});
  return updated;
 },{timeout:30000});
}
