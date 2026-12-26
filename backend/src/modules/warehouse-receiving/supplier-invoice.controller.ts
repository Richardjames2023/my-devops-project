import {z} from "zod";
import type {Response} from "express";
import type {AuthenticatedRequest} from "../../common/middleware/authenticate";
import {supplierInvoiceSchema,supplierInvoiceReviewSchema} from "./receiving.validation";
import {createSupplierInvoice,listInvoiceEligiblePurchaseOrders,listSupplierInvoices,reviewSupplierInvoice} from "./supplier-invoice.service";
export async function eligiblePurchaseOrders(_req:AuthenticatedRequest,res:Response){res.status(200).json({purchaseOrders:await listInvoiceEligiblePurchaseOrders()});}
export async function list(req:AuthenticatedRequest,res:Response){res.status(200).json({invoices:await listSupplierInvoices()});}
export async function create(req:AuthenticatedRequest,res:Response){
 const body=supplierInvoiceSchema.safeParse(req.body);
 if(!body.success){res.status(400).json({message:"Validation failed",errors:z.flattenError(body.error).fieldErrors});return;}
 const invoice=await createSupplierInvoice(body.data,req.user!.id);res.status(201).json({invoice});
}
export async function review(req:AuthenticatedRequest,res:Response){
 const id=z.uuid().safeParse(req.params.invoiceId),body=supplierInvoiceReviewSchema.safeParse(req.body);
 if(!id.success||!body.success){res.status(400).json({message:"Validation failed",errors:body.success?{}:z.flattenError(body.error).fieldErrors});return;}
 const invoice=await reviewSupplierInvoice(id.data,body.data.decision,body.data.reason,req.user!.id);res.status(200).json({invoice});
}
