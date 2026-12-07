# Customer Order-to-Delivery Operations — Product and Engineering Plan

**Status:** Approved workflow direction; Phase 1 admin workspace prototype implemented on GitHub; local validation pending  
**Owner:** ClickClickBuy engineering  
**Scope:** Paid order review, warehouse fulfillment, packaging, dispatch, delivery, customer communication, exceptions and after-sales handoff  
**Implementation branch:** `fix/customer-email-verification-flow` (current working branch; keep the existing PR open and do not merge unrelated work)

> This document separates verified repository capabilities from proposed workflow decisions. A status or screen described as a recommendation is not evidence that the feature is already implemented.

## 1. Goals

Provide one auditable order lifecycle from verified payment through final delivery. Each operational team should have a focused queue, authorized actions and a reliable handoff. Customer-facing updates must reflect confirmed backend events, not optimistic UI actions.

The workflow must support registered and guest checkout, Paystack payment verification, inventory reservations, warehouse picking and package allocation, internal or external delivery, proof of delivery, delivery exceptions, returns and refunds.

## 2. Industry patterns researched

The workflow is informed by public documentation from established commerce platforms:

- **Shopify:** order administration, fulfillment orders, picking/packing, shipping labels, fulfillment holds and order timelines.
  - https://help.shopify.com/en/manual/orders
  - https://help.shopify.com/en/manual/fulfillment
  - https://help.shopify.com/en/manual/fulfillment/managing-orders/fulfill-orders
- **BigCommerce:** order statuses, order management, shipment creation, staff notes and partial fulfillment.
  - https://support.bigcommerce.com/s/article/Order-Statuses
  - https://support.bigcommerce.com/s/article/Managing-Orders
- **Amazon Seller Central:** seller-fulfilled order queues, shipment confirmation, carrier/tracking details and delivery performance.
  - https://sellercentral.amazon.com/help/hub/reference/G200202300

These sources inform operational patterns only. ClickClickBuy must expose only actions supported by its own backend, delivery partners and commercial policies.

## 3. Verified current repository capabilities

Audit performed against the current working branch source.

### 3.1 Payment and order

- Paystack payment processing and webhook handling exist in `backend/src/modules/payment`.
- Payment statuses include `PENDING`, `INITIALIZATION_UNKNOWN`, `PROCESSING`, `SUCCESS`, `FAILED`, `CANCELLED` and `EXPIRED`.
- Order statuses currently include `PENDING`, `CONFIRMED`, `PROCESSING`, `PARTIALLY_FULFILLED`, `FULFILLED`, `CANCELLED` and `COMPLETED`.
- Customer order creation and history exist in `backend/src/modules/orders`.
- Staff order list/detail already exist:
  - `GET /api/v1/staff/orders` (`orders.read`)
  - `GET /api/v1/staff/orders/:orderId` (`orders.read`)
- Staff list supports pagination, search, order status, payment status and date range.
- Staff order detail includes customer, order items, payments, inventory reservations, fulfillment/packages/deliveries, returns, refunds and order audit logs.

### 3.2 Fulfillment and packages

- `GET /api/v1/fulfillments/ready-orders` lists confirmed orders without a fulfillment record (`fulfillment.read`).
- `POST /api/v1/fulfillments` creates fulfillment for a confirmed order (`fulfillment.manage`).
- `POST /api/v1/fulfillments/:fulfillmentId/packages` allocates order-item quantities into packages.
- Package allocation locks the order and prevents allocations from exceeding ordered quantities.
- `PATCH /api/v1/fulfillments/packages/:packageId/status` supports the existing package progression.
- Package states include `PENDING`, `PACKING`, `PACKED`, `HANDED_TO_COURIER`, `IN_TRANSIT`, `DELIVERED`, `LOST`, `DAMAGED` and `RETURNED`.

### 3.3 Delivery

- Delivery records are created for packages handed to a courier.
- Staff can assign an active `DELIVERY_AGENT`.
- Assigned delivery tasks can be listed for delivery staff.
- Delivery status updates and delivery attempts exist.
- Delivery statuses include `PENDING`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, `CANCELLED` and `RETURNED`.
- Delivery attempts capture outcomes such as customer unavailable, wrong address, refused and damaged package, with optional notes/location.

### 3.4 Returns, refunds and notifications

