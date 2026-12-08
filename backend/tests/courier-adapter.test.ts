import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GenericHmacCourierAdapter, getCourierAdapter } from "../src/modules/delivery/courier-adapter";
import { SandboxCourierAdapter } from "../src/modules/delivery/sandbox-courier-adapter";
import {
  createCourierProviderSchema,
  updateCourierProviderSchema,
} from "../src/modules/delivery/hybrid-delivery.validation";

const adapter = new GenericHmacCourierAdapter("test-courier");
const secret = "test-webhook-secret-that-is-at-least-32-characters";
const body = Buffer.from(JSON.stringify({
  eventId: "evt_123",
  trackingNumber: "TRACK-123",
  status: "out for delivery",
  occurredAt: "2026-12-08T10:00:00.000Z",
}));

function signatureFor(payload: Buffer): string {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

describe("generic courier webhook adapter", () => {
  it("verifies HMAC signatures against the exact raw request body", () => {
    expect(adapter.verifyWebhook(body, signatureFor(body), secret)).toBe(true);
    expect(adapter.verifyWebhook(body, signatureFor(Buffer.from("different body")), secret)).toBe(false);
    expect(adapter.verifyWebhook(body, undefined, secret)).toBe(false);
    expect(adapter.verifyWebhook(body, "sha256=invalid", secret)).toBe(false);
  });

  it("parses the provider-neutral courier event envelope", () => {
    expect(adapter.parseWebhook(body)).toMatchObject({
      eventId: "evt_123",
      trackingNumber: "TRACK-123",
      status: "out for delivery",
    });
  });

  it("accepts a courier shipment reference when a tracking number is not yet assigned", () => {
    expect(adapter.parseWebhook(Buffer.from(JSON.stringify({
      eventId: "evt_shipment_ref",
      shipmentReference: "SHIP-123",
      status: "picked_up",
    })))).toMatchObject({
      eventId: "evt_shipment_ref",
      shipmentReference: "SHIP-123",
    });
  });

  it("rejects malformed webhook payloads", () => {
    expect(() => adapter.parseWebhook(Buffer.from("{not-json"))).toThrow();
    expect(() => adapter.parseWebhook(Buffer.from(JSON.stringify({ eventId: "missing-fields" })))).toThrow();
    expect(() => adapter.parseWebhook(Buffer.from(JSON.stringify({
      eventId: "missing-reference",
      status: "picked_up",
    })))).toThrow();
  });

  it("normalizes common courier status aliases without guessing unknown statuses", () => {
    expect(adapter.normalizeStatus("out for delivery")).toBe("OUT_FOR_DELIVERY");
    expect(adapter.normalizeStatus("collected")).toBe("PICKED_UP");
    expect(adapter.normalizeStatus("success")).toBeUndefined();
    expect(adapter.normalizeStatus("provider-specific-state")).toBeUndefined();
  });

  it("does not resolve an unregistered provider to the generic adapter", () => {
    expect(getCourierAdapter("provider-without-an-adapter")).toBeUndefined();
    expect(getCourierAdapter("generic")).toBeDefined();
  });

  it("exposes optional outbound capabilities without pretending the generic adapter supports them", () => {
    expect(adapter.createShipment).toBeUndefined();
    expect(adapter.getTracking).toBeUndefined();
    expect(adapter.cancelShipment).toBeUndefined();
  });
});


describe("sandbox courier adapter", () => {
  const sandbox = new SandboxCourierAdapter();

  it("creates a deterministic shipment reference for the same idempotency key", async () => {
    const input = {
      idempotencyKey: "sandbox-idempotency-key-0001",
      deliveryId: "delivery-1",
      packageId: "package-1",
      orderReference: "ORDER-1",
      recipient: {
        fullName: "Test Customer",
        phone: "+2348000000000",
        address: "1 Test Street",
        city: "Abuja",
        state: "FCT",
      },
      parcel: { weight: 1.25 },
    };
    await expect(sandbox.reconcileShipment({
      idempotencyKey: input.idempotencyKey,
      deliveryId: input.deliveryId,
      packageId: input.packageId,
      orderReference: input.orderReference,
    }, { credentials: {}, configuration: {} })).resolves.toBeNull();
    const first = await sandbox.createShipment(input, { credentials: {}, configuration: {} });
    const second = await sandbox.createShipment(input, { credentials: {}, configuration: {} });
    expect(first).toEqual(second);
    expect(first.shipmentReference).toMatch(/^SBX-SHIP-/);
    expect(first.trackingNumber).toMatch(/^SBX-TRACK-/);
    await expect(sandbox.reconcileShipment({
      idempotencyKey: input.idempotencyKey,
      deliveryId: input.deliveryId,
      packageId: input.packageId,
      orderReference: input.orderReference,
    }, { credentials: {}, configuration: {} })).resolves.toEqual(first);
  });

  it("returns a sandbox tracking event and accepts cancellation", async () => {
    const tracking = await sandbox.getTracking({ trackingNumber: "SBX-TRACK-123" }, { credentials: {}, configuration: {} });
    expect(tracking.events).toHaveLength(1);
    expect(tracking.events[0]).toMatchObject({
      status: "in_transit",
      metadata: { environment: "sandbox" },
    });
    await expect(sandbox.cancelShipment({ shipmentReference: "SBX-SHIP-123" }, { credentials: {}, configuration: {} }))
      .resolves.toMatchObject({ cancelled: true, rawStatus: "cancelled" });
  });

  it("registers only the explicit sandbox provider code", () => {
    expect(getCourierAdapter("sandbox")).toBeDefined();
    expect(getCourierAdapter("unselected-real-provider")).toBeUndefined();
  });
});


describe("courier provider configuration validation", () => {
  it("normalizes provider codes to lowercase", () => {
    expect(createCourierProviderSchema.parse({
      code: "Provider-One",
      displayName: "Provider One",
    }).code).toBe("provider-one");
  });

  it("accepts non-secret provider settings", () => {
    expect(createCourierProviderSchema.safeParse({
      code: "provider-one",
      displayName: "Provider One",
      configuration: {
        pickupLocationId: "pickup-001",
        serviceLevel: "standard",
        options: { fragileHandling: true },
      },
    }).success).toBe(true);
  });

  it("rejects secret-like keys at every nesting level", () => {
    for (const configuration of [
      { apiKey: "secret" },
      { authentication: { password: "secret" } },
      { options: [{ accessToken: "secret" }] },
      { headers: { Authorization: "Bearer secret" } },
    ]) {
      expect(createCourierProviderSchema.safeParse({
        code: "provider-one",
        displayName: "Provider One",
        configuration,
      }).success).toBe(false);
      expect(updateCourierProviderSchema.safeParse({ configuration }).success).toBe(false);
    }
  });
});
