# Courier provider integration

## Current foundation

ClickClickBuy accepts courier webhook events through a provider-neutral contract. No real courier API is enabled by this foundation. A real provider must have its own adapter registered before production use; the generic adapter is intended for controlled sandbox and automated tests.

Webhook endpoint:

`POST /api/v1/deliveries/webhooks/:providerCode`

The route accepts a raw JSON request body (maximum 100 KB) and requires:

- An active `CourierProvider` record with `supportsWebhooks = true`.
- A provider-specific secret configured in `COURIER_WEBHOOK_SECRETS`.
- An `x-courier-signature` header containing `sha256=<hex HMAC-SHA256>` over the exact raw request bytes.

Example development configuration (use a unique random secret of at least 32 characters):

```dotenv
COURIER_WEBHOOK_SECRETS={"generic":"replace-with-a-random-secret-of-at-least-32-characters"}
```

Do not commit real secrets. Configure production secrets through the deployment secret manager. Each provider code must have its own secret entry.

## Generic webhook envelope

The generic adapter accepts this JSON shape:

```json
{
  "eventId": "provider-event-123",
  "trackingNumber": "TRACK-123",
  "status": "out for delivery",
  "occurredAt": "2026-12-08T10:00:00.000Z",
  "location": {
    "latitude": 6.5244,
    "longitude": 3.3792,
    "accuracyMeters": 30
  },
  "metadata": {
    "optional": "provider-specific non-secret event data"
  }
}
```

The delivery must already be assigned to the same provider and be marked `EXTERNAL`. The tracking number is matched against the package tracking number or delivery external reference.

Recognized status aliases normalize to the internal delivery lifecycle: `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, `CANCELLED`, and `RETURNED`. Unknown statuses are retained as tracking events but do not change operational status. Invalid lifecycle transitions are also retained for audit but do not regress or overwrite the delivery state.

Webhook event IDs are idempotent per delivery. A duplicate returns success without creating another tracking event.

## Provider-specific adapters

Implement a provider-specific `CourierAdapter` for each selected courier. Its responsibilities are:

1. Verify the provider's actual signature scheme and timestamp/replay requirements.
2. Parse the provider's real payload into the canonical event envelope.
3. Normalize the provider's documented statuses.
4. Add API methods for shipment creation, tracking queries and cancellation only when the provider supports them.

Register the adapter during application startup. Do not route a real courier to the generic adapter in production without confirming that its signature and payload contract exactly match this generic contract.

## Operational limitations

The current implementation processes authenticated webhooks synchronously. It does not yet create courier shipments, poll courier APIs, retry transient provider API calls, store encrypted API credentials, or provide provider-specific onboarding. Those capabilities should be implemented against the selected courier's official API documentation and sandbox.