- Customer returns/refunds are documented in `docs/customer-returns-and-refunds.md`.
- Return and refund lifecycles and Paystack refund reconciliation already exist.
- Notification outbox foundations and event publishing exist, but event coverage and delivery workers remain incomplete as previously documented.

### 3.5 Admin frontend gap

- The admin sidebar already links **Orders and picking** to `/orders-and-picking`.
- That route does not currently exist in the audited frontend app tree.
- Existing operational pages such as Scan and receive are local sample-data prototypes. The first Orders and picking milestone will follow that prototype-first approach; it will not call backend APIs or mutate live orders.

## 4. Proposed end-to-end customer journey

1. **Payment confirmed:** verify Paystack webhook/provider state, amount, currency, order ownership/reference and idempotency. Confirm the inventory reservation and publish a durable order-paid event.
2. **Order review:** staff inspect payment, customer contact details, shipping address, items, stock/reservation and exception flags. Only verified, eligible orders may enter fulfillment.
3. **Warehouse queue:** eligible orders become visible in a picking queue. Warehouse staff own physical picking, SKU/quantity confirmation and discrepancy reporting.
4. **Pick verification:** picked quantities are checked against order lines. Missing, damaged or substituted items require an explicit resolution; do not silently complete the pick.
5. **Packaging:** allocate picked quantities to one or more packages, record package details, pack and verify. Partial package allocation must remain distinguishable from full order readiness.
6. **Dispatch preparation:** choose the delivery method, assign a courier or internal delivery agent, confirm package count and record the handover.
7. **In transit / out for delivery:** delivery staff update their assigned tasks; customers receive updates from confirmed status events.
8. **Delivery outcome:** capture proof of delivery or a structured failed-delivery attempt. Failed attempts create an exception/rescheduling workflow, not a completed order.
9. **Order completion:** mark the order operationally complete only when all required quantities/packages have reached the accepted terminal outcome. Retain history for support, returns, warranties and reporting.

## 5. Admin workspaces

### Orders

- All orders
- Paid / awaiting review
- On hold / needs attention (requires an approved hold model/action; not currently an OrderStatus)
- Processing
- Cancelled
- Completed

Order detail should show:
- Order number, date, totals, discounts, delivery fee and order/payment/fulfillment/shipment states.
- Customer profile link, contact details and delivery address.
- Immutable order item snapshots, SKUs, variants, quantities and historical prices.
- Payment provider/reference, verified amount/currency/time and refund history.
- Inventory reservation status and expiry/reconciliation warnings.
- Fulfillment, package and delivery records.
- Chronological activity/audit timeline.
- Internal notes separated from customer-visible messages.

### Warehouse

- Ready to pick
- Picking in progress
- Picked / awaiting verification
- Packing
- Package management
- Ready for dispatch

### Shipping and delivery

- Ready for dispatch
- Dispatched
- In transit
- Out for delivery
- Delivered
- Failed delivery
- Delivery exceptions

### Customers and after-sales

- Customer directory/profile and order history.
- Customer communications and support history.
- Returns, inspection, refunds and warranty work should reuse their existing modules and policies rather than creating duplicate lifecycle records.

## 6. State model and invariants

Do not combine payment, order, fulfillment, package and delivery into one status field.

| Dimension | Existing states / proposed interpretation |
|---|---|
| Payment | Existing PaymentStatus enum; only verified `SUCCESS` qualifies as paid |
| Order | Existing OrderStatus enum; no dedicated `ON_HOLD` state currently exists |
| Fulfillment | Existing FulfillmentStatus enum |
| Package | Existing PackageStatus enum |
| Delivery | Existing DeliveryStatus enum |
| Return | Existing ReturnStatus enum |
| Refund | Existing RefundStatus enum |

Rules:
- Payment success must never be manually asserted by an admin action.
- A paid order can still require review; payment success alone does not prove it is ready to pick.
- Fulfillment and delivery changes must be authorized server-side and recorded with actor/time/outcome.
- A packed package is not dispatched until courier handover is confirmed.
- A delivery is not successful until proof/confirmation requirements are satisfied.
- A failed delivery is an exception, not completion.
- Each package has its own tracking/delivery record; split shipments must not be collapsed into one fictitious delivery event.
- Notification failure must not roll back a successful payment, fulfillment or delivery transition.
- Guest order access tokens remain hashed, expiring and revocable; never expose them in staff logs or customer-visible timelines.
- Preserve existing reservation, cancellation, refund and return quantity safeguards.

