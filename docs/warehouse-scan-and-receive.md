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


## 16. Part F — My final recommendations (industry practice and practical first release)

This section turns the open decisions into recommended defaults for ClickClickBuy. These are recommendations informed by established warehouse-management and purchasing patterns, not claims that a single policy is mandatory for every retailer. Final accounting, supplier-contract and operational policies should be approved by the business before implementation.

### F.1 Damaged products — record the whole delivery, quarantine the damaged subset

**Recommendation: adopt this rule.** Quantity means the total physical quantity delivered. Damaged is a subset of Quantity. Accepted-good quantity is:

`acceptedGood = deliveredQuantity - damagedQuantity`

For example, if 20 units arrive and 3 are damaged, record 20 delivered, 3 damaged and 17 accepted-good. Do not count the 3 damaged units as sellable stock.

- Record the supplier, PO line, receipt, product, delivered quantity, damaged quantity, condition, staff member and timestamp.
- Put damaged goods into a non-pickable quarantine state/location. Do not make them available to checkout or reservations.
- Give quarantined quantities an explicit disposition lifecycle: pending inspection, release to stock, return to supplier, repair/rework, or scrap/write-off. Require an authorised actor and reason for each disposition.
- Keep the original receipt intact; disposition should create a traceable follow-up movement, not rewrite the original receipt.
- Where only part of a delivery needs inspection, keep the good quantity usable only after the applicable receiving checks; block the inspection quantity until it passes.

**Important for this codebase:** do not use the existing generic `DAMAGED` stock movement to represent newly delivered damaged goods. The audited implementation decrements existing Inventory.quantity for DAMAGED; incoming damaged goods require receipt-specific accounting and quarantine handling.

