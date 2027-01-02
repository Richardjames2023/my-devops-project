import { Router } from "express";
import { receiveCourierWebhook } from "./courier-webhook.controller";

const router = Router();

router.post("/:providerCode", receiveCourierWebhook);

export default router;
