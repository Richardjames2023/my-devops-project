import { processClosedChatRetentionBatch } from "../../modules/chat/chat-retention.service";
import { startPeriodicJob } from "./periodic-job";

export function startChatRetentionJob() {
  // Check once per minute so the cleanup runs at 18:00 WAT and catches up
  // after a restart or a temporary database outage.
  return startPeriodicJob("chat-retention", 60_000, async () => {
    await processClosedChatRetentionBatch();
  }, { runImmediately: false });
}