This matches common WMS quality-control patterns: goods can be registered at receiving, held from availability during inspection, and released or routed after inspection. See [Microsoft's product-receipt guidance](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/product-receipt-against-purchase-orders), [quality-management overview](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quality-management-processes) and [quarantine orders](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quarantine-orders).

### F.2 Over-receiving — block by default; allow only configured, approved exceptions

**Recommendation: do not allow unrestricted over-receiving.**

- Allow partial deliveries. Keep the PO line open for the outstanding quantity until it is completed, cancelled or closed under purchasing policy.
- Default permitted receipt quantity to the remaining open PO quantity.
- Support a configurable over-delivery tolerance at PO-line level (percentage and/or absolute quantity), with a default of zero until purchasing configures a tolerance.
- Within an explicitly configured tolerance, show the ordered, previously received, this receipt and cumulative received quantities. Record the variance.
- Above tolerance, block completion until an authorised purchasing/warehouse manager approves the exception or the PO is amended.
- Never silently increase the PO quantity, supplier liability or payable amount because extra units arrived. Record surplus separately and require a documented decision to accept, return or hold it.
- Enforce the cumulative quantity across concurrent receipts in the database transaction, not only in the UI.

ERP purchasing systems commonly support explicit under/over-delivery tolerances configured on purchasing records or PO lines; the tolerance is a control, not a blanket permission to accept any surplus. See [SAP's under/overdelivery tolerance guidance](https://help.sap.com/docs/SUPPORT_CONTENT/spmm/3362168122.html) and [SAP goods-receipt planning](https://help.sap.com/docs/PRODUCT_ID/91b21005dded4984bcccf4a69ae1300c/9763bd534f22b44ce10000000a174cb4.html).

### F.3 Unit cost — PO price is the receiving default; cost variances are controlled separately

**Recommendation: use the approved PO line price as the expected unit cost. Do not make ordinary warehouse receivers the authority for changing purchase prices.**

- Snapshot the PO line's agreed unit price and currency onto the receipt line at posting time so historical receipts remain explainable if the PO is later edited.
- The receiving screen should display the PO price as read-only by default.
- If the supplier paperwork shows a different price, capture the invoiced/observed price and variance separately; route it to purchasing/accounts payable for approval rather than silently overwriting the PO.
- If a genuine override is approved, require a dedicated permission, reason, actor, timestamp and before/after values.
- Unknown cost must be represented as unknown/null, never as zero. Preserve the PO's expected price even if the invoice is not yet available.
- Do not automatically overwrite ProductVariant.costPrice with a received PO price until the business has selected and documented its inventory valuation policy (for example, weighted average or FIFO) and the treatment of freight, duties, discounts and other landed costs.

This separates warehouse quantity confirmation from purchasing and accounting price control. The exact valuation method is a business/accounting decision and should not be inferred from the current nullable ProductVariant.costPrice field.

### F.4 Shelf allocation — separate receiving from putaway where practical

**Recommendation: model receiving and putaway as related but distinct operations.**

Established WMS workflows commonly register goods in a temporary receiving/staging location, verify the receipt, and then create putaway work to move good stock to storage and damaged/inspection stock to quarantine. This keeps unverified goods out of normal picking locations and supports splitting quantities across multiple storage locations. See [Microsoft's warehouse-management overview](https://learn.microsoft.com/en-us/dynamics365/supply-chain/warehousing/warehouse-management-overview) and [Putaway WMS receiving-location guidance](https://putaway.eu/documentation/user-guides/warehouse/locations/receiving/).

**Practical first release for ClickClickBuy:**
- Require a warehouse receiving/staging location as the initial destination for a receipt.
- After the receipt is posted and any required checks are complete, let staff put away accepted-good quantities to one or more active storage shelves.
- Route damaged/inspection quantities to a designated quarantine location, never a pickable shelf.
- Design the allocation records so one receipt line can later be split across multiple locations without changing the receipt history.
- If a full putaway workflow is too large for the first release, allow one storage destination per receipt line as a temporary MVP limitation, but document it and do not design the schema around a permanent one-line/one-shelf assumption.

This is a more robust long-term model than mixing supplier receipt, inspection and permanent shelf placement into one irreversible action. The UI can still keep the process simple: receive first, then show a clear “Put away” task.

### F.5 Barcode identification — support standard identifiers and multiple codes safely

- Treat a barcode as an identifier used to look up a product/variant, not as proof that the product belongs to the selected PO.
- Store barcode values as normalized strings, preserving leading zeroes; do not parse them as integers.
- Support multiple barcode identifiers/aliases for a variant where needed, with uniqueness and validation rules. Model packaging levels deliberately: an individual unit and a case/multipack may have different GTINs and quantities.
- Start with common retail EAN-13 and UPC-A inputs; consider ITF-14 and GS1-128/2D identifiers when supplier cartons, lots, expiry dates or serial data require them.
- Validate supported formats/check digits where applicable, but always resolve the identifier against the catalogue database.
- Unknown barcodes should be retained as unresolved scan events or draft matching candidates; never create a product or receive stock automatically from an unknown code.
- A successful scan only selects/identifies an item. It must not post inventory.

GS1 describes GTIN as a trade-item identifier and notes that EAN-13/UPC-A are widely used for retail trade-item identification, while ITF-14 is used for cases and logistics and GS1-128/2D symbols can carry additional attributes. See [GS1 GTIN overview](https://support.gs1.org/support/solutions/articles/43000734404-what-is-the-global-trade-item-number-gtin-) and [GS1 barcode types](https://support.gs1.org/support/solutions/articles/43000734104-which-barcodes-are-used-to-represent-gtins-).

### F.6 Receipt integrity, audit and operational controls

- Make the posted Goods Receipt the durable business document. A barcode scan, editable receiving draft or session counter is not a posted receipt.
- Give each receipt a unique reference and each submission a durable idempotency key. Retrying a network request must return the original result, not create a second receipt.
- Store receipt lines with ordered quantity, previously received quantity, current delivered quantity, accepted quantity, damaged/quarantined quantity, unit of measure, PO price snapshot, cost-unknown state, warehouse, source/destination locations and actor.
- Record immutable movement history with before/after quantities and links to receipt, PO, line, batch/lot/serial where relevant, and putaway transfer.
- Use server-side permission checks and warehouse access checks for every read and write. Separate receiving, approving over-receipts, changing cost, releasing quarantine and adjusting stock permissions where the role model supports it.
- Require reason codes and audit records for corrections after posting. Prefer compensating movements/adjustments over editing posted receipt history.
- Lock or conditionally update PO lines and inventory in a transaction so concurrent receipts cannot exceed approved quantities or create inconsistent balances.
- Keep receiving stock unavailable to picking/checkout until its status and location make it eligible.
- Track units of measure explicitly. Convert supplier pack/case quantities to the stock-keeping unit using configured conversion factors; do not assume every scanned barcode represents one sellable unit.
- Add lot/expiry capture for products that require it and serial-number capture for products configured as serialized. Do not force these fields for every ordinary product.

### F.7 Recommended delivery scope

**Release 1 — safe, usable receiving**
1. Barcode lookup and manual fallback.
2. Select warehouse and eligible PO.
3. Receive partial quantities against PO lines.
4. Record accepted and damaged quantities separately.
5. Post to a receiving/staging location; quarantine damaged goods.
6. Use PO unit cost as read-only default and represent unknown cost explicitly.
7. Enforce zero-default over-receipt tolerance, with a controlled approval path if required.
8. Post an idempotent, auditable goods receipt and update PO progress atomically.
9. Basic putaway from staging to one or more shelf locations, or a clearly documented one-destination-per-line MVP if putaway splitting is deferred.
10. PostgreSQL integration tests for permissions, partial receipts, damage/quarantine, concurrency, retries, rollback and checkout/reservation regression.

**Release 2 — warehouse efficiency and deeper traceability**
- Suggested putaway rules and location capacity.
- Multi-shelf allocation and handling units (cartons/pallets).
- Supplier advance shipment notices, where suppliers can provide them.
- Lot/expiry and serial tracking for applicable products.
- Barcode labels for internal shelf/bin locations.
- Quality-inspection sampling and quarantine disposition workflow.
- Supplier delivery performance and receipt variance reporting.

### F.8 Final decision summary

| Decision | Recommended default |
|---|---|
| Damaged quantity | Subset of delivered; quarantined and non-sellable |
| Over-receiving | Block by default; configurable PO-line tolerance and approval |
| Unit cost | PO price snapshot; controlled variance approval; unknown stays null |
| Shelf allocation | Receive to staging; put away afterward; support split allocations in the model |
| Barcode | Multiple normalized identifiers where needed; scan never posts stock |
| Receipt posting | Durable, atomic, idempotent, staff-attributed document |
| Inventory availability | Only released, eligible good stock can be reserved or picked |

### F.9 Industry references

- [Microsoft — Product receipt against purchase orders](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/product-receipt-against-purchase-orders)
- [Microsoft — Quality and nonconformance management](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quality-management-processes)
- [Microsoft — Warehouse management overview](https://learn.microsoft.com/en-us/dynamics365/supply-chain/warehousing/warehouse-management-overview)
- [SAP — Under and overdelivery tolerances](https://help.sap.com/docs/SUPPORT_CONTENT/spmm/3362168122.html)
- [GS1 — GTIN overview](https://support.gs1.org/support/solutions/articles/43000734404-what-is-the-global-trade-item-number-gtin-)
- [GS1 — Barcode types for GTINs](https://support.gs1.org/support/solutions/articles/43000734104-which-barcodes-are-used-to-represent-gtins-)
- [Putaway WMS — Receiving locations](https://putaway.eu/documentation/user-guides/warehouse/locations/receiving/)


## 17. Part G — Goods inspection, putaway and inventory integration

### 17.1 Required end-to-end lifecycle

The operational workflow is one connected chain:

1. Purchase order is issued.
2. Goods receipt records the physical delivery against the PO.
3. Received units remain in a non-sellable receiving/staging state until required inspection is complete.
4. Goods inspection records inspected, accepted and rejected quantities, with reasons for rejected units.
5. Only accepted, inspection-cleared quantities become eligible for putaway.
6. Putaway moves eligible quantities from staging to one or more active storage locations.
7. The existing aggregate Inventory record is updated exactly once when the quantity reaches the approved sellable-stock point.
8. Every transition is linked to the source receipt/line, PO/line, inspection, putaway task/movement, actor and timestamp.

Goods Receipt, Goods Inspection, Putaway and Inventory must not be separate, disconnected ledgers or screens. Each screen must read and update the same persisted business records through server-side APIs.

### 17.2 Critical inventory compatibility rule

The current implementation branch has one aggregate Inventory row per ProductVariant. Checkout and InventoryReservation use that row; it is the existing source of truth for sellable stock and must remain so during this release.

The receiving implementation currently increments Inventory.quantity by deliveredQuantity and increments quarantineQuantity by damagedQuantity. This means non-damaged goods can become available to checkout before the separate Goods Inspection and Putaway workflow has cleared them. That lifecycle must be corrected before enabling production use of inspection/putaway.

**Required target semantics:**
- Inventory.quantity represents stock released into the sellable inventory pool; it must not include stock merely received or awaiting inspection/putaway.
- Inventory.quarantineQuantity represents quarantined/rejected/damaged units only; do not overload it to represent ordinary staging stock.
- Received-but-not-inspected units are tracked in receipt/staging workflow records, not exposed as sellable Inventory.quantity.
- Inspection accepted quantity is the only quantity eligible to create normal putaway work.
- Rejected quantity remains non-sellable and follows a separately authorised disposition process (quarantine, supplier return, repair or write-off).
- Completing putaway updates the existing aggregate Inventory.quantity once, and creates the corresponding stock movement/audit record in the same database transaction.
- A retry, duplicate confirmation or concurrent putaway cannot add the same units twice.
- Existing reservations and checkout continue to read the aggregate Inventory row; no parallel checkout inventory ledger is introduced.

Before changing receipt accounting, inspect and test all existing consumers of Inventory.quantity and quarantineQuantity, including checkout, reservation, stock adjustment, return/restock, payment finalisation and stock movement flows. Preserve their existing invariants.

### 17.3 Warehouse location model

Introduce warehouse and location records only where the current schema does not already provide equivalent structures.

A location must be hierarchical or otherwise structured enough to represent warehouse, zone, rack, shelf and bin. It must have:
- a stable identifier and human-readable code;
- a location type such as RECEIVING, STORAGE or QUARANTINE;
- an active/disabled state;
- a parent/warehouse relationship that prevents cross-warehouse assignment;
- explicit eligibility rules so rejected goods cannot be placed in ordinary pickable storage.

The first release does not require capacity optimisation, directed putaway rules or a separate inventory ledger per bin. However, the movement records must support splitting one receipt line across multiple destination locations without rewriting receipt history.

### 17.4 Inspection records and transitions

Inspection is a persisted business operation, not a client-side preview.

For each receipt line, record cumulative inspected, accepted and rejected quantities. Enforce:
- inspected quantity is positive and cannot exceed the uninspected delivered quantity;
- accepted + rejected equals the quantity inspected in that operation;
- accepted/rejected totals cannot exceed delivered quantity across repeated partial inspections;
- rejected quantity requires a reason;
- inspection records identify the inspector, timestamp, receipt line and outcome;
- only accepted, cleared quantity can be put away;
- partial inspection is supported;
- a receipt line can remain awaiting inspection while other lines progress.

A frontend chart or status summary must be derived from persisted inspection records and selected date range, not fixture constants.

### 17.5 Putaway tasks and movements

Create putaway work from inspection-cleared accepted quantities. A task should identify the receipt line, product variant, warehouse, eligible source/staging location, quantity eligible, quantity already moved, remaining quantity and status.

Putaway confirmation must:
1. authenticate the staff actor and check the relevant permission and warehouse scope;
2. lock the task/receipt line and relevant aggregate inventory row;
3. validate the destination is active, belongs to the same warehouse and is an eligible storage location;
4. validate the moved quantity is a positive integer and no greater than the task's remaining eligible quantity;
5. create an immutable movement from staging to the destination;
6. update task progress and status;
7. increment existing aggregate Inventory.quantity only for newly completed, sellable putaway quantity;
8. create a positive RECEIVED stock movement with a reference to the receipt/putaway operation;
9. create an audit record;
10. commit all changes atomically.

Support partial completion and multiple destination locations. Idempotency keys must make repeated submissions safe. Never let UI-only disabling be the duplicate-prevention mechanism.

### 17.6 Permissions and audit

Use existing staff authentication and authorization middleware. Add narrowly scoped permissions for inspection and putaway only if equivalent permissions do not exist. Enforce permissions on every API route, not only by hiding UI actions.

Record actor, timestamp, source and destination locations, quantities, receipt/PO references, inspection outcome and reason. Corrections after posting must use auditable compensating actions rather than editing immutable history.

### 17.7 Frontend and reporting requirements

The admin screens should present:
- Goods Receipt History from persisted receipt data;
- Goods Inspection queues and history from persisted inspection data;
- Putaway queue, assignment and completion from persisted putaway tasks/movements;
- inventory quantities from the existing inventory API/model;
- trends and status breakdowns aggregated from persisted events within the selected date range.

Do not ship demonstration fixtures as if they were operational records. A local-only preview may be used during design, but it must be clearly separated from production API data and removed or replaced when the API integration is delivered.

The Putaway screen should show items cleared for putaway, outstanding quantities, destination assignment, partial movement progress, completed movements and movement history. It should preserve the existing ClickClickBuy admin shell and visual language.

### 17.8 Required integration tests

- Receiving a delivery does not increase sellable Inventory.quantity before inspection and putaway.
- Damaged/rejected quantities never become sellable stock.
- Partial inspection creates putaway eligibility only for accepted units.
- Repeated inspections cannot exceed delivered quantity.
- Putaway cannot exceed inspection-cleared accepted quantity.
- Destination must be active, storage-eligible and in the correct warehouse.
- Partial putaway across multiple locations reconciles to the source receipt line.
- Aggregate Inventory.quantity increases exactly once for completed putaway quantity.
- Stock movement, location movement, task progress and audit record commit or roll back together.
- Duplicate idempotency key does not duplicate movement or stock.
- Concurrent putaway confirmations cannot exceed remaining eligible quantity.
- Existing checkout, reservations, stock adjustment, returns/restocking and payment inventory reconciliation remain correct.
- Unauthorized staff and staff without warehouse access are denied.
- Reporting totals and trend buckets are derived from persisted events and respect date filters.

### 17.9 Implementation sequence

1. Audit all existing inventory quantity/quarantine consumers and confirm the safe stock lifecycle transition.
2. Add persisted inspection records and warehouse/location primitives, reusing existing equivalents if found.
3. Change receiving so receipt posting records physical receipt/staging but does not expose uninspected units as sellable stock.
4. Implement partial inspection and rejection/quarantine disposition accounting.
5. Implement putaway tasks and atomic, idempotent movements into active storage locations.
6. Update aggregate Inventory.quantity and stock movements only at the approved sellable-stock transition.
7. Connect the Goods Receipt History, Goods Inspection and Putaway admin screens to these APIs.
8. Add PostgreSQL regression and concurrency tests before rollout.

This sequence is mandatory: do not implement putaway as a UI-only location selector or simply increment inventory on top of the current receiving behaviour, because that would risk double-counting and premature stock availability.
