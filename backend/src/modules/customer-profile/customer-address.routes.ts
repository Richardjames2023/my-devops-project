import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { requireCustomer } from "../../common/middleware/authorize";
import { createAddress, listAddresses, removeAddress, updateAddress } from "./customer-address.controller";

const router = Router();
router.use(authenticate, requireCustomer);
router.get("/addresses", listAddresses);
router.post("/addresses", createAddress);
router.patch("/addresses/:addressId", updateAddress);
router.delete("/addresses/:addressId", removeAddress);
export default router;