## 7. Exceptions and recovery

| Exception | Required handling |
|---|---|
| Webhook delayed or unknown payment state | Reconcile provider state; do not duplicate payment/order processing |
| Payment succeeds but inventory cannot be confirmed | Flag for controlled reconciliation; do not send to picking |
| Invalid/incomplete delivery address | Hold for customer-service resolution; do not invent an order status before hold semantics are approved |
| Missing/damaged item during picking | Record discrepancy and require an approved resolution |
| Partial shipment | Track each package and outstanding order quantities independently |
| Courier handover fails | Keep package in warehouse control and record the failed handoff |
| Customer unavailable / wrong address / refusal | Record delivery attempt, notify customer and provide a rescheduling/return-to-sender path |
| Package lost/damaged | Create an investigation/exception record and prevent false delivery completion |
| Refund required | Reuse staff-authorized Paystack refund lifecycle and provider reconciliation |

## 8. Implementation plan

### Phase 1 — Order Management workspace (started)

1. **Implemented on GitHub:** add the missing `/orders-and-picking` admin route using local sample data only.
2. **Implemented on GitHub:** provide operational queue tabs for all orders, paid review, picking, packing, dispatch, delivery, delivered and exceptions.
3. **Implemented on GitHub:** add order summary/detail, customer/items and activity timeline prototype.
4. **Implemented on GitHub:** sample-only review-to-picking action; the page does not call APIs or mutate live orders.
5. Use the existing staff order list/detail APIs as the later integration contract; do not create duplicate endpoints.
6. **Pending local validation:** run admin TypeScript, lint for the new page and production build; review the page in the browser at desktop and mobile widths.

### Phase 2 — Backend operational readiness audit and gaps

1. Verify payment-to-fulfillment handoff and reservation confirmation against current source/tests.
2. Verify staff permissions for each fulfillment/package/delivery action.
3. Review order hold/release semantics. Do not add `ON_HOLD` to OrderStatus until cancellation, reservation expiry, payment reconciliation and fulfillment interaction are specified.
4. Verify picking confirmation/discrepancy support and whether a durable pick record is required.
5. Verify proof-of-delivery evidence requirements and storage/access controls.
6. Verify partial shipments, remaining quantities and order completion rules.
7. Add targeted tests before extending existing APIs or schema.

### Phase 3 — Warehouse and dispatch integration

1. Connect the approved admin queue to existing staff order and fulfillment APIs.
2. Implement picking/verification only after the data model and operational decisions are approved.
3. Reuse package allocation and package status transitions.
4. Complete dispatch handover and delivery assignment workflows.
5. Add package-level customer tracking.

### Phase 4 — Delivery staff experience

1. Provide a restricted delivery-agent workspace showing only assigned deliveries.
2. Support status transitions, structured delivery attempts and proof of delivery.
3. Capture recipient, timestamp and appropriate evidence securely.
4. Add rescheduling and return-to-sender handling after operational policy is agreed.

### Phase 5 — Customer communication and after-sales

1. Publish durable events for payment confirmed, order reviewed, fulfillment progress, dispatch, delivery and exceptions.
2. Complete notification outbox/worker integration and customer preferences.
3. Show customer-facing order tracking for registered and guest orders without exposing private staff notes.
4. Connect delivered quantities to the existing returns/warranty/refund rules.

### Phase 6 — Reporting and operational intelligence

Track order review time, pick time, pack time, dispatch delay, delivery success, failed delivery, return rate and refund rate. Define metric formulas and date-range filters before presenting totals.

## 9. First implementation acceptance criteria

- The admin sidebar's existing Orders and picking link resolves to a working page.
- The page is responsive and visually consistent with the current admin design.
- Sample orders clearly indicate preview/sample mode.
- Queue tabs, search and selected-order details work locally.
- The activity timeline distinguishes payment, order, fulfillment, package and delivery events.
- No API calls, backend writes, Prisma changes or migrations are introduced in Phase 1.
- No UI action claims to update a real order.
- Local lint, TypeScript and production build are run before claiming validation.

## 10. Decisions to confirm before operational backend changes

