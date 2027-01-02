import { Router } from "express";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import { create, getById, list, preview, retire, storefront, update } from "./promotion.controller";

const router = Router();

// Public storefront feed must be registered before staff authentication.
router.get("/storefront", storefront);

router.use(authenticate, authorize("promotions.manage"));
router.get("/", list);
router.post("/preview", preview);
router.post("/", create);
router.get("/:promotionId", getById);
router.patch("/:promotionId", update);
router.post("/:promotionId/retire", retire);

export default router;
