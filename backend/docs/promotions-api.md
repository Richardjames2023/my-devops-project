# Promotions API

This document describes the campaign-promotion API currently implemented in the backend. It is intended for the staff admin application and checkout integration.

## Scope and separation

The campaign engine is separate from the existing coupon-code and promotion-banner features:

- **Campaign promotions** are managed through `/api/v1/promotions`. They support automatic campaigns and campaign-specific codes.
- **Coupons** remain managed by the existing coupon module at `/api/v1/coupons`.
- **Promotion banners** remain managed by the existing banner routes at `/api/v1/promotions/banners`.

Do not use campaign endpoints to create or edit coupons or storefront banners. The banner routes are mounted separately and are not replaced by this campaign API.

## Authentication and permission

All campaign routes require staff authentication and the `promotions.manage` permission. The router applies both checks to every endpoint, including preview and retirement.

Requests must use the application's normal authenticated staff session/token. Customer authentication is not sufficient.

## Base path

`/api/v1/promotions`

## Campaign model

### Application methods

| Value | Meaning |
| --- | --- |
| `AUTOMATIC` | The campaign is considered by checkout without a code. |
| `CODE` | The campaign is applied when its code is supplied. |

Codes are normalized to uppercase. A code is required for `CODE` campaigns and must not be supplied for `AUTOMATIC` campaigns. Codes are 3–40 characters and may contain letters, digits, underscores, and hyphens.

### Discount types

| Value | Meaning |
| --- | --- |
| `PERCENTAGE` | Percentage discount against eligible product lines. Value must be greater than 0 and at most 100. |
| `FIXED_AMOUNT` | Fixed monetary discount against eligible product lines. Value must be greater than 0. |
| `FREE_DELIVERY` | Discounts the delivery fee. It does not accept a discount value or maximum discount amount. |

Money inputs are decimal strings with up to two fractional digits, for example `"2500"` or `"2500.50"`.

### Statuses

`DRAFT`, `SCHEDULED`, `ACTIVE`, `PAUSED`, and `ENDED`.

A campaign is eligible at checkout only when its status is `ACTIVE`, its start time has arrived, and its end time is still in the future. Setting status to `ACTIVE` does not bypass the date window.

### Targeting

Campaigns can target product IDs, category IDs, or both. If both target lists are empty, the campaign applies to all cart products. If targets are present, a cart line is eligible when its product matches a product target or its category matches a category target.

### Limits and ordering

- `minimumSubtotal` is evaluated against the full cart subtotal.
- `minimumQuantity` is evaluated against the quantity of eligible cart items.
- `usageLimit` limits total active reservations plus completed redemptions.
- `perCustomerLimit` limits active reservations plus completed redemptions for the same hashed customer key.
- Campaigns are considered by priority descending, then creation time ascending, then ID ascending at checkout.
- `isStackable` controls whether checkout may continue to consider later campaigns after applying this campaign. A non-stackable campaign stops further campaign application.
- Discount allocation is performed server-side in minor currency units.

## Endpoints

### List campaigns

`GET /api/v1/promotions`

Query parameters:

| Parameter | Type | Default | Constraints |
| --- | --- | --- | --- |
| `page` | integer | `1` | Minimum 1 |
| `limit` | integer | `20` | 1–100 |
| `status` | string | — | One of the campaign statuses |
| `applicationMethod` | string | — | `AUTOMATIC` or `CODE` |

Example:

```http
GET /api/v1/promotions?page=1&limit=20&status=ACTIVE&applicationMethod=CODE
```

Response shape:

