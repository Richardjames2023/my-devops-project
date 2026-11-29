# Customer Returns & Refunds — Product and Engineering Plan

**Status:** Approved direction; Phase 1 backend milestone in review; Phase 2 customer frontend in progress  
**Owner:** ClickClickBuy engineering  
**Scope:** Customer self-service returns, return evidence, return tracking, inspection and refund visibility  
**Initial branch:** `feat/customer-returns-self-service`

## 1. Goals

Build an order-first, item-level returns experience that is consistent with ClickClickBuy's existing backend lifecycle. Customers should be able to:

1. Find an order and see which delivered items remain eligible.
2. Select one or more products and quantities.
3. Choose a reason and describe the issue.
4. Attach relevant photos/videos when appropriate.
5. Review and submit a return request.
6. Track review, approval, return receipt, inspection and refund progress.

The experience must not promise an automatic refund, return label, pickup, replacement, or drop-off option unless the corresponding backend and operational capability exists.

## 2. Existing backend foundation (verified in source)

### Return request contract

Current schema: `backend/src/modules/return/return.validation.ts`

- `orderId`: UUID, required.
- `reason`: trimmed string, 1–500 characters, required.
- `description`: optional, up to 2,000 characters.
- `items`: at least one item.
- Each item contains `orderItemId` (UUID), positive integer `quantity`, `condition`, and optional `notes` (up to 1,000 characters).
- An order item may occur only once in a request.
- Conditions: `UNOPENED`, `USED`, `DAMAGED`, `DEFECTIVE`, `WRONG_ITEM`, `OTHER`.

The reason is currently free text. Customer-facing reason categories can be introduced as UI choices while retaining the existing API contract; any later enum/API migration must be separately designed.

### Existing eligibility and quantity controls

Current service: `backend/src/modules/return/return.service.ts`

- The order must belong to the authenticated customer, or be accessed through a valid guest order token.
- At least one package must be delivered.
- The agreed default return window is seven days, evaluated against each selected order item's delivery history.
- Separate active requests are now allowed for distinct eligible items; item-level quantity reservations remain authoritative.
- Requested order items must belong to the order.
- Requested quantities are limited to delivered quantities less quantities already returned or reserved by prior requests.
- Creation runs in a serializable transaction.

**Split-package limitation:** the current `ReturnItem` model does not allocate requested return quantities to individual `PackageItem` delivery batches. The initial implementation uses the earliest delivered package date associated with an order item. This prevents a later split shipment from extending the deadline for earlier units, but is conservative for quantities delivered later in separate packages. Precise per-batch eligibility requires modelling delivery allocations for return quantities.

**Multiple requests:** the order-wide active-return restriction has been removed. Existing item-level quantity reservation and order-row locking remain in place so separate requests can cover different eligible items without reserving the same units twice. This change requires regression tests for concurrent requests and all return lifecycle statuses.

### Evidence upload

Current files:
- `backend/src/modules/return/return-evidence.upload.ts`
- `backend/src/modules/return/return-evidence.service.ts`
- `backend/src/modules/return/return-evidence-view.service.ts`

Current constraints:
- Up to 5 files per upload.
- 20 MB maximum per file.
- JPEG, PNG, WebP, AVIF, MP4, WebM and QuickTime.
- File signatures are checked against declared MIME types.
- Files are stored as authenticated Cloudinary assets.
- Customer ownership and guest-order-token access are enforced.
- Evidence may be added while a request is `PENDING` or `UNDER_REVIEW`.
- Evidence upload is a separate request after return creation.

The frontend can create the request first and upload evidence to the returned request ID. A failed upload must be recoverable without creating a duplicate return request.

### Return lifecycle

Prisma enum `ReturnStatus`:
- `PENDING`
- `UNDER_REVIEW`
- `APPROVED`
- `REJECTED`
- `RECEIVED`
- `INSPECTED`
- `COMPLETED`
- `CANCELLED`

Existing staff transitions include review, approval/rejection, receipt and inspection. Received stock is placed in quarantine. Only accepted inspected quantities are added back to sellable inventory; rejected quantities are not restocked.

### Refund lifecycle

Prisma enum `RefundStatus`:
- `PENDING`
- `PROCESSING`
- `NEEDS_ATTENTION`
- `SUBMISSION_UNKNOWN`
- `SUCCESS`
- `FAILED`
- `CANCELLED`

