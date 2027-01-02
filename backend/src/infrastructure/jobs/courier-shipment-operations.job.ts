import { processCourierShipmentOperationsBatch } from "../../modules/delivery/courier-shipment.service";
import { logger } from "../../config/logger";
import { startPeriodicJob } from "./periodic-job";

export function startCourierShipmentOperationsJob() {
  return startPeriodicJob("courier-shipment-operations", 5_000, async () => {
    const result = await processCourierShipmentOperationsBatch();
    if (result.claimed) logger.info("Courier shipment operation batch completed", result);
  });
}
