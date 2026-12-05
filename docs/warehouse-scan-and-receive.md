# Warehouse Scan and Receive — Product and Technical Design

**Status:** Design specification; implementation not yet approved  
**Target:** ClickClickBuy staff/admin dashboard and backend  
**Reference:** Four supplied screenshots of the Staff > Inventory > Scan and receive prototype

> This document separates behaviour visible in the supplied prototype from technical interpretation and proposed implementation. Screenshots demonstrate intended UI; they do not prove backend behaviour exists.

## 1. Purpose

The workflow supports warehouse staff receiving supplier deliveries. It connects:

1. Product identification by barcode.
2. Goods receiving against a purchase order.
3. Delivered, damaged and accepted quantity accounting.
4. Physical shelf/location allocation.
5. Inventory, movement, purchase-order and audit updates.

It must integrate with ClickClickBuy's existing catalogue, inventory, purchasing, staff identity, permissions, audit and notification architecture. It must not create a parallel inventory system or duplicate existing endpoints/models.

## 2. Scope

- Physical scanner keyboard input and manual barcode entry.
- Camera-based scanning, subject to browser/device support.
- Existing-product lookup and unknown-barcode handling.
- Warehouse and purchase-order context.
- Delivered, damaged and accepted quantities.
- Shelf/location selection.
- Unit cost and explicit unknown-cost handling.
- Server-authoritative stock preview.
- Atomic, idempotent receipt submission.
- Batch/movement traceability and quarantine handling.
- Receiving-session summary and receipt history.
- Permissions, auditability and automated tests.

The screenshots do not establish API routes, database models, scanner libraries, permissions, persistence, transaction boundaries or the destination of the “Full receiving” link. These must be verified in the codebase.

## 3. Prototype components and responsibilities

### 3.1 Staff navigation sidebar

The prototype shows Overview, Scan and receive, Orders and picking, Point of sale, Low stock, Locations, Adjust and write off, Transfers, Stock Tick, Movement history, Labels, Purchase orders, Suppliers, Products and stock, Categories, Option groups, Filters and Images.

**Purpose:** Navigation to staff operations. Preserve existing admin navigation, routes and permission-aware visibility. Numeric badges appear in the screenshots, but their exact meanings are not established.

### 3.2 Warehouse and staff session header

Visible elements include the selected warehouse (“Mabushi”), “Working in”, a shift-session countdown and “View storefront”.

**Purpose:** Show operating context and staff session. The selected warehouse must be validated server-side against the authenticated staff member's access. Preserve existing shift and storefront behaviour.

### 3.3 Barcode scanning panel

Visible elements: barcode input, Find button, scanner-ready indicator, demonstration shortcuts, Camera action and “Receiving against” purchase-order selector.

**Purpose:** Capture a barcode and identify the product to receive against a selected purchase order.

**Technical behaviour:**
- A typical USB/Bluetooth scanner types into the focused input like a keyboard, often followed by Enter. Support this without requiring a proprietary SDK.
- Manual entry remains available.
- Camera scanning may use a browser-compatible decoding library after checking existing dependencies and browser support.
- The backend resolves the barcode; the frontend does not decide product identity.
- Distinguish found, not-found and lookup-failure states.
- Repeated scans are valid identification actions. A scan alone must never increment stock.
- Prototype shortcuts are sample-data helpers, not production business functionality.

The screenshots show barcode 4006144041417, SKU CCB-00653 and an Oxford Recycled Spiral Notebook. These are prototype examples, not production seed-data requirements.

### 3.4 Product identification card

Visible elements include product image, SKU, barcode, product name, on-hand summary, Details action, dismiss control and “Existing product found” status.

**Purpose:** Let staff verify the identified product before receiving it. Display authoritative product/variant data returned by the backend. Verify the product/variant against the selected PO line. Reuse existing product-detail functionality. Dismissing the card must not affect persisted stock.

Unknown barcodes must remain available for a controlled product-create or product-match workflow. Do not silently create products or map unknown codes to arbitrary catalogue entries.