Refund creation is staff-authorized and requires an inspected/completed return and a successful Paystack payment. Amounts use historical order-item totals. Refund reservations protect against over-refunding and duplicate quantity refunds. Uncertain provider submissions are deliberately retained for reconciliation; do not automatically retry them or tell customers that a refund succeeded until the provider status confirms it.

### Existing customer and guest APIs

Registered customer:
- `GET /api/v1/orders`
- `POST /api/v1/returns`
- `GET /api/v1/returns`
- `GET /api/v1/returns/:returnRequestId`
- `POST /api/v1/returns/:returnRequestId/evidence`
- `GET /api/v1/returns/evidence/:evidenceId/view`
- `GET /api/v1/returns/evidence/:evidenceId/file`

Guest after-sales:
- `GET /api/v1/returns/guest/:orderId`
- `POST /api/v1/returns/guest/:orderId`
- `GET /api/v1/returns/guest/:orderId/:returnRequestId`
- Guest evidence upload/view/file routes under `/api/v1/returns/guest/:orderId/...`

Guest routes require the checkout-issued `x-guest-order-token`; preserve the token hash, expiry and revocation checks.

Refund management routes are staff-only. Customer refund visibility should be provided through owned return/order response data, not by exposing staff refund mutation endpoints.

## 3. Customer journey

### Step 1 — Select an order

Start from actual order history. Show order number, purchase date, delivered date, product image/name/variant and delivery status. Only delivered, still-eligible quantities can be selected.

### Step 2 — Select items and quantities

Allow multiple order items from the same order. Show ordered, delivered, previously requested/returned and currently eligible quantities. The backend remains authoritative and must revalidate at submission time.

### Step 3 — Reason and condition

Suggested customer-friendly reason choices:
- Damaged on arrival
- Defective or not working
- Wrong item received
- Missing parts or accessories
- Not as described
- Quality not as expected
- Changed my mind
- Other

Map choices to the existing free-text `reason` field initially. Collect existing `condition` values and optional description/item notes. Do not silently change the backend contract.

### Step 4 — Evidence

Explain when photos/videos are useful. Use existing file types, count and size limits. Evidence is optional unless a future, explicitly documented product policy makes it mandatory for a particular reason/category. Support retrying failed evidence uploads against the already-created request.

### Step 5 — Review and submit

Show selected products, quantities, reasons and attachments. Explain that submission starts a review and is not an automatic refund approval. Prevent double submission in the UI; rely on backend constraints for correctness.

### Step 6 — Track return and refund

Show a chronological status timeline, staff decision/instructions, evidence, quantities received and inspection outcomes. Show refund status separately from return status.

Suggested customer labels:
- `PENDING` → Request submitted
- `UNDER_REVIEW` → Being reviewed
- `APPROVED` → Return approved
- `REJECTED` → Request declined
- `RECEIVED` → Item received
- `INSPECTED` → Inspection completed
- `COMPLETED` → Return completed
- `CANCELLED` → Cancelled

A refund is complete only when its own status is `SUCCESS`. `NEEDS_ATTENTION` and `SUBMISSION_UNKNOWN` must be communicated carefully as processing exceptions, without exposing provider internals.

## 4. Industry workflow research

The design direction draws on publicly documented customer workflows:

- **Amazon:** begin from order history, select an eligible item, choose a reason and available resolution/return method, then track the return/refund.
  - https://digprjsurvey.amazon.com/csad/help/node/G6E3B2E8QPHQ88KF
  - https://digprjsurvey.amazon.com/csad/help/node/GMP8PC8KBY5FCPM2
- **Walmart:** select items/quantities, choose a reason and available resolution, then select an available return method.
  - https://www.walmart.com/help/article/start-return-online/a760300a0bfb4cd4891e43f092c8bd18
- **Shopify:** customer self-service return requests, merchant review/approval, return instructions and refund processing.
  - https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/self-serve-returns
  - https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/processing-returns

These are reference patterns, not a commitment to offer every carrier, pickup, drop-off, exchange or label feature. ClickClickBuy should expose only methods supported by its own delivery operations.

## 5. Implementation plan

### Phase 1 — Backend correctness and eligibility (in progress)

