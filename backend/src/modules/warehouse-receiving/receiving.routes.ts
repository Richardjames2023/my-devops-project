import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import { amendOrderTolerance, createOrder, getPutawayTasks, issueOrder, listOrders, postInspection, postPutaway, postReceipt, scanBarcode, registerBarcode } from "./receiving.controller";

const router = Router();
router.use(authenticate);
router.post("/product-variants/:variantId/barcodes", authorize("products.manage"), registerBarcode);
router.get("/purchase-orders", authorize("inventory.receive"), listOrders);
router.post("/purchase-orders", authorize("purchasing.manage"), createOrder);
router.post("/purchase-orders/:purchaseOrderId/issue", authorize("purchasing.manage"), issueOrder);
router.patch("/purchase-orders/:purchaseOrderId/receipt-tolerance", authorize("purchasing.manage"), amendOrderTolerance);
router.get("/purchase-orders/:purchaseOrderId/scan", authorize("inventory.receive"), scanBarcode);
router.post("/purchase-orders/:purchaseOrderId/receipts", authorize("inventory.receive"), postReceipt);
router.post("/goods-receipts/:goodsReceiptId/inspections", authorize("inventory.inspect"), postInspection);
router.get("/putaway-tasks", authorize("inventory.putaway"), getPutawayTasks);
router.post("/putaway-tasks/:taskId/movements", authorize("inventory.putaway"), postPutaway);
export default router;