### 3.5 Stock equation / receiving preview

The prototype shows “Now at this warehouse”, “Receiving” and “After saving”.

The correct sellable-stock equation should be:

- Accepted quantity = delivered quantity − damaged quantity.
- Expected sellable stock = current sellable stock + accepted quantity.

Example: current sellable stock 15, delivered 20, damaged 3, accepted 17, expected sellable stock 32.

The prototype's simple equation must account for damaged goods. The preview is informational; the backend recalculates at submission time because stock may change after preview. Define precisely whether “Now at this warehouse” means physical, sellable or available stock, and use consistent labels/calculations.

### 3.6 Quantity and damaged inputs

The prototype presents Quantity and Damaged fields and “Straight to quarantine”.

**Recommended semantics:** Quantity is total delivered quantity; Damaged is the damaged subset. Accepted = delivered − damaged. Validate delivered > 0, damaged >= 0, damaged <= delivered, using integer quantities unless the product's unit rules require otherwise.

Accepted stock may enter sellable inventory. Damaged stock must be recorded separately and excluded from sellable availability. The screenshot suggests quarantine, but the lifecycle (inspection, repair, supplier return, write-off or release) must be reconciled with existing rules before new statuses/models are introduced.

### 3.7 Shelf selector

The prototype shows “C1 · Main floor” and values such as C1-A1, C1-A2, etc.

**Purpose:** Assign received stock to its physical storage location. Load active locations dynamically for the selected warehouse; never hardcode shelf options. Validate that the location belongs to the selected warehouse and is eligible. Confirm the naming convention from existing data. Enforce capacity only if capacity management already exists or is explicitly approved.

Splitting one receipt line across multiple shelves is a possible enhancement, not an assumed first-release requirement.

### 3.8 Unit cost and unknown-cost option

The prototype provides “Unit cost (naira)” and “Record cost as unknown”.

**Purpose:** Capture acquisition cost when available without blocking receipt when cost documentation is pending. Unknown cost must remain distinct from zero cost. Validate currency/precision and reconcile entered cost with PO cost and existing valuation rules. Confirm whether PO cost, staff entry, invoice or another policy is authoritative.

### 3.9 Receive confirmation

The orange action reads “Receive into stock against PO-0004”.

**Purpose:** Submit the receiving operation. The backend validates references and quantities, applies inventory changes atomically, creates required receipt/batch/movement/audit records, updates PO receiving progress and returns the committed result. Client-side pending-state protection is useful, but server-side idempotency is mandatory.

### 3.10 “This session” summary

The prototype shows a received counter and empty state.

**Purpose:** Summarise successful receiving activity in the current session. Define session semantics before implementation. Count successful committed receiving lines or another explicitly agreed metric, not raw barcode scans. Derive history from persisted receipts so refreshes and multiple devices remain consistent.

### 3.11 “How it stays safe” panel

The prototype communicates that accepted lines create a batch and movement, repeated scans do not add stock twice, the before/after equation supports checking, and unknown barcodes are retained during product creation/matching.

These statements must reflect actual backend guarantees. A scan is not a receipt; repeated receipt requests must be idempotent. Recalculate stock on the server. Preserve unknown codes during controlled matching.

The “Full receiving for PO-0004” destination is not established by the screenshots. Reuse an existing route if available; otherwise specify it separately.

## 4. End-to-end workflow

1. Staff opens Scan and receive.
2. Application establishes authenticated staff identity and active/selected warehouse.
3. Staff selects a receivable PO and confirms supplier context.
4. Staff scans or enters a barcode.
5. Backend resolves the barcode or returns not-found without losing the code.
6. For a found product, application verifies it belongs to the selected PO.
7. Staff enters delivered and damaged quantities.
8. Staff selects a valid shelf/location.
9. Staff enters unit cost or explicitly marks it unknown, under the agreed cost policy.
10. Application displays a stock preview.
11. Staff confirms receipt.
12. Backend revalidates and commits atomically.
13. Application displays the result and refreshes session summary, PO progress and stock preview.

