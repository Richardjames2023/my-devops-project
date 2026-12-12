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

### Phase 2 — Warehouse operations (frontend preview implemented)

1. **Implemented on GitHub:** add a dedicated Warehouse fulfilment workspace, separate from inbound goods receiving and inspection.
2. **Implemented on GitHub:** provide ready-to-pick, picking, picked, packing and packed queues with order search and staff assignment.
3. **Implemented on GitHub:** demonstrate per-order-line pick quantity confirmation and discrepancy capture for missing, damaged, wrong-item and variant-mismatch cases.
4. **Implemented on GitHub:** require a discrepancy resolution before pick completion. Re-pick must reach the ordered quantity; approved partial fulfilment and cancelled-line outcomes may proceed with the reconciled picked quantity.
5. **Implemented on GitHub:** support multiple packages per order and quantity allocation across packages, constrained by the picked and not-yet-allocated quantities.
6. **Implemented on GitHub:** provide package packing checks for item/quantity verification, condition, seal and delivery address.
7. **Implemented on GitHub:** provide printable packing-slip and package-label previews. Carrier/tracking barcode assignment remains a dispatch-stage dependency.
8. **Preview only:** all actions use local sample state. No API calls, backend writes, Prisma changes or migrations were introduced.

#### Verified backend boundary for Phase 2

- Existing fulfillment APIs can list confirmed orders without fulfillment, create a fulfillment, allocate package quantities and move packages through PENDING → PACKING → PACKED → HANDED_TO_COURIER.
- Package allocation is transactional and prevents allocations exceeding ordered quantities.
- There is not yet a durable pick-confirmation record or discrepancy-resolution workflow in the audited fulfillment module.
- Packing verification checklist data and packing-slip/label generation are not persisted or exposed by the current fulfillment endpoints.
- Before live integration, define the durable pick/discrepancy model, staff attribution and permitted partial/cancelled-line outcomes; add tests and endpoints only after those rules are approved.
- Reuse the existing fulfillment and package APIs rather than creating duplicate package-allocation endpoints.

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


## 14. Hybrid delivery operating model — architecture decision

**Decision confirmed:** ClickClickBuy will use a hybrid delivery model: internal ClickClickBuy delivery staff in locations we serve directly, and external courier companies in locations or circumstances where a partner is more suitable.

### Unified control tower

The admin shipping and delivery workspace is the central operational view for both channels. It must not imply that external courier personnel are ClickClickBuy employees or that external vehicles provide live GPS when they do not.

- **Internal channel:** assign an active staff account with the `DELIVERY_AGENT` role; the agent uses a restricted delivery workspace and reports pickup, progress, delivery outcome and (with permission) location.
- **External channel:** select a configured courier provider, create/confirm a partner shipment through an approved integration or controlled manual process, persist the partner reference, and synchronize partner tracking events.
- **Shared lifecycle:** both channels map to the existing internal delivery statuses. Provider-specific statuses are retained as source events and mapped into the common lifecycle; unmapped/unknown events must be visible for review rather than silently changing delivery state.
- **Package-level tracking:** each package remains its own delivery task, supporting split shipments and different delivery channels for packages belonging to one order.

### Dispatch decision and controls

The first release is staff-controlled. The dispatcher chooses internal or external delivery after reviewing destination coverage, agent/provider availability, service promise and known cost. The interface may explain available options, but it must not claim automated route/cost optimization until reliable coverage, capacity, pricing and ETA data exist.

- Internal assignment must validate an active delivery agent and preserve the existing authorization boundary.
- External provider selection must use a configured provider registry, supported service/coverage and an auditable booking/reference result. A provider name typed into a free-form field is not a production integration.
- Confirming handover must update package and delivery state consistently and idempotently.
- Reassignment, provider changes and cancellation after booking require explicit permission and audit history.

### Dashboard architecture

