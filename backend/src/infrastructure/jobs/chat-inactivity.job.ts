import { logger } from "../../config/logger";
import { processInactiveCustomerChatBatch } from "../../modules/chat/chat-inactivity.service";
import { startPeriodicJob } from "./periodic-job";

export function startChatInactivityJob() {
  return startPeriodicJob("chat-inactivity", 60_000, async () => {
    await processInactiveCustomerChatBatch();
  }, { runImmediately: false });
}
