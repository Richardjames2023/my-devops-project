"use client";

import Link from "next/link";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowRight, Barcode, Check, CheckCircle2, Info,
  Package, ScanLine, ShieldAlert, Truck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type DetectedBarcode = { rawValue: string };
type NativeBarcodeDetector = { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> };
type NativeBarcodeDetectorConstructor = new (options?: { formats: string[] }) => NativeBarcodeDetector;

type PurchaseOrderLine = {
  id: string; name: string; sku: string; barcode: string;
  ordered: number; previouslyReceived: number; unitCost: number;
};
type PurchaseOrder = {
  id: string; supplier: string; reference: string;
  status: "Open" | "Partially received"; expectedDate: string;
  lines: PurchaseOrderLine[];
};

const PURCHASE_ORDERS: PurchaseOrder[] = [
  {
    id: "po-1048", supplier: "TechSource Distributors", reference: "PO-2026-1048",
    status: "Partially received", expectedDate: "05 Dec 2026",
    lines: [
      { id: "line-1", name: "Wireless Noise-Cancelling Headphones", sku: "AUD-HDP-001", barcode: "8901234567890", ordered: 40, previouslyReceived: 12, unitCost: 48500 },
      { id: "line-2", name: "USB-C Fast Charger 45W", sku: "ACC-CHG-045", barcode: "8901234567891", ordered: 60, previouslyReceived: 0, unitCost: 12800 },
      { id: "line-3", name: "Braided USB-C Cable 2m", sku: "ACC-CBL-2M", barcode: "8901234567892", ordered: 100, previouslyReceived: 0, unitCost: 4200 },
    ],
  },
  {
    id: "po-1052", supplier: "Nova Mobile Supplies", reference: "PO-2026-1052",
    status: "Open", expectedDate: "08 Dec 2026",
    lines: [
      { id: "line-4", name: "Portable Bluetooth Speaker", sku: "AUD-SPK-020", barcode: "8901234567900", ordered: 25, previouslyReceived: 0, unitCost: 36500 },
      { id: "line-5", name: "20,000mAh Power Bank", sku: "PWR-PBK-20K", barcode: "8901234567901", ordered: 35, previouslyReceived: 0, unitCost: 29800 },
    ],
  },
];

const RECENT_RECEIPTS = [
  { id: "GR-2086", po: "PO-2026-1046", supplier: "GadgetHub Wholesale", items: "Phone cases and screen protectors", units: 84, date: "Today · 09:42", status: "Received" },
  { id: "GR-2085", po: "PO-2026-1043", supplier: "PrimeTech Imports", items: "Wireless keyboards", units: 32, date: "Today · 08:15", status: "Received" },
  { id: "GR-2084", po: "PO-2026-1039", supplier: "Nova Mobile Supplies", items: "Power banks", units: 48, date: "Yesterday · 16:30", status: "Partially received" },
  { id: "GR-2083", po: "PO-2026-1038", supplier: "TechSource Distributors", items: "USB-C chargers", units: 60, date: "Yesterday · 14:05", status: "Received" },
  { id: "GR-2082", po: "PO-2026-1035", supplier: "Digital Depot", items: "Bluetooth speakers", units: 18, date: "04 Dec · 11:20", status: "Received" },
  { id: "GR-2081", po: "PO-2026-1032", supplier: "GadgetHub Wholesale", items: "Laptop accessories", units: 27, date: "04 Dec · 09:10", status: "Received" },
];