1. KPI summary: ready for dispatch, in progress, delivered, delayed/failed.
2. Live operations map: internal agent positions only when location permission and fresh location data exist; external courier locations only when supplied by that provider. Show last-updated time and stale/unavailable states.
3. Staff and courier capacity: internal agent availability/workload separately from provider service/coverage/capacity information.
4. Exceptions: failed attempts, overdue shipments, stale tracking, provider synchronization errors and unassigned packages.
5. Shipment table: server-side search, filters, sorting and pagination for order/package, tracking reference, destination, channel, agent/provider, status and ETA.
6. Shipment detail: package/order context, assignment/booking, tracking event history, attempts, evidence, staff actions and audit trail.

### Backend gaps and implementation boundaries

The existing `Delivery` model already stores package relation, provider, external reference, status, timestamps and optional assigned staff account. Existing services support internal staff assignment, assigned-agent task listing, delivery status updates, delivery attempts and customer/guest tracking. The `Package` model stores the tracking number. These are foundations to extend, not reasons to create a parallel delivery lifecycle.

Before live hybrid dispatch, add or explicitly design:

- A typed delivery channel (internal/external) and a configured courier-provider/service registry with coverage and capability metadata.
- Provider booking/cancellation adapters, idempotency keys and secure credential handling; manual booking must be explicitly marked as such.
- Durable, deduplicated tracking event history with raw provider event, normalized status, event time, received time and source.
- Paginated admin dispatch query and aggregate metrics with server-side filters, sorting and stable cursor/page pagination.
- ETA/delivery-window data and an overdue policy.
- Internal-agent location ingestion and retention controls; do not infer or fabricate GPS positions.
- Dedicated proof-of-delivery evidence records and secure private object storage, access control, audit and retention policy.
- Dispatch/assignment/reassignment audit records and role-specific permissions.
- Provider webhook authentication, signature verification, replay protection, retry handling and reconciliation for missed events.

### Backend foundation implementation milestone

The first hybrid-delivery backend foundation has been added on the feature branch:

- `Delivery.channel` now distinguishes `INTERNAL` and `EXTERNAL` while preserving the existing delivery status lifecycle.
- `CourierProvider` stores provider code, display name, active state, coverage-area labels and declared webhook/live-tracking capabilities. It deliberately does not store API credentials.
- `DeliveryTrackingEvent` stores source, raw provider/agent status, optional normalized status, event/receipt timestamps, optional location/payload and deduplication identifiers.
- Staff assignment is rejected for external-channel deliveries.
- Tracking updates can select a channel and active registered provider; internal channel selection clears provider association.
- Customer tracking responses include a minimal tracking-event history (source, raw status, normalized status and event time).
- Authenticated provider-registry and tracking-event endpoints are mounted under `/api/v1/deliveries`.

These endpoints are an authenticated foundation, not a live courier integration. Provider webhooks are not exposed publicly yet: signature verification, provider-specific adapters, replay protection, retries and reconciliation must be implemented before accepting external provider callbacks. No credentials or API keys are stored by this change.

### Implementation sequence

- **Preview redesign:** replace the basic dispatch list with a logistics control-tower layout using clearly labelled sample data. Show both internal and external channels, a shipment overview, staff/provider panels, and an illustrative map area. Do not represent fixture locations, ETAs, fleet capacity or courier tracking as live facts.
- **Backend foundation:** extend current delivery records and add provider configuration, tracking events, dispatch query/metrics, audit and secure proof-of-delivery storage after schema/API review.
- **Internal delivery workspace:** restricted assigned-task experience and location reporting.
- **Courier integrations:** implement one provider at a time against documented API/webhook contracts.
- **Live operations:** map, ETA, alerts and performance analytics after data quality and privacy controls are in place.

### Explicitly deferred

Automatic courier selection, dynamic rate comparison, route optimization, external courier live GPS, and automated booking are not part of the initial preview. They require real provider coverage, pricing, capacity and integration contracts.

### Phase 3 — Shipping and delivery (frontend preview implemented)

A new admin route `/dispatch-delivery` is linked in the Operations sidebar. It demonstrates the shipping and delivery workflow using local sample data only.

