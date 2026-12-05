"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Info,
  Package,
  PackageCheck,
  Search,
  ScanLine,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";

type PurchaseOrderLine = {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  ordered: number;
  previouslyReceived: number;
  unitCost: number;
};

type PurchaseOrder = {
  id: string;
  supplier: string;
  reference: string;
  status: "Open" | "Partially received";
  expectedDate: string;
  lines: PurchaseOrderLine[];
};

const DEMO_ORDERS: PurchaseOrder[] = [
  {
    id: "po-1048",
    supplier: "TechSource Distributors",
    reference: "PO-2026-1048",
    status: "Partially received",
    expectedDate: "05 Dec 2026",
    lines: [
      { id: "line-1", name: "Wireless Noise-Cancelling Headphones", sku: "AUD-HDP-001", barcode: "8901234567890", ordered: 40, previouslyReceived: 12, unitCost: 48500 },
      { id: "line-2", name: "USB-C Fast Charger 45W", sku: "ACC-CHG-045", barcode: "8901234567891", ordered: 60, previouslyReceived: 0, unitCost: 12800 },
      { id: "line-3", name: "Braided USB-C Cable 2m", sku: "ACC-CBL-2M", barcode: "8901234567892", ordered: 100, previouslyReceived: 0, unitCost: 4200 },
    ],
  },
  {
    id: "po-1052",
    supplier: "Nova Mobile Supplies",
    reference: "PO-2026-1052",
    status: "Open",
    expectedDate: "08 Dec 2026",
    lines: [
      { id: "line-4", name: "Portable Bluetooth Speaker", sku: "AUD-SPK-020", barcode: "8901234567900", ordered: 25, previouslyReceived: 0, unitCost: 36500 },
      { id: "line-5", name: "20,000mAh Power Bank", sku: "PWR-PBK-20K", barcode: "8901234567901", ordered: 35, previouslyReceived: 0, unitCost: 29800 },
    ],
  },
];