const formatNaira = (amount: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(amount);

export default function ScanAndReceivePage() {
  const [selectedOrderId, setSelectedOrderId] = useState(PURCHASE_ORDERS[0].id);
  const [selectedLineId, setSelectedLineId] = useState(PURCHASE_ORDERS[0].lines[0].id);
  const [barcode, setBarcode] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [delivered, setDelivered] = useState("10");
  const [accepted, setAccepted] = useState("9");
  const [damaged, setDamaged] = useState("1");
  const [damageReason, setDamageReason] = useState("Packaging damaged on arrival");
  const [showPreview, setShowPreview] = useState(false);
  const [previewConfirmed, setPreviewConfirmed] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const selectedOrder = PURCHASE_ORDERS.find((order) => order.id === selectedOrderId) ?? PURCHASE_ORDERS[0];
  const selectedLine = selectedOrder.lines.find((line) => line.id === selectedLineId) ?? selectedOrder.lines[0];
  const deliveredQty = Math.max(0, Number(delivered) || 0);
  const acceptedQty = Math.max(0, Number(accepted) || 0);
  const damagedQty = Math.max(0, Number(damaged) || 0);
  const remaining = selectedLine.ordered - selectedLine.previouslyReceived;
  const quantityIsValid = deliveredQty > 0 && acceptedQty + damagedQty === deliveredQty;
  const damageIsValid = damagedQty === 0 || damageReason.trim().length >= 5;
  const overReceipt = deliveredQty > remaining;
  const canPreview = quantityIsValid && damageIsValid && !overReceipt;
  const receivingNote = overReceipt
    ? `You entered ${deliveredQty} units, but only ${remaining} remain on this order. Reduce the delivery quantity before reviewing the receipt.`
    : damagedQty > 0
      ? `${damagedQty} damaged ${damagedQty === 1 ? "unit" : "units"} of ${selectedLine.name} will be quarantined. They are excluded from available stock until inspection is complete.`
      : previewConfirmed
        ? `The ${selectedLine.name} receipt details are confirmed. Move accepted units to inspection, then complete putaway when cleared.`
        : deliveredQty > 0
          ? `${acceptedQty} accepted ${acceptedQty === 1 ? "unit" : "units"} of ${selectedLine.name} will enter staging for inspection before becoming available stock.`
          : `${selectedLine.name} is awaiting delivery. Scan the items, count the units received, and separate any damaged goods before confirming.`;
  const receivedTotal = selectedOrder.lines.reduce((sum, line) => sum + line.previouslyReceived, 0);
  const orderedTotal = selectedOrder.lines.reduce((sum, line) => sum + line.ordered, 0);
  const orderProgress = orderedTotal ? receivedTotal / orderedTotal : 0;

  const openCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser. Use a USB/Bluetooth scanner or type the barcode.");
      setCameraOpen(true);
      return;
    }
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      setCameraOpen(true);
    } catch {
      setCameraError("Camera permission was denied or no camera is available. You can still use a physical scanner or type the barcode.");
      setCameraOpen(true);
    }
  };

  useEffect(() => {
    if (!cameraOpen || !cameraStreamRef.current || !videoRef.current) return;
    let active = true;
    let frame = 0;
    const video = videoRef.current;
    const stream = cameraStreamRef.current;
    video.srcObject = stream;
    const Detector = (window as Window & { BarcodeDetector?: NativeBarcodeDetectorConstructor }).BarcodeDetector;
    if (!Detector) {
      setCameraError("Live barcode detection is not supported by this browser yet. Use a physical scanner or type the barcode.");
      return () => { stream.getTracks().forEach((track) => track.stop()); cameraStreamRef.current = null; };
    }
    const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] });
    const scan = async () => {
      if (!active) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        try {
          const results = await detector.detect(video);
          if (results[0]?.rawValue) {
            const value = results[0].rawValue;
            setBarcode(value);
            const match = selectedOrder.lines.find((line) => line.barcode === value);
            if (match) {
              setSelectedLineId(match.id);
              setDelivered("1");
              setAccepted("1");
              setDamaged("0");
              setDamageReason("");
              setScanMessage(`Item found · ${match.sku}`);
            }
            else setScanMessage("Barcode captured. It is not listed on this purchase order.");
            setCameraOpen(false);
            return;
          }
        } catch { /* Keep scanning while the camera is settling. */ }
      }
      frame = window.requestAnimationFrame(scan);
    };
    video.play().then(() => { if (active) frame = window.requestAnimationFrame(scan); }).catch(() => setCameraError("The camera could not start. Check browser permissions and try again."));
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      stream.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    };
  }, [cameraOpen, selectedOrder.lines]);

  const closeCamera = () => { setCameraOpen(false); setCameraError(""); };

  const chooseOrder = (id: string) => {
    const order = PURCHASE_ORDERS.find((item) => item.id === id);
    if (!order) return;
    setSelectedOrderId(id);
    setSelectedLineId(order.lines[0].id);
    setBarcode("");
    setScanMessage("");
    setDelivered("1"); setAccepted("1"); setDamaged("0"); setDamageReason("");
    setPreviewConfirmed(false);
  };

  const chooseLine = (line: PurchaseOrderLine) => {
    setSelectedLineId(line.id);
    setDelivered("1"); setAccepted("1"); setDamaged("0"); setDamageReason("");
    setBarcode(line.barcode);
    setScanMessage(`Item found · ${line.sku}`);
    setPreviewConfirmed(false);
  };

  const handleScan = () => {
    const value = barcode.trim();
    if (!value) { setScanMessage("Enter or scan a barcode to find an item on this order."); return; }
    const match = selectedOrder.lines.find((line) => line.barcode === value);
    if (!match) { setScanMessage("This barcode isn't listed on the selected purchase order. Check the code or choose another order."); return; }
    chooseLine(match);
  };

  const confirmReceipt = () => { setPreviewConfirmed(true); setShowPreview(false); };

  return (
    <div className="warehouse-page w-full max-w-none space-y-4 px-0.5">
      <style>{`@keyframes warehouse-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } } .warehouse-page { animation: warehouse-enter 360ms ease-out both; } @media (prefers-reduced-motion: reduce) { .warehouse-page { animation: none; } }`}</style>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Package className="h-4 w-4" /><span>Warehouse</span><span className="text-muted-foreground/50">/</span><span className="text-foreground">Scan and receive</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Scan and receive</h1>
          <p className="mt-1 text-sm text-muted-foreground">Check in a supplier delivery and record what arrived.</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          Receiving workspace
        </div>
      </div>

      <section className="rounded-lg bg-primary-foreground">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Receiving against</p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{selectedOrder.reference}</h2>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${selectedOrder.status === "Open" ? "bg-blue-500/10 text-blue-600" : "bg-amber-500/10 text-amber-600"}`}>{selectedOrder.status}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{selectedOrder.supplier} <span className="mx-1.5 text-muted-foreground/50">·</span> Expected {selectedOrder.expectedDate}</p>
          </div>
          <div className="w-full sm:w-[290px]">
            <label htmlFor="purchase-order" className="mb-1.5 block text-xs text-muted-foreground">Change purchase order</label>
            <Select value={selectedOrderId} onValueChange={chooseOrder}>
              <SelectTrigger id="purchase-order" className="h-11 w-full border-0 bg-background px-3 shadow-none transition-colors hover:bg-accent/60 focus:ring-2 focus:ring-ring">
                <SelectValue placeholder="Choose a purchase order" />
              </SelectTrigger>
              <SelectContent align="end" className="w-[min(420px,calc(100vw-2rem))]">
                {PURCHASE_ORDERS.map((order) => (
                  <SelectItem key={order.id} value={order.id} className="py-2.5">
                    <span className="flex min-w-0 flex-col items-start gap-1">
                      <span className="font-medium">{order.reference}</span>
                      <span className="max-w-full truncate text-xs text-muted-foreground">{order.supplier} · Expected {order.expectedDate}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="border-t border-primary-foreground px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Order received so far</span>
            <span className="font-medium tabular-nums">{receivedTotal} of {orderedTotal} units <span className="ml-1 text-muted-foreground">({Math.round(orderProgress * 100)}%)</span></span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, orderProgress * 100)}%` }} /></div>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-lg bg-primary-foreground p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div><h2 className="font-semibold">Find an item</h2><p className="mt-1 text-xs text-muted-foreground">Use a handheld scanner, your camera, or enter the barcode.</p></div>
              <ScanLine className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Barcode className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <input value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") handleScan(); }} placeholder="Scan or type barcode" className="h-10 w-full rounded-md border border-primary-foreground bg-background pl-9 pr-3 text-sm outline-none transition-all duration-200 ease-out focus:ring-2 focus:ring-ring" aria-label="Product barcode" />
              </div>
              <button onClick={handleScan} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-200 ease-out hover:opacity-90 active:scale-[0.98]"><ScanLine className="h-4 w-4" />Find item</button>
              <button onClick={openCamera} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-primary-foreground px-3 text-sm font-medium transition hover:bg-accent"><ScanLine className="h-4 w-4" />Use camera</button>
            </div>
            {scanMessage && <p className={`mt-3 flex items-center gap-2 text-xs ${scanMessage.startsWith("This barcode") || scanMessage.startsWith("Enter") ? "text-destructive" : "text-emerald-600"}`}><Info className="h-3.5 w-3.5 shrink-0" />{scanMessage}</p>}

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-medium">Items on this order</h3><span className="text-xs text-muted-foreground">{selectedOrder.lines.length} products</span></div>
              <div className="order-items-scroll max-h-[216px] overflow-y-scroll divide-y divide-primary-foreground rounded-md border border-primary-foreground">
                {selectedOrder.lines.map((line) => {
                  const active = line.id === selectedLine.id;
                  const left = line.ordered - line.previouslyReceived;
                  return (
                    <button key={line.id} onClick={() => chooseLine(line)} className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors duration-200 ease-out hover:bg-accent/50 ${active ? "bg-accent/40" : "bg-background"}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}><Package className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{line.name}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{line.sku}</span>
                      </span>
                      <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{left}</span><span className="text-[11px] text-muted-foreground">of {line.ordered} left</span></span>
                      {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-lg bg-primary-foreground">
            <div className="border-b border-primary-foreground px-4 py-4 sm:px-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Currently selected</p>
              <h2 className="mt-1 text-base font-semibold">{selectedLine.name}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{selectedLine.sku} <span className="mx-1.5">·</span> Barcode {selectedLine.barcode}</p>
            </div>
            <div className="p-4 sm:p-5">
              <div className="mb-5 grid grid-cols-3 gap-3 rounded-md bg-secondary/50 p-3">
                <div><p className="text-[11px] text-muted-foreground">Ordered</p><p className="mt-1 text-lg font-semibold tabular-nums">{selectedLine.ordered}</p></div>
                <div><p className="text-[11px] text-muted-foreground">Received</p><p className="mt-1 text-lg font-semibold tabular-nums">{selectedLine.previouslyReceived}</p></div>
                <div><p className="text-[11px] text-muted-foreground">Still expected</p><p className="mt-1 text-lg font-semibold tabular-nums">{remaining}</p></div>
              </div>

              <div className="mb-4 flex items-center justify-between"><h3 className="text-sm font-semibold">What arrived today?</h3><span className="text-xs text-muted-foreground">Enter whole units</span></div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1.5"><span className="text-xs font-medium">Delivered</span><input type="number" min="0" step="1" value={delivered} onChange={(event) => setDelivered(event.target.value)} className="h-10 w-full rounded-md border border-primary-foreground bg-background px-3 text-sm outline-none transition-all duration-200 ease-out focus:ring-2 focus:ring-ring" /></label>
                <label className="space-y-1.5"><span className="text-xs font-medium">Accepted</span><input type="number" min="0" step="1" value={accepted} onChange={(event) => setAccepted(event.target.value)} className="h-10 w-full rounded-md border border-primary-foreground bg-background px-3 text-sm outline-none transition-all duration-200 ease-out focus:ring-2 focus:ring-ring" /></label>
                <label className="space-y-1.5"><span className="text-xs font-medium">Damaged</span><input type="number" min="0" step="1" value={damaged} onChange={(event) => setDamaged(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" /></label>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-md border border-primary-foreground px-3 py-2.5">
                <div><p className="text-xs font-medium">Quantity reconciliation</p><p className="mt-0.5 text-[11px] text-muted-foreground">Delivered = accepted + damaged</p></div>
                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${quantityIsValid ? "text-emerald-600" : "text-destructive"}`}>{quantityIsValid ? <Check className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}{quantityIsValid ? "Balanced" : "Check quantities"}</span>
              </div>
              {damagedQty > 0 && <label className="mt-4 block space-y-1.5"><span className="flex items-center gap-2 text-xs font-medium"><ShieldAlert className="h-3.5 w-3.5 text-amber-600" />Why are these units damaged? <span className="text-destructive">*</span></span><textarea value={damageReason} onChange={(event) => setDamageReason(event.target.value)} rows={2} placeholder="Briefly describe the damage found" className="w-full resize-y rounded-md border border-primary-foreground bg-background px-3 py-2 text-sm outline-none transition-all duration-200 ease-out focus:ring-2 focus:ring-ring" /><span className="text-[11px] text-muted-foreground">Damaged units are kept out of available stock.</span></label>}
              {overReceipt && <p className="mt-3 flex items-start gap-2 text-xs text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />This exceeds the {remaining} units remaining on the order. Over-receiving is not allowed for this purchase order.</p>}
              {!quantityIsValid && <p className="mt-3 text-xs text-destructive">Delivered quantity must be greater than zero, and accepted plus damaged must equal delivered.</p>}
              {!damageIsValid && <p className="mt-2 text-xs text-destructive">Please add a damage description of at least 5 characters.</p>}
              <div className="mt-5 flex flex-col gap-3 border-t border-primary-foreground pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">PO unit cost: <span className="font-medium text-foreground">{formatNaira(selectedLine.unitCost)}</span></p>
                <button disabled={!canPreview} onClick={() => { setPreviewConfirmed(false); setShowPreview(true); }} className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-200 ease-out hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40">Review receipt</button>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20">
          <section className="rounded-lg bg-primary-foreground">
            <div className="border-b border-primary-foreground p-4"><h2 className="font-semibold">Receipt at a glance</h2><p className="mt-1 text-xs text-muted-foreground">For the selected item</p></div>
            <div className="space-y-3 p-4">
              <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Delivered</span><span className="font-medium tabular-nums">{deliveredQty}</span></div>
              <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Accepted for staging</span><span className="font-medium tabular-nums text-emerald-600">{acceptedQty}</span></div>
              <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Damaged to quarantine</span><span className="font-medium tabular-nums text-amber-600">{damagedQty}</span></div>
              <div className="border-t border-primary-foreground pt-3"><p className="text-xs text-muted-foreground">Accepted stock value</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatNaira(acceptedQty * selectedLine.unitCost)}</p><p className="mt-1 text-[11px] text-muted-foreground">Using the purchase order cost</p></div>
              {previewConfirmed && <div className="flex items-start gap-2 rounded-md bg-emerald-500/[0.06] p-3 text-xs text-emerald-600"><CheckCircle2 className="h-4 w-4 shrink-0" />Receipt details confirmed.</div>}
            </div>
          </section>
          <section className="rounded-lg bg-primary-foreground p-4">
            <div className="flex items-center gap-2"><Truck className="h-4 w-4 text-muted-foreground" /><h3 className="text-sm font-semibold">A note on receiving</h3></div>
            <p key={receivingNote} className="mt-2 h-[3.75rem] overflow-hidden text-xs leading-5 text-muted-foreground line-clamp-3 transition-opacity duration-200">{receivingNote}</p>
          </section>
          <section className="rounded-lg bg-primary-foreground p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div><h3 className="text-sm font-semibold">Recently received</h3><p className="mt-1 text-xs text-muted-foreground">Latest goods receipts</p></div>
              <Link href="/inventory/receipts" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/75">View all <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            <div className="max-h-[390px] space-y-2 overflow-y-auto pr-1">
              {RECENT_RECEIPTS.map((receipt) => (
                <div key={receipt.id} className="flex items-start gap-3 rounded-lg bg-background/70 p-3 transition-colors duration-200 hover:bg-accent/40">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground"><Package className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><p className="truncate text-xs font-medium">{receipt.supplier}</p><span className="shrink-0 text-[10px] text-muted-foreground">{receipt.date}</span></div>
                    <p className="mt-1 truncate text-[11px] text-muted-foreground">{receipt.items}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-2"><span className="text-[10px] text-muted-foreground">{receipt.id} · {receipt.po} · {receipt.units} units</span><span className={`shrink-0 text-[10px] font-medium ${receipt.status === "Received" ? "text-emerald-600" : "text-amber-600"}`}>{receipt.status}</span></div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {cameraOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="camera-title"><div className="w-full max-w-xl rounded-xl bg-background p-4 shadow-xl"><div className="mb-3 flex items-center justify-between"><div><h2 id="camera-title" className="font-semibold">Scan product barcode</h2><p className="mt-1 text-xs text-muted-foreground">Hold the barcode steady inside the camera frame.</p></div><button onClick={closeCamera} className="rounded-md p-2 text-muted-foreground transition-colors duration-200 hover:bg-accent" aria-label="Close camera"><X className="h-5 w-5" /></button></div>{cameraError ? <p className="rounded-md bg-secondary p-4 text-sm text-muted-foreground">{cameraError}</p> : <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full rounded-lg bg-black object-cover" />}<div className="mt-3 flex justify-end"><button onClick={closeCamera} className="rounded-md border border-border/40 px-4 py-2 text-sm hover:bg-accent">Close scanner</button></div></div></div>}

      {showPreview && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="receipt-preview-title">
        <div className="w-full max-w-lg rounded-xl bg-background shadow-xl">
          <div className="flex items-start justify-between border-b border-primary-foreground p-5"><div><span className="text-xs font-medium text-muted-foreground">RECEIPT REVIEW</span><h2 id="receipt-preview-title" className="mt-1 text-lg font-semibold">Review this delivery</h2><p className="mt-1 text-xs text-muted-foreground">Make sure the quantities match what you counted.</p></div><button onClick={() => setShowPreview(false)} className="rounded-md p-1 text-muted-foreground transition-colors duration-200 hover:bg-accent" aria-label="Close preview"><X className="h-5 w-5" /></button></div>
          <div className="space-y-4 p-5 text-sm">
            <div><p className="text-xs text-muted-foreground">{selectedOrder.reference} · {selectedOrder.supplier}</p><p className="mt-1 font-medium">{selectedLine.name}</p></div>
            <div className="grid grid-cols-3 gap-3 rounded-md bg-secondary/50 p-3 text-center"><div><p className="text-xs text-muted-foreground">Delivered</p><p className="mt-1 text-xl font-semibold">{deliveredQty}</p></div><div><p className="text-xs text-muted-foreground">Accepted</p><p className="mt-1 text-xl font-semibold text-emerald-600">{acceptedQty}</p></div><div><p className="text-xs text-muted-foreground">Damaged</p><p className="mt-1 text-xl font-semibold text-amber-600">{damagedQty}</p></div></div>
            {damagedQty > 0 && <div className="rounded-md border border-primary-foreground p-3"><p className="text-xs text-muted-foreground">Damage description</p><p className="mt-1">{damageReason}</p></div>}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-primary-foreground p-4 sm:flex-row sm:justify-end"><button onClick={() => setShowPreview(false)} className="h-10 rounded-md border border-primary-foreground px-4 text-sm font-medium hover:bg-accent">Keep editing</button><button onClick={confirmReceipt} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-all duration-200 ease-out hover:opacity-90 active:scale-[0.98]"><CheckCircle2 className="h-4 w-4" />Confirm receipt</button></div>
        </div>
      </div>}
      <style jsx global>{`
        .order-items-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(160, 160, 160, 0.72) rgba(255, 255, 255, 0.055);
          scrollbar-gutter: stable;
        }
        .order-items-scroll::-webkit-scrollbar {
          width: 9px;
        }
        .order-items-scroll::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.055);
          border-radius: 999px;
        }
        .order-items-scroll::-webkit-scrollbar-thumb {
          background: rgba(160, 160, 160, 0.72);
          border: 2px solid transparent;
          border-radius: 999px;
          background-clip: padding-box;
        }
        .order-items-scroll::-webkit-scrollbar-thumb:hover {
          background: rgba(190, 190, 190, 0.9);
          background-clip: padding-box;
        }
      `}</style>
    </div>
  );
}