```json
{
  "message": "Promotions retrieved successfully",
  "promotions": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

Each list item includes the campaign data and counts for redemptions, product targets, and category targets. Results are ordered by priority descending and creation time descending.

### Create campaign

`POST /api/v1/promotions`

Example automatic percentage campaign:

```json
{
  "name": "Weekend savings",
  "description": "Discount on selected products",
  "applicationMethod": "AUTOMATIC",
  "discountType": "PERCENTAGE",
  "discountValue": "10",
  "maxDiscountAmount": "5000",
  "minimumSubtotal": "10000",
  "minimumQuantity": 1,
  "usageLimit": 500,
  "perCustomerLimit": 1,
  "priority": 10,
  "isStackable": false,
  "startsAt": "2026-12-10T00:00:00.000Z",
  "endsAt": "2026-12-14T23:59:59.000Z",
  "status": "DRAFT",
  "productIds": [],
  "categoryIds": []
}
```

Example code-based fixed-amount campaign:

```json
{
  "name": "Launch code",
  "applicationMethod": "CODE",
  "code": "LAUNCH20",
  "discountType": "FIXED_AMOUNT",
  "discountValue": "2000",
  "minimumSubtotal": "5000",
  "priority": 0,
  "isStackable": false,
  "startsAt": "2026-12-10T00:00:00.000Z",
  "endsAt": "2026-12-31T23:59:59.000Z",
  "status": "DRAFT",
  "productIds": [],
  "categoryIds": []
}
```

Example free-delivery campaign:

```json
{
  "name": "Free delivery weekend",
  "applicationMethod": "AUTOMATIC",
  "discountType": "FREE_DELIVERY",
  "minimumSubtotal": "5000",
  "priority": 5,
  "isStackable": false,
  "startsAt": "2026-12-10T00:00:00.000Z",
  "endsAt": "2026-12-14T23:59:59.000Z",
  "status": "DRAFT",
  "productIds": [],
  "categoryIds": []
}
```

Required fields are `name`, `applicationMethod`, `discountType`, `startsAt`, and `endsAt`. For percentage and fixed-amount campaigns, `discountValue` is required and must be positive; percentage cannot exceed 100. For free delivery, omit `discountValue` and `maxDiscountAmount`.

Other defaults: `minimumSubtotal` is `"0"`, `priority` is `0`, `isStackable` is `false`, `status` is `DRAFT`, and target arrays are empty. Optional limits may be null or omitted. Target IDs must exist.

Success returns HTTP 201 with `message` and `promotion`. Creation is audit-logged.

### Get campaign

`GET /api/v1/promotions/:promotionId`

The ID must be a UUID. The response contains `promotion`, including product targets with product details, category targets with category details, and a redemption count. A missing campaign returns 404.

### Update campaign

`PATCH /api/v1/promotions/:promotionId`

Send only the fields to change. At least one field is required. The service validates the resulting campaign state, not just the fields in the patch. For example, changing an application method to `AUTOMATIC` requires clearing an existing code, and changing to `FREE_DELIVERY` requires clearing both discount value and maximum discount amount.

If `productIds` is supplied, it replaces the existing product target list. If `categoryIds` is supplied, it replaces the existing category target list. Omit either property to leave that target list unchanged. Supply an empty array to clear a target list.

The end time must be later than the start time. A usage limit cannot be reduced below the campaign's current active reservations and completed redemptions. Updates are audit-logged. A duplicate campaign code returns 409.

### Preview campaign application

`POST /api/v1/promotions/preview`

Calculates the current campaign discounts for a proposed cart without creating an order or reserving/redeeming a campaign.

Request:

```json
{
  "items": [
    { "productId": "PRODUCT_UUID", "quantity": 2 },
    { "productId": "ANOTHER_PRODUCT_UUID", "quantity": 1 }
  ],
  "deliveryFee": "750.00",
  "promotionCode": "LAUNCH20"
}
```

- `items` must contain 1–100 unique product IDs; combine quantities for duplicate products.
- Each quantity must be an integer from 1 to 1000.
- `deliveryFee` is a non-negative decimal string with up to two decimal places.
- `promotionCode` is optional and is normalized to uppercase.
- All selected products must exist and be active.

The response's `preview` includes subtotal, delivery fee, product discount, delivery discount, payable delivery fee, total amount, per-item breakdown, applied campaign summaries, and a note describing preview limitations.

**Preview limitations:** it uses current active product base prices, not variant prices. It does not evaluate customer-specific redemption limits because it is not tied to a customer. Global campaign limits are still evaluated. Preview does not create redemption records, but it uses the shared campaign calculation path, which may release expired reservations while checking campaign availability.

### Retire campaign

`POST /api/v1/promotions/:promotionId/retire`

No request body is required.

Retirement sets the campaign status to `ENDED`; it does not hard-delete the campaign or its redemption/order history. Expired reserved redemptions are released. Valid in-flight reservations are retained so an already-started payment can complete safely. Repeating retirement for an already-ended campaign is idempotent and does not create another retirement audit entry.

Success returns HTTP 200 with `message` and `promotion`.

## Checkout behavior

Checkout is the authority for applying campaign discounts and calculating payable totals. The client must not submit trusted discount totals or decide campaign eligibility.

- Active automatic campaigns are considered during checkout.
- A supplied campaign code is validated and applied alongside eligible automatic campaigns according to priority and stackability.
- The existing coupon-code flow and campaign-code flow are mutually exclusive: a checkout request that supplies both a coupon code and a promotion code is rejected with HTTP 422.
- When an existing coupon code is supplied, the campaign engine is skipped; campaign discounts are not layered on top of coupons.
- Applied campaign redemptions are reserved against the order during order creation.
- Successful payment converts reserved campaign redemptions to redeemed.
- Cancellation and applicable payment failure/expiry handling release reservations according to the order/payment lifecycle.

The campaign engine locks candidate campaign rows and rechecks them before applying discounts, protecting usage limits and campaign state from concurrent checkout changes.

## Common validation and error behavior

- Invalid request fields or malformed UUIDs: HTTP 400.
- Missing campaign: HTTP 404.
- Duplicate campaign code: HTTP 409.
- Campaign code invalid/inactive or cart requirements not met: HTTP 422.
- Campaign usage limit reached: HTTP 409.

Error response details follow the application's shared error middleware. Clients should display the returned message and should not assume every error response has the same optional fields.

## Admin UI guidance

- Keep **Promotions**, **Coupons**, and **Banners** as distinct admin areas.
- Use the campaign list filters for status and application method.
- Use the detail endpoint when loading a campaign for editing so target relationships and redemption count are available.
- Use PATCH for edits; do not send default values for fields the user did not change.
- Treat retirement as the terminal action rather than deleting a campaign.
- Use the preview endpoint to show an indicative cart calculation, and display its limitation note. Checkout remains authoritative.