1. **Delivery model:** support both internal delivery agents and external courier providers; provider integrations must be implemented explicitly.
2. **Order release:** every paid order enters a staff review queue. Staff verifies the order, stock availability, quantities and delivery details, then explicitly approves it before it becomes eligible for picking.
3. **Delivery interface:** recommend a separate restricted delivery-agent interface, not access to the full admin dashboard.
4. **Order hold:** define reasons, permissions, customer messaging, reservation behaviour, expiry and release rules before adding a hold state.
5. **Picking discrepancies:** decide which resolutions are allowed (re-pick, partial fulfillment, cancellation/refund, customer approval).
6. **Proof of delivery:** approve acceptable evidence and retention/privacy rules before implementation.

## 11. Definition of done

- Verified payment is the only route into paid-order processing.
- Staff queues accurately reflect authoritative order/payment/fulfillment/package/delivery states.
- Every operational transition is authorized, transactional where needed, idempotent and auditable.
- Warehouse quantities and package allocations reconcile to order quantities.
- Split packages and partial shipments are tracked independently.
- Delivery attempts and proof are recorded; failed delivery cannot appear completed.
- Customers receive accurate updates without internal notes or sensitive tokens leaking.
- Returns and refunds reuse existing lifecycle safeguards.
- Backend/frontend tests, lint, TypeScript and production builds pass; browser workflow is verified before release.


## 12. Frontend workflow preview milestone

The admin `/orders-and-picking` page now demonstrates the agreed review-first process using local sample data only:

- Paid orders enter **Paid to review** and are not eligible for picking until staff approves them.
- Approval releases an order to **Ready to pick**; the next actions guide staff through picking, packing, dispatch handover and delivery confirmation.
- Each selected order shows its current payment, order, fulfillment and delivery statuses separately, together with its next available action.
- Queue counts are derived from the sample orders and update as preview actions progress.
- Orders with unresolved delivery details are held in Exceptions and cannot be approved.
- All actions are local React state only. No backend API, database, Prisma schema or migration is connected or changed.
- Local lint, type-check and production build validation remain pending after pulling the branch.


### Phase 1 order-management preview additions

The static admin preview now also demonstrates the remaining Phase 1 controls:

- **Payment visibility:** provider, illustrative payment reference, amount and confirmation timestamp are shown separately from order and fulfillment statuses. These values are sample placeholders and do not represent a live Paystack verification.
- **Hold:** staff can place a sample order on hold only after entering a reason. Held orders appear in Exceptions and cannot proceed through the next workflow action.
- **Release:** staff can release a held sample order; it returns to the workflow stage it was at before the hold.
- **Internal notes:** staff can add notes to the selected sample order. Notes are labelled internal and appear in the order activity context; they are not customer messages.
- All payment details, holds, releases, notes and workflow actions remain in local React state and reset on refresh. No backend endpoint, persistence, schema or migration is involved.

This completes the Phase 1 **frontend preview scope** for payment visibility, review, hold/release, customer details and internal notes. It does not mean the production backend integration or live payment verification is complete.


## 13. Order operations at scale — frontend preview

The static admin preview has been extended to demonstrate the following operational concepts with sample records:

- **Workspace separation:** Active orders, completed history and cancelled orders are separate views. Delivered orders leave the active queue but remain available in completed history. The cancelled view is present for the future workflow; no cancelled sample record is currently seeded.
- **Queue discovery:** Search covers order number, customer name, email, phone and SKU. Sample filters support queue, assigned staff and sort order (newest, oldest, highest value).
- **Pagination:** The interface uses 25 records per page. The current six-record fixture does not demonstrate a 1,000-record dataset; pagination behaviour is wired to the filtered result count and can be exercised when more fixtures are added.
- **Ownership:** Each sample order has an assigned staff owner or Unassigned state. Staff assignment changes add an activity entry.
- **Review accountability:** The preview shows reviewed-by and approved-by fields and records the current demo operator on approval actions. Seeded staff identities and attributions are illustrative, not authenticated identities.
- **Correction path:** An order can be returned from Ready to pick to Awaiting review only before picking has started, with a required reason. Once picking is underway, the preview explains that a controlled warehouse reversal is required instead of silently rolling the order back.
- **Activity history:** Sample actions such as assignment, hold/release, notes, approval and correction add entries to the selected order's activity timeline.
- **Persistence boundary:** All of these behaviours remain local React state. Refresh resets the preview. Search, filtering, sorting and pagination operate only on the seeded sample orders; production-scale queries, immutable audit records, authenticated staff identity, permissions, durable order history and safe transactional reversals require backend implementation.

This is a workflow and interaction prototype, not a production-ready audit or order-management implementation.