## 5. Business rules and invariants

### Purchase orders
- Receipt references an existing, eligible PO.
- Product/variant matches an order line.
- Support partial receiving if consistent with existing purchasing rules.
- Reject over-receipt unless a documented, permissioned exception is approved.
- Update PO status and received quantities consistently.
- Closed, cancelled or otherwise ineligible orders cannot accept receipts.

### Inventory
- Only accepted quantity increases sellable stock.
- Damaged quantity is separately recorded and excluded from sellable availability.
- Receipt belongs to the correct warehouse.
- Shelf/location belongs to that warehouse.
- Warehouse totals and shelf-level allocations reconcile.
- Movements and receipt references are traceable.
- Existing reservations, checkout, cancellation and payment reconciliation remain correct.
- Cost updates follow existing valuation policy.

### Security and audit
- Use existing staff authentication.
- Enforce receiving/inventory permissions on the server.
- Verify staff access to the warehouse.
- Record actor, timestamp, warehouse, PO, receipt, quantities, cost state and location.
- Frontend visibility is not an authorization boundary.

### Reliability and concurrency
- Receipt, accepted stock, quarantine quantity, batch/movement records and PO progress commit or roll back together.
- Use appropriate database constraints, transaction isolation/locking and conditional updates.
- Use durable idempotency for receipt submissions.
- Concurrent receiving against the same PO line must not exceed remaining quantity.
- Failed transactions must not leave partial stock or PO updates.
- Repeated scans are allowed; stock changes only when a receipt is committed.

## 6. Proposed architecture

1. **Admin frontend:** barcode capture, product confirmation, receiving form, preview and session display.
2. **Backend API:** authentication, authorization, validation, product lookup, PO validation, receiving orchestration and audit.
3. **PostgreSQL:** durable receipt records, stock balances, movement/batch traceability, location allocations and PO progress.
4. **Existing domain services:** product catalogue, inventory, purchasing, staff identity/permissions, notifications and audit.

The frontend is not authoritative for stock arithmetic, PO remaining quantities, warehouse access, location ownership or idempotency.

## 7. Data model concepts to reconcile

These are conceptual requirements, not instructions to create every named model. Reuse or extend existing models wherever possible.

- **Warehouse:** physical operating location and staff access scope.
- **WarehouseLocation:** zones, shelves, bins or storage positions.
- **PurchaseOrder / PurchaseOrderItem:** supplier order, product/variant, ordered quantities, agreed cost and receiving progress.
- **GoodsReceipt / GoodsReceiptLine:** delivery receipt and product lines linked to PO, warehouse and receiving staff.
- **InventoryBatch:** traceability for stock received from a receipt line, including condition/status where appropriate.
- **InventoryLocationBalance:** product-variant quantity at a particular warehouse location.
- **Inventory / StockMovement:** existing aggregate stock and movement records, extended only as required.

Preferred conceptual model: maintain warehouse-level stock totals and shelf-level allocations that reconcile to those totals. Avoid a second independent inventory ledger. Preserve reservations while designing multi-warehouse stock sourcing.

Before schema changes, determine whether these structures exist elsewhere in the codebase, migrations, branches or PRs.

## 8. Illustrative API responsibilities

These paths are proposals, not claims that routes currently exist.

| Responsibility | Illustrative route |
|---|---|
| Barcode lookup | GET /inventory/barcodes/:code |
| Accessible warehouses | GET /warehouses |
| Warehouse locations | GET /warehouses/:id/locations |
| Receivable purchase orders | GET /purchasing/orders/receivable |
| Receiving preview | GET /purchasing/orders/:id/receiving-preview |
| Submit receipt | POST /inventory/receipts |
| Retrieve receipt | GET /inventory/receipts/:id |
| Receiving session | GET /inventory/receiving-sessions/:id |

The audit must identify and reuse existing routes where suitable. Do not add duplicate route families.

## 9. Implementation phases

