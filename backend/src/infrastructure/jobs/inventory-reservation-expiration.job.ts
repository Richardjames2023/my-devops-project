import { expireStaleInventoryReservations } from "../../modules/inventory/inventory.service";
import { logger } from "../../config/logger";
import { startPeriodicJob } from "./periodic-job";

export function startInventoryReservationExpirationJob() {
  return startPeriodicJob("inventory-reservation-expiration", 60_000, async () => {
    const result = await expireStaleInventoryReservations({ limit: 100 });
    if (result.expired > 0) {
      logger.info("Inventory reservations expired", {
        expiredCount: result.expired,
        scanned: result.scanned,
        skipped: result.skipped,
        hasMore: result.hasMore,
      });
    }
  });
}
