import { logger } from "../../config/logger";
import { startPeriodicJob } from "./periodic-job";
import { processChatAutoAssignmentBatch } from "../../modules/chat/chat-auto-assignment.service";

export function startChatAutoAssignmentJob() {
  return startPeriodicJob("chat-auto-assignment", 3_000, async () => {
    const result = await processChatAutoAssignmentBatch();
    if (result.assigned > 0) {
      logger.info("Chat conversations assigned automatically", result);
    }
  }, { runImmediately: false });
}