### Phase 1 — Architecture audit
- Inspect current dev as source of truth.
- Reconcile relevant open/merged PRs and migrations.
- Map product variants, barcode support, inventory, movements, reservations, purchasing, warehouses, locations, staff permissions and audit.
- Identify exact APIs and tests.
- Produce a gap analysis before schema/code changes.

### Phase 2 — Backend foundation
- Add only missing receiving/location capabilities.
- Define PO receiving and over-receipt rules.
- Define damaged/quarantine lifecycle.
- Define cost and unknown-cost policy.
- Implement atomic/idempotent receipt processing and audit.

### Phase 3 — Barcode identification
- Support scanner keyboard input and manual entry.
- Add camera scanning if existing dependencies/device support justify it.
- Implement product lookup and unknown-code preservation.
- Validate product against selected PO line.

### Phase 4 — Receiving interface
- Warehouse and PO context.
- Product card and barcode states.
- Delivered/damaged inputs.
- Shelf selection.
- Cost and unknown-cost option.
- Server-authoritative preview.
- Confirmation and error states.

### Phase 5 — Session and history
- Persisted session summary.
- Receipt history and success/failure feedback.
- Full PO receiving view or reuse of existing equivalent.

### Phase 6 — Verification and rollout
- PostgreSQL integration tests.
- Frontend unit/component tests.
- Browser E2E tests.
- Permission, concurrency, idempotency and rollback tests.
- Existing regression suite and production builds.
- Focused PR to dev for local testing; do not merge before review and approval.

## 10. Required test scenarios

| Scenario | Expected result |
|---|---|
| Scan known barcode | Correct product/variant identified |
| Scan unknown barcode | Code retained; no automatic product creation |
| Receive 10, 0 damaged | 10 accepted units added |
| Receive 10, 2 damaged | 8 accepted; 2 quarantined |
| Damaged quantity exceeds delivered | Validation error |
| Zero/negative delivered quantity | Validation error |
| Product not on selected PO | Receipt rejected |
| Wrong/closed PO | Receipt rejected |
| Invalid shelf or shelf in another warehouse | Receipt rejected |
| PO over-receipt | Rejected unless explicit authorised exception |
| Unknown unit cost | Cost remains unknown under approved policy |
| Repeat barcode scan | No stock change from scan alone |
| Repeat same receipt submission | No duplicate receipt or movement |
| Concurrent receipt submissions | Consistent balances and PO progress |
| Staff lacks receiving permission | Access denied |
| Staff lacks warehouse access | Access denied |
| Failure during transaction | All receipt changes roll back |
| Partial PO delivery | Remaining quantity stays receivable |
| Existing checkout/reservation/cancellation | Existing behaviour remains correct |
| Shelf allocations | Sum reconciles to warehouse total |

## 11. Acceptance criteria

- Staff can identify products using supported barcode input.
- Unknown barcodes are retained safely.
- A valid receipt is recorded against the correct PO and warehouse.
- Delivered, damaged and accepted quantities are unambiguous.
- Damaged stock is not sellable.
- Accepted stock is allocated to a valid shelf/location.
- Unknown cost is not represented as zero.
- Receipt processing is atomic, idempotent and concurrency-safe.
- PO progress, inventory totals, shelf allocations and movements reconcile.
- Session data is persisted and auditable.
- Staff and warehouse permissions are enforced server-side.
- Relevant PostgreSQL, frontend and browser tests pass.
- Existing inventory, checkout, reservation, cancellation and payment tests remain green.

## 12. Decisions to confirm during audit

1. Is Quantity total delivered quantity, with Damaged as a subset? This document recommends that interpretation.
2. What is the approved damaged-goods quarantine lifecycle?
3. Can staff receive more than ordered, and which permission authorizes it?
4. What is the authoritative unit-cost source, and can staff override PO cost?
5. Does a receiving session have an explicit start/end lifecycle, or is it a view over receipts during a shift?
6. Can one receipt line be split across multiple shelves in the first release?
7. Does warehouse stock mean physical, sellable or available quantity?
8. What should the “Full receiving” action open?

## 13. Initial codebase observations — provisional, not a dev audit

