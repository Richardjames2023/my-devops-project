# Supplier invoice accounting treatment

## Current system boundary

Supplier invoices are reconciled against purchase-order lines and cumulative goods-receipt quantities. Invoice lines preserve the purchase-order cost snapshot and record invoiced quantity, invoiced unit cost, quantity variance, and cost variance.

The invoice lifecycle has three meaningful outcomes:

- `DRAFT`: recorded and reconciled, but not approved as a payable.
- `VARIANCE`: reconciliation found a quantity or cost variance requiring an explicit review decision.
- `APPROVED`: accepted supplier liability for accounts-payable reporting.
- `REJECTED`: excluded from payable totals and from cumulative billed-quantity calculations.

Approval records the business decision. It does **not** mark the invoice as paid.

## Cost and inventory treatment

Purchase-order line costs are historical procurement snapshots. An invoice variance must not silently rewrite the purchase order or retroactively change the cost attached to goods already received.

The current application records and exposes invoice variances for review. It does not yet post general-ledger journals, settle supplier payments, calculate realized foreign-exchange differences, or revalue inventory.

Until an accounting ledger is implemented:

1. An approved invoice records an accepted supplier payable amount.
2. The current schema has no supplier-payment or settlement ledger, so it cannot reliably calculate unpaid balances after partial payments. Do not present invoice approval as payment or as a settled balance.
3. When payable reporting is introduced, it must include approved invoices only and subtract separately recorded, allocated settlements; rejected and unapproved invoices must be excluded.
4. A variance approval is an explicit acceptance of the invoiced amount, not an automatic inventory-cost adjustment.
5. Payment must be represented by a separate payment/settlement record. Approval alone must never imply payment.

## Future ledger integration requirements

When an accounting ledger is introduced, posting must be an explicit, idempotent operation linked to the approved supplier invoice. It must preserve the invoice and PO snapshots, support partial settlements, retain an immutable audit trail, and prevent duplicate journal entries. Inventory valuation adjustments, landed costs, tax, and foreign-exchange treatment require separate accounting policy and must not be inferred from the invoice approval action.