1. **Implemented:** customer and guest eligibility preview endpoints: `GET /api/v1/returns/eligibility/:orderId` and `GET /api/v1/returns/guest/:orderId/eligibility`.
2. **Implemented:** preview includes delivered quantities, prior reservations, seven-day deadline, eligible quantity and a customer-readable ineligibility reason.
3. **Implemented:** submission now validates the deadline per selected order item, rather than using the latest delivered date for the entire order.
4. **Implemented:** separate active requests are allowed; order-row locking, serializable transaction and item-level quantity reservation remain.
5. **Known limitation:** split quantities for the same order item use the earliest delivered package date until package-level return allocation is modelled.
6. **Regression coverage added:** delivered-quantity eligibility, seven-day expiry, partial return quantities, pending/rejected/cancelled/completed reservation behavior, valid/invalid/expired/revoked guest tokens, the conservative earliest-delivery fallback for an item split across packages, and concurrent submissions attempting to reserve the same delivered unit. The two latest cases have been added to the PostgreSQL suite but still require local execution. **Remaining coverage:** additional lifecycle-state combinations. Exact per-package-batch eligibility remains unsupported until return quantities can be allocated to delivery batches.
7. Keep all eligibility checks in the creation transaction; preview endpoints are advisory only.

### Phase 2 — Customer request frontend (in progress)

1. **Implemented in the frontend work branch:** replace the Returns & Refunds demo panel with a dedicated customer request component in `frontend/client/src/components/ReturnsPanel.tsx`.
2. **Implemented:** use the existing email/password login endpoint and authenticated `GET /api/v1/auth/me` response to establish the live customer profile for the account page. Access/refresh tokens remain in the existing in-memory API client; a page reload requires signing in again until the planned secure session/BFF work is available.
3. **Implemented:** load real customer orders from `GET /api/v1/orders` and retrieve per-order eligibility from `GET /api/v1/returns/eligibility/:orderId`.
4. **Implemented:** select eligible products and quantities, capture the existing condition enum, map customer-friendly reason choices to the existing free-text reason contract, and accept an optional description.
5. **Implemented:** upload optional evidence using the existing multipart field `evidence`, respecting the five-file, 20 MB and MIME restrictions. If upload fails after request creation, retain the request reference and allow retrying evidence upload without creating another return.
6. Preserve the existing responsive ClickClickBuy account layout and navigation. Other account sections remain clearly identified as demo previews and are not represented as live data.
7. **Still outstanding in Phase 2:** browser/device verification, frontend tests for the return journey, and the guest-customer request interface. New customer registration remains covered by the separate Turnstile/authentication work; this returns flow currently assumes an existing verified customer account.

### Phase 3 — Return tracking and refund visibility

1. Connect customer return history/detail endpoints.
2. Add status timeline and per-item requested/received/accepted/rejected quantities.
3. Show evidence through protected view/file endpoints.
4. Display refund status and amount from authorized customer return/order data.
5. Include clear recovery messaging for failed evidence upload and refund exceptions.

### Phase 4 — Hardening and integration

Test registered and guest flows, ownership isolation, expired/revoked guest tokens, return-window boundaries, split shipments, duplicate submissions, race conditions, evidence MIME/size/count limits, Cloudinary failures, partial receipt/inspection, rejected items, partial refunds and uncertain Paystack outcomes.

## 6. Decisions and guardrails

- Existing seven-day rule is the current implementation, not yet a final category policy.
- Recommended initial product direction: retain seven days as the default while designing policy configuration so category-specific windows can be introduced deliberately. Do not invent category exclusions or policy exceptions.
- Before coding a configurable category policy, confirm whether category-specific rules are required at launch. A seven-day default can be implemented first if no category rules are approved.
- Do not introduce return shipping labels, courier pickup, store drop-off, exchanges or instant refunds until the operational/backend capability is confirmed.
- Keep Paystack as the existing refund provider.
- Preserve inventory quarantine and accepted-quantity restocking controls.
- Preserve guest order token hashing, expiry and revocation protections.
- Do not expose evidence storage URLs directly; use protected evidence endpoints.
- Do not represent sample/demo refund records as real transactions.
- Do not merge implementation branches without explicit approval.

## 7. Definition of done

- Eligibility shown to a customer matches backend submission rules.
- A customer can request eligible quantities without exceeding delivered/remaining quantities.
- Split-delivery deadlines are correct and covered by tests.
- Registered and guest customers can submit and track returns securely.
- Evidence upload can be retried without duplicating the return.
- Staff review, receipt and inspection continue to use the existing lifecycle.
- Refund status shown to customers reflects actual Paystack reconciliation state.
- Existing backend tests, new targeted tests, frontend tests, lint and production builds pass.
- No unrelated account features or existing storefront behavior regress.
