# Courier provider integration

## Existing delivery foundation

The existing fulfillment and delivery modules remain the source of truth for package allocation, split shipments, delivery creation, internal staff assignment, customer tracking, delivery completion, and webhook event history. The shared recipient contract carries the checkout snapshot fields (full name, phone, address, city, state, postal code, apartment/suite, area, nearest landmark, delivery note, and standard/express speed preference) without requiring provider-specific address mapping in the order domain.

Courier operations extend the existing `CourierAdapter` contract. They do not replace package allocation or create a second delivery lifecycle.

## Provider adapter registration

Every provider code must resolve to its own registered adapter. The webhook controller does not fall back to the generic adapter when a provider-specific adapter is missing.

A provider adapter implements the provider's actual:
- Webhook signature verification and payload parsing.
- Status normalization.
- Shipment creation, when supported.
- Tracking queries, when supported.
- Shipment cancellation, when supported.

Outbound methods are optional capabilities. The API rejects an operation with `503` when the selected provider adapter does not implement that capability. It never sends one provider's payload to another provider's adapter.

The generic adapter is a provider-neutral HMAC webhook contract only. It is not a real courier integration.

## Sandbox adapter

The `sandbox` adapter is registered for development and automated testing. It makes no network requests and returns deterministic shipment references from the supplied idempotency key.

Create a `CourierProvider` row with code `sandbox` to exercise the queued create, tracking, and cancellation flow. Do not enable this adapter as a production courier and do not represent its tracking results as real delivery data.

No real courier has been selected or integrated. A provider-specific adapter must be implemented against the selected courier's official API documentation and sandbox before production use.

## Outbound operation API

All routes below are mounted under `/api/v1/deliveries` and require the relevant delivery permissions.

| Operation | Route | Purpose |
| --- | --- | --- |
| Save provider credentials | `PUT /courier-providers/:code/credentials` | Encrypt and persist provider API credentials |
| Credential status | `GET /courier-providers/:code/credentials` | Return configured status only; never returns secret values |
| Create shipment | `POST /:deliveryId/courier-shipments` | Queue shipment creation using a caller-supplied idempotency key |
| Query tracking | `POST /courier-shipments/:shipmentId/tracking-queries` | Queue an active tracking query |
| Cancel shipment | `POST /courier-shipments/:shipmentId/cancellation` | Queue courier cancellation |
| Reconcile unknown creation | `POST /courier-shipments/:shipmentId/reconciliation` | Ask the provider to look up the original idempotency key |
| Shipment and operation history | `GET /courier-shipments/:shipmentId/operations` | Read shipment state and sanitized operation outcomes |

Example shipment request:

```json
{
  "idempotencyKey": "order-package-create-00000001"
}
```

A delivery must already be marked `EXTERNAL`, assigned to an active provider, and associated with a package. Internal deliveries cannot enter courier operations.

## Credential protection

Courier API credentials are encrypted with AES-256-GCM before they are stored in `courier_provider_credentials`. Plaintext credentials are decrypted only in memory immediately before an outbound adapter call. The credential-status endpoint returns only whether credentials are configured and when they were updated.

Configure a dedicated keyring through deployment secrets:

```dotenv
COURIER_CREDENTIAL_ENCRYPTION_KEYRING={"v1":"<base64-encoded-32-byte-key>"}
COURIER_CREDENTIAL_ENCRYPTION_ACTIVE_KEY_ID=v1
```

Generate a key with `openssl rand -base64 32`. Keep old key IDs in the keyring for as long as any stored credential envelope references them. Re-save each provider's credentials with the new active key before retiring an old key. Do not reuse the JWT, Paystack, webhook, or staff-invitation encryption secrets. Never commit real keys or provider credentials.

Provider webhook secrets remain separately configured through `COURIER_WEBHOOK_SECRETS`. Each provider must have its own secret entry.

## Durable operation processing

Shipment creation, tracking queries, and cancellation are written to `courier_shipment_operations` and processed by a background worker. The worker claims work with PostgreSQL row locks and `SKIP LOCKED`, so multiple application instances do not claim the same operation concurrently.

Known retryable failures use exponential backoff, capped at one hour, with a maximum of eight attempts. Provider adapters must classify failures accurately:
- `retryable: true, outcomeUnknown: false` means the provider definitively did not complete the operation and a retry is safe.
- `outcomeUnknown: true` means the request may have reached the courier. The operation is moved to `UNKNOWN` and is not automatically replayed.
- A stale worker lease for a create or cancel operation is also quarantined as `UNKNOWN`; it is never blindly replayed.

An uncertain shipment creation moves the shipment to `CREATION_UNKNOWN`; an uncertain cancellation moves it to `CANCEL_UNKNOWN`. Both states prevent blind replay. For an uncertain cancellation, an authorized staff member can queue a tracking query. A subsequent provider event confirming cancellation closes the shipment; a subsequent active status restores it to `CREATED`, after which staff can safely retry cancellation if needed. This is intentional protection against duplicate bookings and incorrect delivery-state changes. An authorized staff member can queue the reconciliation endpoint; the provider adapter must look up the original client idempotency key. If the provider confirms the shipment exists, the existing shipment record is repaired to `CREATED`. If the provider confirms it does not exist, the record becomes `FAILED` and a new create request may be issued with a new idempotency key. Providers without a safe lookup capability remain in the unknown state for manual investigation. An uncertain cancellation remains `CANCEL_PENDING`; staff can queue a tracking query to confirm whether the courier cancelled it. If tracking confirms the shipment is still active, the shipment becomes eligible for another explicitly requested cancellation attempt. The database preserves each operation and its outcome for that follow-up.

## Shipment and tracking reference provenance

The system distinguishes:
- Package tracking number source: manual entry, courier API, or courier webhook.
- Courier shipment tracking number source: courier API or courier webhook, stored on the shipment record.
- Delivery external-reference source: manual entry or courier API.
- Courier shipment reference: the provider's shipment identifier, stored separately from the tracking number.
- Shipment operation history: create, tracking, and cancellation requests with attempts and outcomes.

Existing manual tracking remains marked `MANUAL`. API-created references are marked `COURIER_API`. A courier response does not overwrite a manually entered package tracking number when that number is already assigned elsewhere.

Tracking queries are normalized through the same delivery event-processing path as webhooks, but are stored with source `COURIER_API`. Delivery completion continues to use the existing shared completion service, preserving package, fulfillment, order, warranty, and notification synchronization.

## Webhook endpoint

`POST /api/v1/deliveries/webhooks/:providerCode`

The route accepts a raw JSON request body (maximum 100 KB) and requires:
- An active `CourierProvider` record with `supportsWebhooks = true`.
- A registered adapter matching the exact provider code.
- A provider-specific secret configured in `COURIER_WEBHOOK_SECRETS`.
- A valid provider signature over the exact raw request bytes.

The generic adapter accepts `x-courier-signature: sha256=<hex HMAC-SHA256>`. Real providers must implement their documented signature, timestamp, and replay-protection rules.

Webhook event IDs are idempotent per delivery and source. Unknown statuses and invalid lifecycle transitions are retained for audit without regressing the delivery state.
