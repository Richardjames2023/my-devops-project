import { createHash } from "node:crypto";
import {
  GenericHmacCourierAdapter,
  registerCourierAdapter,
  type CancelCourierShipmentInput,
  type CancelCourierShipmentResult,
  type CourierAdapterContext,
  type CreateCourierShipmentInput,
  type CreateCourierShipmentResult,
  type GetCourierTrackingInput,
  type GetCourierTrackingResult,
  type ReconcileCourierShipmentInput,
} from "./courier-adapter";

/**
 * Deterministic local adapter for development and automated tests only.
 * It never makes network requests and must not be configured as a production courier.
 */
export class SandboxCourierAdapter extends GenericHmacCourierAdapter {
  private readonly createdShipments = new Map<string, CreateCourierShipmentResult>();

  constructor() {
    super("sandbox");
  }

  async createShipment(
    input: CreateCourierShipmentInput,
    context: CourierAdapterContext,
  ): Promise<CreateCourierShipmentResult> {
    void context;
    const digest = createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 20);
    const result = {
      shipmentReference: "SBX-SHIP-" + digest,
      trackingNumber: "SBX-TRACK-" + digest,
      trackingUrl: "https://sandbox.invalid/track/" + digest,
      rawStatus: "shipment_created",
    };
    this.createdShipments.set(input.idempotencyKey, result);
    return result;
  }

  async reconcileShipment(
    input: ReconcileCourierShipmentInput,
    context: CourierAdapterContext,
  ): Promise<CreateCourierShipmentResult | null> {
    void context;
    return this.createdShipments.get(input.idempotencyKey) ?? null;
  }

  async getTracking(
    input: GetCourierTrackingInput,
    context: CourierAdapterContext,
  ): Promise<GetCourierTrackingResult> {
    void context;
    const reference = input.trackingNumber ?? input.shipmentReference ?? "unknown";
    const digest = createHash("sha256").update(reference).digest("hex").slice(0, 20);
    return {
      events: [{
        eventId: "sandbox-event-" + digest,
        status: "in_transit",
        occurredAt: new Date().toISOString(),
        metadata: { environment: "sandbox" },
      }],
    };
  }

  async cancelShipment(
    input: CancelCourierShipmentInput,
    context: CourierAdapterContext,
  ): Promise<CancelCourierShipmentResult> {
    void input;
    void context;
    return { cancelled: true, rawStatus: "cancelled" };
  }
}

if (process.env.NODE_ENV !== "production") {
  // Keep the deterministic test adapter out of production processes.
if (process.env.NODE_ENV !== "production") {
  registerCourierAdapter(new SandboxCourierAdapter());
}
}