- **Dispatch queue:** separate package-level delivery tasks with filters for ready for dispatch, assigned, in transit, out for delivery, delivered and failed; search by order, tracking reference, customer, area and agent.
- **Delivery staff assignment:** assign an internal delivery agent and choose an illustrative delivery method. Dispatch cannot be confirmed while the task is unassigned.
- **Task progression:** demonstrate dispatch confirmation, pickup, in-transit and out-for-delivery transitions with activity entries.
- **Tracking information:** each sample package has an illustrative tracking reference and a chronological event history. No carrier API, live map or customer tracking page is connected.
- **Proof of delivery:** require a recipient name and evidence reference before marking a task delivered. The preview stores a typed reference only; it does not capture, upload or securely retain photographs, signatures, GPS or identity evidence.
- **Failed delivery:** record a structured failure reason, increment the attempt count and capture a proposed reschedule date. A failed task can be rescheduled back into the assigned workflow.
- **Delivery detail modal:** inspect address, customer contact, package, tracking reference, assigned agent, proof/failure outcome and event history without leaving the queue.
- Each package is represented as its own delivery task so split shipments can be tracked independently.
- All sample data and actions are local React state and reset on refresh. No delivery API, database, Prisma schema, migration, courier integration or customer notification is connected.

#### Backend and policy boundary before live integration

- Reuse the existing delivery assignment, agent task-list, delivery status update and delivery-attempt capabilities; do not create duplicate delivery lifecycle APIs without auditing their exact contracts.
- Confirm that dispatch handover updates the existing package and delivery records consistently and transactionally.
- Confirm permitted status transitions and authorization for each role; delivery agents should only access tasks assigned to them.
- Define proof-of-delivery requirements, secure evidence storage, access controls, retention and customer privacy before accepting photos, signatures or location data.
- Define failed-attempt limits, rescheduling authority, customer notification, delivery-fee handling and return-to-sender rules.
- Tracking references shown in the preview are not carrier-generated tracking numbers. External courier integrations require explicit provider contracts and status mapping.
- Server-side filtering and pagination are required for large dispatch queues; the preview currently uses a small local fixture.

### Phase 2 frontend preview milestone

The new admin route `/warehouse-fulfillment` is linked from the Operations sidebar. It is intentionally distinct from the existing inbound `/warehouse-workflow` (goods receiving, inspection and putaway) page.

- The warehouse queue demonstrates order selection, search, queue filtering and staff assignment.
- Pick quantities are captured per order line; discrepancies require a recorded type, quantity, explanation and explicit resolution before completion.
- Packages can be split across multiple parcels. The preview prevents allocating more than the picked, unallocated quantity for each order line.
- Each package has a packing checklist. A package cannot be marked Packed until all checks are complete.
- Packing slips and package labels render print-ready previews. The label does not invent a courier or tracking barcode; those details are assigned during dispatch.
- All data and actions are local sample state and reset on refresh. The workspace is not connected to live orders, inventory, users, package records or printers.
- The picking workspace includes a scan-entry station that matches an entered SKU against the selected order, increments the picked quantity, records a scan activity entry and identifies the next unpicked item/location. The preview explicitly distinguishes an order number from a product SKU. This is a keyboard-wedge/manual-entry preview; physical scanner hardware and product barcode mappings are not connected.
- Added an order-details modal accessible from each queue row, with customer/address, item/variant/SKU, picked quantities, discrepancies, packages and activity. Staff can open the selected order in the main workspace without losing their queue context.
- Added client-side queue pagination with 10/25/50/100 rows per page, result counts and previous/next controls. This proves the interaction with the sample records only. Production handling of 1,000+ orders must use backend filtering, sorting and server-side pagination (cursor or page-based), not download all orders to the browser.
- Fixed the discrepancy Select menu stacking order so its options render above the modal.
- Sample pick lines show illustrative warehouse aisle/shelf/bin locations. These are preview values, not verified inventory locations.
- Added All tasks, My tasks and Unassigned views, direct quantity entry, and stronger branded Radix Select trigger styling.
- Local lint, TypeScript, production build and browser validation remain pending.
