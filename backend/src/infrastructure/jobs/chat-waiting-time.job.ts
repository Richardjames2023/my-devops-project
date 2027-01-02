import { logger } from "../../config/logger";
import { startPeriodicJob } from "./periodic-job";
import { processChatWaitingTimeBatch } from "../../modules/chat/chat-waiting-time.service";

export function startChatWaitingTimeJob() {
  return startPeriodicJob("chat-waiting-time", 15_000, async () => {
    const result = await processChatWaitingTimeBatch();
    if (result.customerUpdates > 0 || result.staffEscalations > 0) {
      logger.info("Chat waiting-time actions queued", result);
    }
  }, { runImmediately: false });
}
