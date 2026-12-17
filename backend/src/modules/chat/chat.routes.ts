import { Router } from "express";
import multer from "multer";
import {
  chatConversationLimiter,
  chatHandoffLimiter,
  chatMessageLimiter,
  chatReadLimiter,
} from "../../common/middleware/rate-limit.middleware";
import { resolveChatOwner } from "./chat.middleware";
import {
  createConversationController,
  getConversationController,
  listConversationMessagesController,
  listConversationRealtimeEventsController,
  listConversationsController,
  requestHumanHandoffController,
  sendCustomerMessageController,
  confirmCustomerChatResolutionController,
  dismissCustomerChatFollowUpController,
  uploadCustomerChatAttachmentsController,
  downloadCustomerChatAttachmentController,
} from "./chat.controller";

const router = Router();
const chatUpload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 10 * 1024 * 1024 - 1, fields: 2, fieldSize: 8_000 } });

router.use(resolveChatOwner);

router.post("/conversations", chatConversationLimiter, createConversationController);
router.get("/conversations", chatReadLimiter, listConversationsController);
router.get("/conversations/:conversationId", chatReadLimiter, getConversationController);
router.get(
  "/conversations/:conversationId/events",
  chatReadLimiter,
  listConversationRealtimeEventsController,
);
router.get(
  "/conversations/:conversationId/messages",
  chatReadLimiter,
  listConversationMessagesController,
);
router.post(
  "/conversations/:conversationId/attachments",
  chatMessageLimiter,
  chatUpload.array("files", 5),
  uploadCustomerChatAttachmentsController,
);
router.get(
  "/conversations/:conversationId/attachments/:attachmentId",
  chatReadLimiter,
  downloadCustomerChatAttachmentController,
);
router.post(
  "/conversations/:conversationId/messages",
  chatMessageLimiter,
  sendCustomerMessageController,
);
router.post(
  "/conversations/:conversationId/dismiss-follow-up",
  chatMessageLimiter,
  dismissCustomerChatFollowUpController,
);
router.post(
  "/conversations/:conversationId/confirm-resolution",
  chatMessageLimiter,
  confirmCustomerChatResolutionController,
);
router.post(
  "/conversations/:conversationId/handoff",
  chatHandoffLimiter,
  requestHumanHandoffController,
);

export default router;