An earlier inspection was performed on branch **fix/customer-email-verification-flow**, not dev. It found:

- Product and ProductVariant models, with SKU and optional costPrice.
- Inventory with quantity, reservedQuantity, quarantineQuantity and lowStockThreshold.
- StockMovement linked to Inventory.
- InventoryReservation linked to inventory and orders.
- An inventory service that creates inventory and expires stale reservations.
- Inventory creation and stale-reservation expiry routes protected by inventory.manage.

The inspected schema did not show a barcode field on ProductVariant, nor models named Warehouse, PurchaseOrder, GoodsReceipt, InventoryBatch or WarehouseLocation. These observations are limited to the inspected branch and files. They do not prove the structures are absent from dev or implemented elsewhere.

The next engineering action is a fresh dev architecture audit. Do not implement new schema/models/routes until that audit and migration/PR reconciliation are complete.

## 14. Delivery and source-of-truth workflow

- dev remains the integration source of truth.
- This document is a design specification, not authorization to implement every proposed model or endpoint.
- Review existing PRs and migrations before changing code.
- Implement in a focused feature branch based on current dev.
- Run relevant backend, PostgreSQL, frontend and browser tests.
- Open a reviewable PR targeting dev.
- Keep the PR available for local testing; do not merge until the user has reviewed and approved implementation and validation evidence.


## 15. Verified architecture audit — dev (5 December 2026)

**Audited ref:** dev  
**Audited commit:** 171f950fdeed873701aa947c61ae10546673fb07  
**Scope:** Git tree, Prisma schema/migration directory, inventory/product/staff route and service files, staff permission seed, selected PostgreSQL tests, admin frontend tree, and open PR metadata. This is a source inspection, not a local build or database execution.

### 15.1 What is present on dev

**Product catalogue**
- Product and ProductVariant models exist.
- ProductVariant has SKU, name, price and nullable costPrice.
- ProductVariant does not have a barcode field in the inspected dev schema.
- Product-variant cost updates exist and write an audit log when costPrice changes.

**Inventory**
- Inventory exists with one unique Inventory row per ProductVariant (productVariantId is unique).
- Inventory stores quantity, reservedQuantity, quarantineQuantity and lowStockThreshold.
- InventoryReservation links customer orders to Inventory and tracks reservation lifecycle.
- StockMovement exists with inventoryId, movement type, quantity, free-text reference/reason/notes and timestamp.
- StockMovementType includes RECEIVED, SOLD, RETURNED, DAMAGED, LOST and ADJUSTMENT.
- Inventory creation and reservation expiry are implemented.
- Stock movement creation and audited stock adjustments are implemented.
- Reservation availability checks subtract both reservedQuantity and quarantineQuantity.
- Existing reservation/finalization logic has transaction locks and consistency checks that must be preserved.

**Staff permissions**
- The permission seed includes inventory.read and inventory.manage.
- INVENTORY_MANAGER is seeded with inventory.read, inventory.manage, products.read, categories.read and orders.read.
- authorize(permission) resolves current staff roles/permissions on protected requests.
- The inspected staff schema has role assignments but no warehouse-membership/warehouse-access relation.
- There is no dedicated inventory.receive permission in the inspected seed list.

**Backend routes**
- Inventory creation and stale-reservation expiry are mounted under /api/v1/inventory.
- Stock movement routes are mounted under /api/v1/inventory/movements.
- Inventory creation, stock movement creation and adjustments use inventory.manage.
- Staff order read routes exist under /api/v1/staff/orders and use orders.read.
- No purchasing module or purchase-order route family appears in the dev source tree.
- No warehouse or warehouse-location module/route family appears in the dev source tree.

**Migrations**
- The dev migration directory includes the initial schema and a migration adding the inventory low-stock threshold.
- The inspected dev migration names contain no warehouse, warehouse-location, purchase-order, goods-receipt, barcode or inventory-batch migration.
- This agrees with the inspected schema/tree; do not treat absence of a matching migration name alone as proof about external systems or data.

