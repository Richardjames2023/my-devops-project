import { Router } from "express";
import multer from "multer";
import { authenticate } from "../../common/middleware/authenticate";
import { authorize } from "../../common/middleware/authorize";
import {
  claimStaffChatConversationController,
  reassignStaffChatConversationController,
  heartbeatChatAgentPresenceController,
  listChatAgentPresenceController,
  closeStaffChatConversationController,
  getStaffChatAiUsageController,
  getStaffChatConversationController,
  listStaffChatConversationsController,
  listStaffChatRealtimeEventsController,
  markStaffChatConversationReadController,
  sendStaffChatMessageController,
  updateChatAgentPresenceController,
  uploadStaffChatAttachmentsController,
  downloadStaffChatAttachmentController,
} from "./staff-chat.controller";

const router = Router();
const chatUpload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 10 * 1024 * 1024 - 1, fields: 2, fieldSize: 8_000 } });

router.use(authenticate);

router.get(
  "/agents",
  authorize("chat.read"),
  listChatAgentPresenceController,
);
router.put(
  "/presence",
  authorize("chat.read"),
  updateChatAgentPresenceController,
);
router.post(
  "/presence/heartbeat",
  authorize("chat.read"),
  heartbeatChatAgentPresenceController,
);
router.get(
  "/usage",
  authorize("chat.read"),
  getStaffChatAiUsageController,
);
router.get(
  "/conversations",
  authorize("chat.read"),
  listStaffChatConversationsController,
);
router.get(
  "/conversations/:conversationId",
  authorize("chat.read"),
  getStaffChatConversationController,
);
router.post(
  "/conversations/:conversationId/read",
  authorize("chat.read"),
  markStaffChatConversationReadController,
);
router.get(
  "/conversations/:conversationId/events",
  authorize("chat.read"),
  listStaffChatRealtimeEventsController,
);
router.post(
  "/conversations/:conversationId/assign",
  authorize("chat.assign"),
  claimStaffChatConversationController,
);
router.post(
  "/conversations/:conversationId/reassign",
  authorize("chat.assign"),
  reassignStaffChatConversationController,
);
router.post(
  "/conversations/:conversationId/attachments",
  authorize("chat.reply"),
  chatUpload.array("files", 5),
  uploadStaffChatAttachmentsController,
);
router.get(
  "/conversations/:conversationId/attachments/:attachmentId",
  authorize("chat.read"),
  downloadStaffChatAttachmentController,
);
router.post(
  "/conversations/:conversationId/messages",
  authorize("chat.reply"),
  sendStaffChatMessageController,
);
router.post(
  "/conversations/:conversationId/close",
  authorize("chat.close"),
  closeStaffChatConversationController,
);

export default router;