const formatNaira = (amount: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(amount);

export default function ScanAndReceivePage() {
  const [orders] = useState(DEMO_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState(DEMO_ORDERS[0].id);
  const [selectedLineId, setSelectedLineId] = useState(DEMO_ORDERS[0].lines[0].id);
  const [barcode, setBarcode] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [delivered, setDelivered] = useState("10");
  const [accepted, setAccepted] = useState("9");
  const [damaged, setDamaged] = useState("1");
  const [damageReason, setDamageReason] = useState("Packaging damaged on arrival");
  const [showPreview, setShowPreview] = useState(false);
  const [previewConfirmed, setPreviewConfirmed] = useState(false);

  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? orders[0];
  const selectedLine = selectedOrder.lines.find((line) => line.id === selectedLineId) ?? selectedOrder.lines[0];
  const deliveredQty = Math.max(0, Number(delivered) || 0);
  const acceptedQty = Math.max(0, Number(accepted) || 0);
  const damagedQty = Math.max(0, Number(damaged) || 0);
  const remaining = selectedLine.ordered - selectedLine.previouslyReceived;
  const quantityIsValid = deliveredQty > 0 && acceptedQty + damagedQty === deliveredQty;
  const damageIsValid = damagedQty === 0 || damageReason.trim().length >= 5;
  const overReceipt = deliveredQty > remaining;
  const canPreview = quantityIsValid && damageIsValid && !overReceipt;

  const orderProgress = useMemo(
    () => selectedOrder.lines.reduce((sum, line) => sum + line.previouslyReceived, 0) /
      selectedOrder.lines.reduce((sum, line) => sum + line.ordered, 0),
    [selectedOrder],
  );

  const chooseOrder = (id: string) => {
    const order = orders.find((item) => item.id === id);
    if (!order) return;
    setSelectedOrderId(id);
    setSelectedLineId(order.lines[0].id);
    setScanMessage("");
    setPreviewConfirmed(false);
  };

  const chooseLine = (line: PurchaseOrderLine) => {
    setSelectedLineId(line.id);
    setDelivered("1");
    setAccepted("1");
    setDamaged("0");
    setDamageReason("");
    setBarcode(line.barcode);
    setScanMessage(`Matched ${line.sku} to this purchase order.`);
    setPreviewConfirmed(false);
  };

  const handleScan = () => {
    const value = barcode.trim();
    if (!value) {
      setScanMessage("Enter or scan a barcode to look up an item.");
      return;
    }
    const match = selectedOrder.lines.find((line) => line.barcode === value);
    if (!match) {
      setScanMessage("No matching item on this purchase order. Check the barcode or select another order.");
      return;
    }
    chooseLine(match);
  };

  const openPreview = () => {
    if (!canPreview) return;
    setPreviewConfirmed(false);
    setShowPreview(true);
  };

  const confirmDemo = () => {
    setPreviewConfirmed(true);
    setShowPreview(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Package className="h-4 w-4" />
            <span>Warehouse</span>
            <span>/</span>
            <span className="text-foreground">Scan and receive</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Scan and receive</h1>
          <p className="mt-1 text-sm text-muted-foreground">Receive supplier deliveries against an approved purchase order.</p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-md border bg-background px-3 py-2 text-xs font-medium text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          Local preview · Demo data
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="text-xs leading-5">This screen currently uses sample purchase orders and barcode values. Scanning and receipt confirmation are local demonstrations only; no stock, purchase order, or warehouse records are changed.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border bg-primary-foreground p-4">
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Open purchase orders</span><ClipboardList className="h-4 w-4" /></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">2</p>
          <p className="mt-1 text-xs text-muted-foreground">Available for receiving</p>
        </div>
        <div className="rounded-lg border bg-primary-foreground p-4">
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Items on selected PO</span><Package className="h-4 w-4" /></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">{selectedOrder.lines.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">{selectedOrder.reference}</p>
        </div>
        <div className="rounded-lg border bg-primary-foreground p-4">
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Units received</span><PackageCheck className="h-4 w-4" /></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">{selectedOrder.lines.reduce((sum, line) => sum + line.previouslyReceived, 0)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Previously recorded on this PO</p>
        </div>
        <div className="rounded-lg border bg-primary-foreground p-4">
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Receipt status</span><Truck className="h-4 w-4" /></div>
          <p className="mt-3 text-lg font-semibold">{selectedOrder.status}</p>
          <p className="mt-1 text-xs text-muted-foreground">Expected {selectedOrder.expectedDate}</p>
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.85fr)]">
        <div className="space-y-6">
          <section className="rounded-lg border bg-primary-foreground">
            <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold">1. Select purchase order</h2>
                <p className="mt-1 text-xs text-muted-foreground">Choose the supplier delivery you are checking in.</p>
              </div>
              <span className="rounded-md bg-secondary px-2.5 py-1 text-xs font-medium">2 demo orders</span>
            </div>
            <div className="p-4">
              <div className="relative">
                <select
                  value={selectedOrderId}
                  onChange={(event) => chooseOrder(event.target.value)}
                  className="h-11 w-full appearance-none rounded-md border bg-background px-3 pr-10 text-sm outline-none transition focus:ring-2 focus:ring-ring"
                  aria-label="Select purchase order"
                >
                  {orders.map((order) => <option key={order.id} value={order.id}>{order.reference} · {order.supplier}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
              </div>
              <div className="mt-4 grid gap-3 rounded-md bg-secondary/50 p-3 sm:grid-cols-3">
                <div><p className="text-xs text-muted-foreground">Supplier</p><p className="mt-1 text-sm font-medium">{selectedOrder.supplier}</p></div>
                <div><p className="text-xs text-muted-foreground">Purchase order</p><p className="mt-1 text-sm font-medium">{selectedOrder.reference}</p></div>
                <div><p className="text-xs text-muted-foreground">Expected delivery</p><p className="mt-1 text-sm font-medium">{selectedOrder.expectedDate}</p></div>
              </div>
              <div className="mt-4">
                <div className="mb-2 flex justify-between text-xs"><span className="text-muted-foreground">Previously received</span><span className="font-medium tabular-nums">{Math.round(orderProgress * 100)}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, orderProgress * 100)}%` }} /></div>
              </div>
            </div>
          </section>

          <section className="rounded-lg border bg-primary-foreground">
            <div className="border-b p-4">
              <h2 className="font-semibold">2. Scan or find an item</h2>
              <p className="mt-1 text-xs text-muted-foreground">Use a barcode scanner or enter the barcode manually.</p>
            </div>
            <div className="space-y-4 p-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Barcode className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    value={barcode}
                    onChange={(event) => setBarcode(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") handleScan(); }}
                    placeholder="Scan or enter barcode"
                    className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                    aria-label="Barcode"
                  />
                </div>
                <button onClick={handleScan} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90">
                  <ScanLine className="h-4 w-4" /> Find item
                </button>
              </div>
              {scanMessage && <p className={`flex items-start gap-2 text-xs ${scanMessage.startsWith("No matching") || scanMessage.startsWith("Enter") ? "text-destructive" : "text-emerald-600"}`}><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{scanMessage}</p>}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Items on this purchase order</p>
                {selectedOrder.lines.map((line) => {
                  const active = line.id === selectedLine.id;
                  const left = line.ordered - line.previouslyReceived;
                  return (
                    <button key={line.id} onClick={() => chooseLine(line)} className={`flex w-full items-center gap-3 rounded-md border p-3 text-left transition hover:bg-accent/50 ${active ? "border-primary bg-accent/40" : "bg-background"}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}><Package className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{line.name}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{line.sku} · {line.barcode}</span>
                      </span>
                      <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{left}</span><span className="text-[11px] text-muted-foreground">remaining</span></span>
                      {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-lg border bg-primary-foreground">
            <div className="border-b p-4">
              <h2 className="font-semibold">3. Record received quantities</h2>
              <p className="mt-1 text-xs text-muted-foreground">Separate accepted stock from damaged units before confirming.</p>
            </div>
            <div className="space-y-4 p-4">
              <div className="rounded-md bg-secondary/50 p-3">
                <p className="text-sm font-medium">{selectedLine.name}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div><p className="text-muted-foreground">Ordered</p><p className="mt-1 font-semibold tabular-nums">{selectedLine.ordered}</p></div>
                  <div><p className="text-muted-foreground">Received before</p><p className="mt-1 font-semibold tabular-nums">{selectedLine.previouslyReceived}</p></div>
                  <div><p className="text-muted-foreground">Remaining</p><p className="mt-1 font-semibold tabular-nums">{remaining}</p></div>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1.5"><span className="text-xs font-medium">Delivered quantity</span><input type="number" min="0" value={delivered} onChange={(event) => setDelivered(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" /></label>
                <label className="space-y-1.5"><span className="text-xs font-medium">Accepted</span><input type="number" min="0" value={accepted} onChange={(event) => setAccepted(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" /></label>
                <label className="space-y-1.5"><span className="text-xs font-medium">Damaged</span><input type="number" min="0" value={damaged} onChange={(event) => setDamaged(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" /></label>
              </div>
              <div className="rounded-md border p-3">
                <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Quantity check</span><span className={`font-medium ${quantityIsValid ? "text-emerald-600" : "text-destructive"}`}>{quantityIsValid ? "Balanced" : "Needs attention"}</span></div>
                <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="bg-emerald-500 transition-all" style={{ width: deliveredQty ? `${Math.min(100, acceptedQty / deliveredQty * 100)}%` : "0%" }} />
                  <div className="bg-amber-500 transition-all" style={{ width: deliveredQty ? `${Math.min(100, damagedQty / deliveredQty * 100)}%` : "0%" }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Delivered ({deliveredQty}) must equal accepted ({acceptedQty}) + damaged ({damagedQty}).</p>
              </div>
              {damagedQty > 0 && (
                <label className="block space-y-1.5">
                  <span className="flex items-center gap-2 text-xs font-medium"><ShieldAlert className="h-3.5 w-3.5 text-amber-600" />Damage reason <span className="text-destructive">*</span></span>
                  <textarea value={damageReason} onChange={(event) => setDamageReason(event.target.value)} rows={2} placeholder="Describe the damage observed on arrival" className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
                  <span className="text-[11px] text-muted-foreground">Damaged units are recorded separately and excluded from available stock.</span>
                </label>
              )}
              {overReceipt && <p className="flex items-start gap-2 text-xs text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />This quantity exceeds the remaining {remaining} units on the purchase order. The demo uses a 0% over-receipt tolerance.</p>}
              {!quantityIsValid && <p className="flex items-start gap-2 text-xs text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />Enter a delivered quantity greater than zero and make accepted + damaged equal delivered.</p>}
              {!damageIsValid && <p className="text-xs text-destructive">Please provide a damage reason of at least 5 characters.</p>}
              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Unit cost snapshot: {formatNaira(selectedLine.unitCost)}</p>
                <button disabled={!canPreview} onClick={openPreview} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
                  Review receipt <ArrowDownToLine className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20">
          <div className="rounded-lg border bg-primary-foreground">
            <div className="border-b p-4"><h2 className="font-semibold">Receipt summary</h2><p className="mt-1 text-xs text-muted-foreground">Current item · local preview</p></div>
            <div className="space-y-4 p-4">
              <div className="flex items-start justify-between gap-3"><span className="text-xs text-muted-foreground">Purchase order</span><span className="text-right text-sm font-medium">{selectedOrder.reference}</span></div>
              <div className="flex items-start justify-between gap-3"><span className="text-xs text-muted-foreground">Item</span><span className="max-w-[65%] text-right text-sm font-medium">{selectedLine.sku}</span></div>
              <div className="border-t pt-3">
                <div className="flex justify-between py-1.5 text-sm"><span className="text-muted-foreground">Delivered</span><span className="font-medium tabular-nums">{deliveredQty}</span></div>
                <div className="flex justify-between py-1.5 text-sm"><span className="text-muted-foreground">Accepted into staging</span><span className="font-medium tabular-nums text-emerald-600">{acceptedQty}</span></div>
                <div className="flex justify-between py-1.5 text-sm"><span className="text-muted-foreground">Quarantined (damaged)</span><span className="font-medium tabular-nums text-amber-600">{damagedQty}</span></div>
              </div>
              <div className="rounded-md bg-secondary/60 p-3">
                <p className="text-xs text-muted-foreground">Accepted stock value</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{formatNaira(acceptedQty * selectedLine.unitCost)}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Based on the purchase order unit cost</p>
              </div>
              {previewConfirmed && <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0" />Demo receipt preview confirmed locally. No inventory records were changed.</div>}
              <div className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0" />Accepted goods are shown as staging stock in this workflow. Putaway and final backend posting will be connected later.</div>
            </div>
          </div>
          <div className="rounded-lg border bg-primary-foreground p-4">
            <h3 className="text-sm font-semibold">Receiving checklist</h3>
            <ul className="mt-3 space-y-3 text-xs">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-600" />Match delivery to purchase order</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-600" />Verify item barcode and SKU</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-600" />Separate accepted and damaged units</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-600" />Record damage reason where needed</li>
            </ul>
          </div>
        </aside>
      </div>

      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="receipt-preview-title">
          <div className="w-full max-w-lg rounded-xl border bg-background shadow-xl">
            <div className="flex items-start justify-between border-b p-5">
              <div><div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200"><Info className="h-3 w-3" />Demo only</div><h2 id="receipt-preview-title" className="text-lg font-semibold">Review goods receipt</h2><p className="mt-1 text-xs text-muted-foreground">Check the quantities before confirming this local preview.</p></div>
              <button onClick={() => setShowPreview(false)} className="rounded-md p-1 text-muted-foreground hover:bg-accent" aria-label="Close preview"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 p-5 text-sm">
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Purchase order</span><span className="font-medium">{selectedOrder.reference}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Product</span><span className="max-w-[60%] text-right font-medium">{selectedLine.name}</span></div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-secondary/60 p-3 text-center"><div><p className="text-xs text-muted-foreground">Delivered</p><p className="mt-1 text-xl font-semibold">{deliveredQty}</p></div><div><p className="text-xs text-muted-foreground">Accepted</p><p className="mt-1 text-xl font-semibold text-emerald-600">{acceptedQty}</p></div><div><p className="text-xs text-muted-foreground">Damaged</p><p className="mt-1 text-xl font-semibold text-amber-600">{damagedQty}</p></div></div>
              {damagedQty > 0 && <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Damage reason</p><p className="mt-1 text-sm">{damageReason}</p></div>}
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">Confirming will only update this page's demo state. It will not create a goods receipt or change inventory in the backend.</p>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:justify-end">
              <button onClick={() => setShowPreview(false)} className="h-10 rounded-md border px-4 text-sm font-medium hover:bg-accent">Back to edit</button>
              <button onClick={confirmDemo} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"><CheckCircle2 className="h-4 w-4" />Confirm demo receipt</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