**Admin frontend**
- The dev admin app currently has pages for the dashboard root, payments, products and users.
- The dev AppSidebar is still the generic Lama Dev starter navigation (Home, Inbox, Calendar, Search, Settings, Products, Users and Orders/Payments).
- The dev Navbar has Dashboard/theme/avatar controls and no Storefront item.
- No Scan and Receive page or inventory receiving frontend route appears in the dev admin tree.

### 15.2 Important behaviour in existing inventory services

- Generic stock movement creation processes RECEIVED and RETURNED by incrementing Inventory.quantity; SOLD, DAMAGED and LOST decrement Inventory.quantity with a quantity guard.
- The generic DAMAGED movement path does not increment Inventory.quarantineQuantity.
- Stock adjustment logic treats available quantity as quantity minus reservedQuantity minus quarantineQuantity, locks the Inventory row, creates an ADJUSTMENT movement and writes an actor-attributed audit record.
- The generic stock movement creation path creates a movement in a transaction, but its input does not carry a staff actor and the inspected service does not create the same actor-attributed audit record used by adjustStock.
- Inventory creation can initialize quantity directly, but it is not a purchase-order receipt workflow and does not create a receipt/batch/receiving audit trail.

**Design consequence:** Do not implement incoming damaged goods by simply calling the existing DAMAGED movement type. That path reduces existing inventory quantity; it does not represent newly delivered damaged units being placed into quarantine. The receiving transaction must define the correct accounting for accepted and damaged incoming quantities, and preserve the existing quarantine and reservation invariants.

### 15.3 Relevant open PR review

- **PR #79 — fix(auth): restore complete customer email verification flow** is open and draft, targeting dev. It includes changes to the admin AppSidebar and Navbar as part of its changed files. Its AppSidebar includes a Scan and receive navigation link, but the branch does not contain frontend/admin/src/app/scan-and-receive/page.tsx; the corresponding inventory page route was also not found. Treat the link as navigation only, not as an implemented receiving screen or backend integration.
- **PR #80** is this documentation PR.
- Other currently open PRs include work based on feature branches rather than dev. They are not part of the audited dev tree and should not be assumed integrated into this feature.

### 15.4 Confirmed gaps on dev

The current dev tree does not provide the complete receiving workflow shown in the prototype. Specifically, the audited tree has no:
- Barcode property/model or barcode lookup route.
- Warehouse model or warehouse access relationship.
- Warehouse shelf/location model or location balance.
- PurchaseOrder/PurchaseOrderItem model or purchasing module.
- GoodsReceipt/GoodsReceiptLine workflow.
- Receiving session model/API.
- Inventory batch model/API.
- Scan and Receive admin page.

Existing foundations that should be reused include ProductVariant, Inventory, InventoryReservation, StockMovement, stock adjustment, staff permission middleware, audit utilities, product costPrice and existing PostgreSQL concurrency/reservation tests.

### 15.5 Recommended implementation direction after audit

1. Agree the business decisions in Section 14 before schema design, especially damaged-goods semantics, PO over-receipt, unit-cost authority and warehouse stock definition.
2. Design multi-warehouse inventory without breaking the current one-inventory-per-variant assumptions in checkout and reservation code. InventoryReservation currently points to Inventory, so warehouse-aware reservation sourcing is a consequential architectural change.
3. Define a receipt as the authoritative source transaction; do not expose the generic stock-movement endpoint as a substitute for receipt orchestration.
4. Decide how accepted and quarantined incoming quantities affect Inventory.quantity and Inventory.quarantineQuantity, and how later quarantine disposition is recorded.
5. Ensure each committed receipt is linked to the staff actor, PO, warehouse, receipt line, movement and any batch/location allocation.
6. Add receiving-specific authorization and warehouse scope checks; do not rely only on a generic inventory.manage check if warehouse-level access is required.
7. Build a focused receiving API and UI only after the data model and compatibility strategy are agreed.
8. Add regression coverage for checkout, reservations, payment finalization, adjustments and stock movement concurrency before and after the schema transition.

No application code or database schema was changed as part of this audit.
