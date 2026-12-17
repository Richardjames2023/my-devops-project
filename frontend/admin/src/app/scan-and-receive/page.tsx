"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, Barcode, Check, CheckCircle2, Info,
  Package, ScanLine, ShieldAlert, X, RefreshCw, Warehouse, Truck,
} from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Location = { id: string; code: string; name: string; type: string };
type Warehouse = { id: string; code: string; name: string; locations: Location[] };
type OrderLine = {
  id: string;
  orderedQuantity: number;
  unitCost: string;
  productVariant: {
    id: string; sku: string; name: string;
    product: { name: string; category?: {
      requiresBatchTracking: boolean; requiresExpiryTracking: boolean; requiresSerialTracking: boolean;
    } };
    barcodes: Array<{ barcode: string; isPrimary: boolean; packagingLevel?: string; unitsPerPackage?: number }>;
  };
};
type Order = {
  id: string; reference: string; supplierName: string; status: string;
  expectedDeliveryDate?: string | null; currency: string; overReceiptTolerancePct?: number | string; supplierReference?: string | null; lines: OrderLine[];
};
type ReceiptLine = {
  purchaseOrderLineId: string; deliveredQuantity: string; acceptedQuantity: string;
  damagedQuantity: string; damageReason: string; batchNumber: string; expiryDate: string;
  acceptedSerialNumbers: string; damagedSerialNumbers: string;
};
type Receipt = {
  id: string; receiptNumber: string; receivedAt: string;
  purchaseOrder?: { reference: string; supplierName: string };
  warehouse?: { name: string }; lines: Array<{ purchaseOrderLineId: string; deliveredQuantity: number; acceptedQuantity: number; damagedQuantity: number }>;
};
type DetectedBarcode = { rawValue?: string };
type NativeBarcodeDetector = { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> };
type NativeBarcodeDetectorConstructor = new (options?: { formats: string[] }) => NativeBarcodeDetector;

const emptyLine = (purchaseOrderLineId: string, quantity = 1): ReceiptLine => ({
  purchaseOrderLineId, deliveredQuantity: String(quantity), acceptedQuantity: String(quantity),
  damagedQuantity: "0", damageReason: "", batchNumber: "", expiryDate: "",
  acceptedSerialNumbers: "", damagedSerialNumbers: "",
});
const formatMoney = (amount: number, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);

export default function ScanAndReceivePage() {
  const { request, ready } = useStaffSession();
  const [orders, setOrders] = useState<Order[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [orderId, setOrderId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [receivingLocationId, setReceivingLocationId] = useState("");
  const [quarantineLocationId, setQuarantineLocationId] = useState("");
  const [selectedLineId, setSelectedLineId] = useState("");
  const [receiptNumber, setReceiptNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [barcode, setBarcode] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [receiveLines, setReceiveLines] = useState<ReceiptLine[]>([]);
  const [activeLine, setActiveLine] = useState<ReceiptLine | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [lastScan, setLastScan] = useState<{ barcode: string; packagingLevel: string; unitsPerPackage: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setAccessDenied(false);
    try {
      const [ordersResponse, warehousesResponse, receiptsResponse] = await Promise.all([
        request("/api/v1/warehouse/purchase-orders"),
        request("/api/v1/warehouse/warehouses"),
        request("/api/v1/warehouse/goods-receipts"),
      ]);
      const [ordersPayload, warehousesPayload, receiptsPayload] = await Promise.all([
        ordersResponse.json(), warehousesResponse.json(), receiptsResponse.json(),
      ]);
      const denied = [ordersResponse, warehousesResponse, receiptsResponse].some(response => response.status === 403);
      if (!ordersResponse.ok || !warehousesResponse.ok || !receiptsResponse.ok) {
        const failedPayload = !ordersResponse.ok ? ordersPayload : !warehousesResponse.ok ? warehousesPayload : receiptsPayload;
        if (denied) {
          setAccessDenied(true);
          setError(failedPayload.message || "Your staff role does not have the inventory.receive permission required for goods receiving. Ask a business administrator to review your staff role.");
          setOrders([]); setWarehouses([]); setReceipts([]); setOrderId(""); setWarehouseId("");
          return;
        }
        throw new Error(failedPayload.message || "Unable to load receiving workspace.");
      }
      const availableOrders = (ordersPayload.purchaseOrders ?? []).filter((item: Order) =>
        ["OPEN", "PARTIALLY_RECEIVED"].includes(item.status));
      setOrders(availableOrders);
      setWarehouses(warehousesPayload.warehouses ?? []);
      setReceipts(receiptsPayload.goodsReceipts ?? []);
      setOrderId(current => current && availableOrders.some((item: Order) => item.id === current) ? current : availableOrders[0]?.id ?? "");
      setWarehouseId(current => current && warehousesPayload.warehouses?.some((item: Warehouse) => item.id === current)
        ? current : warehousesPayload.warehouses?.[0]?.id ?? "");
      const initialWarehouse = warehousesPayload.warehouses?.find((item: Warehouse) => item.id === warehouseId) ?? warehousesPayload.warehouses?.[0];
      const receivingLocations = initialWarehouse?.locations?.filter((location: Location) => location.type === "RECEIVING") ?? [];
      const quarantineLocations = initialWarehouse?.locations?.filter((location: Location) => location.type === "QUARANTINE") ?? [];
      setReceivingLocationId(current => current && receivingLocations.some((location: Location) => location.id === current) ? current : receivingLocations[0]?.id ?? "");
      setQuarantineLocationId(current => current && quarantineLocations.some((location: Location) => location.id === current) ? current : quarantineLocations[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load receiving workspace.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const order = orders.find(item => item.id === orderId);
  const warehouse = warehouses.find(item => item.id === warehouseId);
  const receivingLocations = warehouse?.locations.filter(location => location.type === "RECEIVING") ?? [];
  const quarantineLocations = warehouse?.locations.filter(location => location.type === "QUARANTINE") ?? [];
  const receivingLocation = receivingLocations.find(location => location.id === receivingLocationId);
  const quarantineLocation = quarantineLocations.find(location => location.id === quarantineLocationId);
  const selectedLine = order?.lines.find(line => line.id === selectedLineId);
  const receivedByLine = useMemo(() => {
    const totals = new Map<string, number>();
    for (const receipt of receipts) {
      // Receipt history is authoritative for prior delivered quantities.
      const matchingOrder = orders.find(item => item.reference === receipt.purchaseOrder?.reference);
      if (!matchingOrder) continue;
      for (const line of receipt.lines ?? []) {
        const orderLine = matchingOrder.lines.find(item => item.id === line.purchaseOrderLineId);
        if (orderLine) totals.set(orderLine.id, (totals.get(orderLine.id) ?? 0) + line.deliveredQuantity);
      }
    }
    return totals;
  }, [orders, receipts]);
  const orderReceived = useMemo(() => {
    if (!order) return 0;
    return order.lines.reduce((sum, line) => sum + (receivedByLine.get(line.id) ?? 0), 0);
  }, [order, receivedByLine]);
  const orderQuantity = order?.lines.reduce((sum, line) => sum + line.orderedQuantity, 0) ?? 0;
  const orderProgress = orderQuantity > 0 ? Math.min(100, orderReceived / orderQuantity * 100) : 0;
  const totals = useMemo(() => receiveLines.reduce((sum, line) => ({
    delivered: sum.delivered + Number(line.deliveredQuantity || 0),
    accepted: sum.accepted + Number(line.acceptedQuantity || 0),
    damaged: sum.damaged + Number(line.damagedQuantity || 0),
  }), { delivered: 0, accepted: 0, damaged: 0 }), [receiveLines]);
  const activeDelivered = Number(activeLine?.deliveredQuantity || 0);
  const activeAccepted = Number(activeLine?.acceptedQuantity || 0);
  const activeDamaged = Number(activeLine?.damagedQuantity || 0);
  const activeValid = !!activeLine && Number.isInteger(activeDelivered) && activeDelivered > 0
    && Number.isInteger(activeAccepted) && Number.isInteger(activeDamaged)
    && activeAccepted >= 0 && activeDamaged >= 0 && activeAccepted + activeDamaged === activeDelivered
    && (activeDamaged === 0 || activeLine.damageReason.trim().length > 0)
    && (!(selectedLine?.productVariant.product.category?.requiresExpiryTracking) || (!!activeLine?.expiryDate && new Date(activeLine.expiryDate).getTime() > Date.now()));

  const chooseOrder = (id: string) => {
    setOrderId(id); setSelectedLineId(""); setActiveLine(null); setReceiveLines([]);
    setBarcode(""); setScanMessage(""); setNotice(""); setError(""); setLastScan(null);
  };
  const chooseLine = (line: OrderLine) => {
    setSelectedLineId(line.id);
    const queued = receiveLines.find(item => item.purchaseOrderLineId === line.id);
    setActiveLine(queued ? { ...queued } : emptyLine(line.id));
    setScanMessage("Purchase order item selected. Confirm the delivered quantities below.");
    setError("");
  };
  const updateActive = (patch: Partial<ReceiptLine>) => setActiveLine(current => current ? { ...current, ...patch } : current);

  const findBarcode = useCallback(async (value = barcode) => {
    if (!orderId || !value.trim()) { setScanMessage("Choose a purchase order and scan or enter a barcode."); return; }
    setError(""); setScanMessage("");
    try {
      const response = await request(`/api/v1/warehouse/purchase-orders/${orderId}/scan?barcode=${encodeURIComponent(value.trim())}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Barcode lookup failed.");
      const product = payload.product;
      const line = order?.lines.find(item => item.id === product.purchaseOrderLineId);
      if (!line) throw new Error("The scanned product is not part of this purchase order.");
      setSelectedLineId(line.id);
      const existing = receiveLines.find(item => item.purchaseOrderLineId === line.id);
      const next = existing
        ? { ...existing, deliveredQuantity: String(Number(existing.deliveredQuantity) + product.unitsPerPackage), acceptedQuantity: String(Number(existing.acceptedQuantity) + product.unitsPerPackage) }
        : emptyLine(line.id, product.unitsPerPackage);
      setActiveLine(next);
      setLastScan({ barcode: product.barcode, packagingLevel: product.packagingLevel, unitsPerPackage: product.unitsPerPackage });
      setBarcode("");
      setScanMessage(`Product found · ${product.productName} · ${product.variantName}. ${product.unitsPerPackage} individual unit(s) added to the active count.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Barcode lookup failed.");
    }
  }, [barcode, orderId, order, receiveLines, request]);

  const openCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser. Use a handheld scanner or enter the barcode.");
      setCameraOpen(true); return;
    }
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } }, audio: false,
      });
      setCameraOpen(true);
    } catch {
      setCameraError("Camera permission was denied or no camera is available. You can still scan with a handheld device or enter the barcode.");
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
      setCameraError("Live barcode detection is not supported by this browser. Use a handheld scanner or enter the barcode.");
      return () => { stream.getTracks().forEach(track => track.stop()); cameraStreamRef.current = null; };
    }
    const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] });
    const scanFrame = async () => {
      if (!active) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        try {
          const result = await detector.detect(video);
          if (result[0]?.rawValue) {
            const value = result[0].rawValue;
            setBarcode(value); setCameraOpen(false); void findBarcode(value); return;
          }
        } catch { /* Continue scanning while the camera settles. */ }
      }
      frame = window.requestAnimationFrame(scanFrame);
    };
    video.play().then(() => { if (active) frame = window.requestAnimationFrame(scanFrame); })
      .catch(() => setCameraError("The camera could not start. Check browser permissions and try again."));
    return () => {
      active = false; window.cancelAnimationFrame(frame);
      stream.getTracks().forEach(track => track.stop()); cameraStreamRef.current = null;
    };
  }, [cameraOpen, findBarcode]);
  const closeCamera = () => {
    setCameraOpen(false); setCameraError("");
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
  };

  const addActiveLine = () => {
    if (!activeLine || !selectedLine || !activeValid) return;
    const policy = selectedLine.productVariant.product.category;
    const acceptedSerials = activeLine.acceptedSerialNumbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean);
    const damagedSerials = activeLine.damagedSerialNumbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean);
    const serials = [...acceptedSerials, ...damagedSerials].map(value => value.toUpperCase());
    if (((policy?.requiresBatchTracking || policy?.requiresExpiryTracking) && !activeLine.batchNumber.trim())
      || (policy?.requiresExpiryTracking && !activeLine.expiryDate)
      || (policy?.requiresSerialTracking && (acceptedSerials.length !== activeAccepted
        || damagedSerials.length !== activeDamaged || new Set(serials).size !== serials.length))) {
      setError("Complete the required batch, expiry and unique serial-number details for this tracked product.");
      return;
    }
    const previouslyReceived = receivedByLine.get(selectedLine.id) ?? 0;
    const maximumAllowed = Math.floor(selectedLine.orderedQuantity * (1 + Number(order?.overReceiptTolerancePct ?? 0) / 100));
    const remaining = Math.max(0, maximumAllowed - previouslyReceived);
    if (activeDelivered > remaining) {
      setError(`This quantity exceeds the ${remaining} units remaining within the approved receipt tolerance.`); return;
    }
    if (activeLine.expiryDate && new Date(activeLine.expiryDate).getTime() <= Date.now() && activeAccepted > 0) {
      setError("Expired stock cannot be received as accepted goods."); return;
    }
    setReceiveLines(current => current.some(item => item.purchaseOrderLineId === activeLine.purchaseOrderLineId)
      ? current.map(item => item.purchaseOrderLineId === activeLine.purchaseOrderLineId ? activeLine : item)
      : [...current, activeLine]);
    setNotice(`${selectedLine.productVariant.product.name} added to this receipt.`);
    setError("");
  };

  const submit = async () => {
    if (!order || !warehouse || !receivingLocation || !quarantineLocation) {
      setError("Select a warehouse with active receiving and quarantine locations."); return;
    }
    if (!receiveLines.length || !receiptNumber.trim()) {
      setError("Add at least one product and enter a goods receipt reference."); return;
    }
    const invalidLine = receiveLines.find(line => {
      const delivered = Number(line.deliveredQuantity);
      const accepted = Number(line.acceptedQuantity);
      const damaged = Number(line.damagedQuantity);
      const poLine = order.lines.find(item => item.id === line.purchaseOrderLineId);
      const policy = poLine?.productVariant.product.category;
      const acceptedSerials = line.acceptedSerialNumbers.split(/[\\n,;]+/).map(value => value.trim()).filter(Boolean);
      const damagedSerials = line.damagedSerialNumbers.split(/[\\n,;]+/).map(value => value.trim()).filter(Boolean);
      const serials = [...acceptedSerials, ...damagedSerials].map(value => value.toUpperCase());
      return !poLine
        || !Number.isInteger(delivered) || delivered < 1 || !Number.isInteger(accepted)
        || !Number.isInteger(damaged) || accepted < 0 || damaged < 0 || accepted + damaged !== delivered
        || (damaged > 0 && !line.damageReason.trim())
        || ((policy?.requiresBatchTracking || policy?.requiresExpiryTracking) && !line.batchNumber.trim())
        || (policy?.requiresExpiryTracking && (!line.expiryDate || new Date(line.expiryDate).getTime() <= Date.now()))
        || (policy?.requiresSerialTracking && (acceptedSerials.length !== accepted || damagedSerials.length !== damaged))
        || ((acceptedSerials.length > 0 || damagedSerials.length > 0) && (acceptedSerials.length !== accepted || damagedSerials.length !== damaged))
        || new Set(serials).size !== serials.length;
    });
    if (invalidLine) {
      const product = order.lines.find(item => item.id === invalidLine.purchaseOrderLineId);
      setError(`Complete valid quantities and all required batch, expiry and serial details for ${product?.productVariant.product.name ?? "each receipt line"}.`);
      return;
    }
    const payloadLines = receiveLines.map(line => ({
      purchaseOrderLineId: line.purchaseOrderLineId,
      deliveredQuantity: Number(line.deliveredQuantity),
      acceptedQuantity: Number(line.acceptedQuantity),
      damagedQuantity: Number(line.damagedQuantity),
      ...(Number(line.damagedQuantity) > 0 ? { damageReason: line.damageReason.trim() } : {}),
      ...(line.batchNumber.trim() ? { batchNumber: line.batchNumber.trim() } : {}),
      ...(line.expiryDate ? { expiryDate: line.expiryDate } : {}),
      ...(line.acceptedSerialNumbers.trim() ? { acceptedSerialNumbers: line.acceptedSerialNumbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean) } : {}),
      ...(line.damagedSerialNumbers.trim() ? { damagedSerialNumbers: line.damagedSerialNumbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean) } : {}),
    }));
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await request(`/api/v1/warehouse/purchase-orders/${order.id}/receipts`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(), receiptNumber: receiptNumber.trim(),
          warehouseId, receivingLocationId: receivingLocation.id, quarantineLocationId: quarantineLocation.id,
          notes: notes.trim() || undefined, lines: payloadLines,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to record goods receipt.");
      setReviewOpen(false);
      setNotice(`Goods receipt ${payload.receipt.receiptNumber} recorded. Accepted goods are staged for inspection and putaway.`);
      setReceiptNumber(""); setNotes(""); setReceiveLines([]); setActiveLine(null); setSelectedLineId("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record goods receipt.");
    } finally { setSaving(false); }
  };

  return (
    <main className="warehouse-page w-full max-w-none space-y-4 px-0.5 pb-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><Warehouse className="h-4 w-4"/><span>Warehouse</span><span className="text-muted-foreground/50">/</span><span className="text-foreground">Scan and receive</span></div>
          <h1 className="text-2xl font-semibold tracking-tight">Scan and receive</h1>
          <p className="mt-1 text-sm text-muted-foreground">Check in a supplier delivery and record what arrived.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border px-3 text-sm transition hover:bg-accent disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Refresh</button>
      </header>

      {error && !accessDenied && <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-600"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/><span>{notice}</span></div>}

      {accessDenied ? <section className="rounded-lg border border-destructive/30 bg-card p-6 text-center"><ShieldAlert className="mx-auto h-10 w-10 text-destructive"/><h2 className="mt-3 font-semibold">Receiving access required</h2><p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{error}</p><button onClick={() => void load()} className="mt-4 inline-flex h-10 items-center gap-2 rounded-md border px-4 text-sm"><RefreshCw className="h-4 w-4"/>Check access again</button></section> : loading ? <div className="rounded-lg border bg-card p-10 text-center text-sm text-muted-foreground">Loading receiving workspace…</div> : (
        <>
          <section className="rounded-lg bg-card">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Receiving against</p>
                {order ? <><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{order.reference}</h2><span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${order.status === "OPEN" ? "bg-blue-500/10 text-blue-600" : "bg-amber-500/10 text-amber-600"}`}>{order.status.replaceAll("_"," ")}</span></div><p className="mt-1 text-sm text-muted-foreground">{order.supplierName}{order.supplierReference ? ` · Supplier ref. ${order.supplierReference}` : ""}{order.expectedDeliveryDate ? ` · Expected ${new Date(order.expectedDeliveryDate).toLocaleDateString()}` : ""}</p></> : <p className="text-sm text-muted-foreground">Select an open purchase order to begin.</p>}
              </div>
              <div className="w-full sm:w-[290px]">
                <label className="mb-1.5 block text-xs text-muted-foreground">Change purchase order</label>
                <Select value={orderId} onValueChange={chooseOrder}>
                  <SelectTrigger className="h-11 w-full border-0 bg-background px-3 shadow-none transition-colors hover:bg-accent/60 focus:ring-2 focus:ring-ring"><SelectValue placeholder="Select an open purchase order"/></SelectTrigger>
                  <SelectContent align="end" className="w-[min(420px,calc(100vw-2rem))]">
                    {orders.map(item => <SelectItem key={item.id} value={item.id} className="py-2.5"><span className="flex min-w-0 flex-col items-start gap-1"><span className="font-medium">{item.reference}</span><span className="max-w-full truncate text-xs text-muted-foreground">{item.supplierName}{item.expectedDeliveryDate ? ` · Expected ${new Date(item.expectedDeliveryDate).toLocaleDateString()}` : ""}</span></span></SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {order && <div className="border-t border-border/60 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-muted-foreground">Order received so far</span><span className="font-medium tabular-nums">{orderReceived} of {orderQuantity} units <span className="ml-1 text-muted-foreground">({Math.round(orderProgress)}%)</span></span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${orderProgress}%`}}/></div></div>}
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-5">
              <section className="rounded-lg bg-card p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold">Find an item</h2><p className="mt-1 text-xs text-muted-foreground">Use a handheld scanner, your camera, or enter the barcode.</p></div><ScanLine className="h-5 w-5 text-muted-foreground"/></div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative min-w-0 flex-1"><Barcode className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><input value={barcode} onChange={event => setBarcode(event.target.value)} onKeyDown={event => {if(event.key==="Enter"){event.preventDefault();void findBarcode();}}} placeholder="Scan or type barcode" className="h-10 w-full rounded-md border border-border/70 bg-background pl-9 pr-3 text-sm outline-none transition-all focus:ring-2 focus:ring-ring" aria-label="Product barcode"/></div>
                  <button onClick={() => void findBarcode()} disabled={!orderId || !barcode.trim()} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-40"><ScanLine className="h-4 w-4"/>Find item</button>
                  <button onClick={() => void openCamera()} disabled={!orderId} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition hover:bg-accent disabled:opacity-40"><Barcode className="h-4 w-4"/>Use camera</button>
                </div>
                {scanMessage && <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Info className="h-3.5 w-3.5 shrink-0"/>{scanMessage}</p>}
                {lastScan && <div className="mt-3 grid gap-2 rounded-md border bg-secondary/30 p-3 text-xs sm:grid-cols-3"><div><p className="text-muted-foreground">Barcode</p><p className="mt-1 font-mono font-medium">{lastScan.barcode}</p></div><div><p className="text-muted-foreground">Package scanned</p><p className="mt-1 font-medium">{lastScan.packagingLevel.replaceAll("_"," ")}</p></div><div><p className="text-muted-foreground">Conversion</p><p className="mt-1 font-medium">1 package = {lastScan.unitsPerPackage} units</p></div></div>}
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-medium">Items on this order</h3><span className="text-xs text-muted-foreground">{order?.lines.length ?? 0} products</span></div>
                  {!order ? <div className="rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">Select a purchase order to view its product lines.</div> : order.lines.length === 0 ? <div className="rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">This purchase order has no product lines.</div> : <div className="order-items-scroll max-h-[216px] overflow-y-auto divide-y rounded-md border">{order.lines.map(line => {
                    const active = line.id === selectedLineId;
                    const previouslyReceived = receivedByLine.get(line.id) ?? 0;
                    const remaining = Math.max(0,line.orderedQuantity-previouslyReceived);
                    const queued = receiveLines.find(item => item.purchaseOrderLineId === line.id);
                    return <button key={line.id} onClick={() => chooseLine(line)} className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent/50 ${active ? "bg-accent/40" : "bg-background"}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}><Package className="h-4 w-4"/></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{line.productVariant.product.name} · {line.productVariant.name}</span><span className="mt-1 block text-xs text-muted-foreground">{line.productVariant.sku}</span></span>
                      <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{remaining}</span><span className="text-[11px] text-muted-foreground">of {line.orderedQuantity} left</span></span>
                      {queued && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/>}{active && <Check className="h-4 w-4 shrink-0 text-primary"/>}
                    </button>;
                  })}</div>}
                </div>
              </section>

              <section className="rounded-lg bg-card">
                <div className="border-b border-border/60 px-4 py-4 sm:px-5"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Currently selected</p><h2 className="mt-1 text-base font-semibold">{selectedLine ? selectedLine.productVariant.product.name : "Select a product"}</h2><p className="mt-1 text-xs text-muted-foreground">{selectedLine ? `${selectedLine.productVariant.sku} · ${selectedLine.productVariant.name}` : "Choose an item from the purchase order above."}</p></div>
                {selectedLine && activeLine && <div className="space-y-4 p-4 sm:p-5">
                  <div className="grid grid-cols-3 gap-3 rounded-md bg-secondary/50 p-3"><div><p className="text-[11px] text-muted-foreground">Ordered</p><p className="mt-1 text-lg font-semibold tabular-nums">{selectedLine.orderedQuantity}</p></div><div><p className="text-[11px] text-muted-foreground">Received</p><p className="mt-1 text-lg font-semibold tabular-nums">{receivedByLine.get(selectedLine.id) ?? 0}</p></div><div><p className="text-[11px] text-muted-foreground">Still expected</p><p className="mt-1 text-lg font-semibold tabular-nums">{Math.max(0,selectedLine.orderedQuantity-(receivedByLine.get(selectedLine.id) ?? 0))}</p></div></div>
                  <div className="mb-1 flex items-center justify-between"><h3 className="text-sm font-semibold">What arrived today?</h3><span className="text-xs text-muted-foreground">Enter whole units</span></div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="space-y-1.5"><span className="text-xs font-medium">Delivered</span><input type="number" min="1" step="1" value={activeLine.deliveredQuantity} onChange={event => updateActive({deliveredQuantity:event.target.value,acceptedQuantity:String(Math.max(0,Number(event.target.value)-activeDamaged))})} className="h-10 w-full rounded-md border bg-background px-3 text-sm"/></label>
                    <label className="space-y-1.5"><span className="text-xs font-medium">Accepted</span><input type="number" min="0" step="1" value={activeLine.acceptedQuantity} onChange={event => updateActive({acceptedQuantity:event.target.value})} className="h-10 w-full rounded-md border bg-background px-3 text-sm"/></label>
                    <label className="space-y-1.5"><span className="text-xs font-medium">Damaged</span><input type="number" min="0" step="1" value={activeLine.damagedQuantity} onChange={event => updateActive({damagedQuantity:event.target.value,acceptedQuantity:String(Math.max(0,activeDelivered-Number(event.target.value)))})} className="h-10 w-full rounded-md border bg-background px-3 text-sm"/></label>
                  </div>
                  <div className="flex items-center justify-between rounded-md border px-3 py-2.5"><div><p className="text-xs font-medium">Quantity reconciliation</p><p className="mt-0.5 text-[11px] text-muted-foreground">Delivered = accepted + damaged</p></div><span className={`inline-flex items-center gap-1.5 text-xs font-medium ${activeValid ? "text-emerald-600" : "text-destructive"}`}>{activeValid ? <Check className="h-3.5 w-3.5"/> : <AlertCircle className="h-3.5 w-3.5"/>}{activeValid ? "Balanced" : "Check quantities"}</span></div>
                  {activeDamaged > 0 && <label className="block space-y-1.5"><span className="flex items-center gap-2 text-xs font-medium"><ShieldAlert className="h-3.5 w-3.5 text-amber-600"/>Why are these units damaged? <span className="text-destructive">*</span></span><textarea value={activeLine.damageReason} onChange={event => updateActive({damageReason:event.target.value})} rows={2} placeholder="Briefly describe the damage found" className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm"/><span className="text-[11px] text-muted-foreground">Damaged units are kept out of available stock.</span></label>}
                  {(selectedLine.productVariant.product.category?.requiresBatchTracking || selectedLine.productVariant.product.category?.requiresExpiryTracking) && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5"><span className="text-xs font-medium">Batch / lot number {selectedLine.productVariant.product.category?.requiresBatchTracking || selectedLine.productVariant.product.category?.requiresExpiryTracking ? "*" : ""}</span><input value={activeLine.batchNumber} onChange={event => updateActive({batchNumber:event.target.value})} className="h-10 w-full rounded-md border bg-background px-3 text-sm" placeholder="Enter batch number"/></label>{selectedLine.productVariant.product.category?.requiresExpiryTracking && <label className="space-y-1.5"><span className="text-xs font-medium">Expiry date *</span><input type="date" value={activeLine.expiryDate} onChange={event => updateActive({expiryDate:event.target.value})} className="h-10 w-full rounded-md border bg-background px-3 text-sm"/></label>}</div>}
                  {selectedLine.productVariant.product.category?.requiresSerialTracking && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5"><span className="text-xs font-medium">Accepted serial numbers *</span><textarea rows={3} value={activeLine.acceptedSerialNumbers} onChange={event => updateActive({acceptedSerialNumbers:event.target.value})} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="One serial per line"/></label><label className="space-y-1.5"><span className="text-xs font-medium">Damaged serial numbers</span><textarea rows={3} value={activeLine.damagedSerialNumbers} onChange={event => updateActive({damagedSerialNumbers:event.target.value})} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="One serial per line"/></label></div>}
                  <div className="flex flex-col gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">PO unit cost: <span className="font-medium text-foreground">{formatMoney(Number(selectedLine.unitCost),order?.currency)}</span></p><button disabled={!activeValid} onClick={addActiveLine} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"><Check className="h-4 w-4"/>Add item to receipt</button></div>
                </div>}
              </section>
            </div>

            <aside className="space-y-4 xl:sticky xl:top-20">
              <section className="rounded-lg bg-card">
                <div className="border-b border-border/60 p-4"><h2 className="font-semibold">Receipt at a glance</h2><p className="mt-1 text-xs text-muted-foreground">Current receipt summary</p></div>
                <div className="space-y-3 p-4">
                  <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Delivered</span><span className="font-medium tabular-nums">{totals.delivered}</span></div>
                  <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Accepted for staging</span><span className="font-medium tabular-nums text-emerald-600">{totals.accepted}</span></div>
                  <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Damaged to quarantine</span><span className="font-medium tabular-nums text-amber-600">{totals.damaged}</span></div>
                  <div className="border-t border-border/60 pt-3"><p className="text-xs text-muted-foreground">Products in this receipt</p><p className="mt-1 text-xl font-semibold tabular-nums">{receiveLines.length}</p></div>
                </div>
              </section>

              <section className="rounded-lg bg-card p-4">
                <div className="flex items-center gap-2"><Truck className="h-4 w-4 text-muted-foreground"/><h3 className="text-sm font-semibold">Receipt details</h3></div>
                <label className="mt-3 block space-y-1.5"><span className="text-xs font-medium">Goods receipt reference</span><input value={receiptNumber} onChange={event => setReceiptNumber(event.target.value)} placeholder="GRN-2026-0001" className="h-10 w-full rounded-md border bg-background px-3 text-sm"/></label>
                <div className="mt-3 space-y-2"><span className="block text-xs font-medium">Receiving warehouse</span><div className="max-h-36 space-y-2 overflow-y-auto">{warehouses.map(item => <button key={item.id} type="button" onClick={() => {setWarehouseId(item.id);setReceivingLocationId(item.locations.find(location=>location.type==="RECEIVING")?.id ?? "");setQuarantineLocationId(item.locations.find(location=>location.type==="QUARANTINE")?.id ?? "");}} className={`flex w-full items-center justify-between rounded-md border p-2.5 text-left ${warehouseId===item.id ? "border-primary bg-primary/[0.04]" : "bg-background"}`}><span><span className="block text-xs font-medium">{item.name}</span><span className="block text-[10px] text-muted-foreground">{item.code}</span></span>{warehouseId===item.id && <CheckCircle2 className="h-4 w-4 text-primary"/>}</button>)}</div></div>
                <div className="mt-3 space-y-2"><span className="block text-xs font-medium">Receiving location</span><div className="flex flex-wrap gap-2">{receivingLocations.map(location=><button key={location.id} type="button" onClick={()=>setReceivingLocationId(location.id)} className={`rounded-md border px-2.5 py-2 text-left text-xs ${receivingLocationId===location.id ? "border-primary bg-primary/[0.05]" : "bg-background"}`}>{location.name}{receivingLocationId===location.id && <Check className="ml-1 inline h-3 w-3"/>}</button>)}</div>{!receivingLocations.length && <p className="text-xs text-muted-foreground">No receiving locations configured.</p>}</div>
                <div className="mt-3 space-y-2"><span className="block text-xs font-medium">Quarantine location</span><div className="flex flex-wrap gap-2">{quarantineLocations.map(location=><button key={location.id} type="button" onClick={()=>setQuarantineLocationId(location.id)} className={`rounded-md border px-2.5 py-2 text-left text-xs ${quarantineLocationId===location.id ? "border-amber-500 bg-amber-500/[0.05]" : "bg-background"}`}>{location.name}{quarantineLocationId===location.id && <Check className="ml-1 inline h-3 w-3"/>}</button>)}</div>{!quarantineLocations.length && <p className="text-xs text-muted-foreground">No quarantine locations configured.</p>}</div>
                <label className="mt-3 block space-y-1.5"><span className="text-xs font-medium">Receipt notes</span><textarea value={notes} onChange={event=>setNotes(event.target.value)} rows={2} placeholder="Optional notes" className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm"/></label>
                <button disabled={!order || !receiveLines.length || !receiptNumber.trim() || !warehouse || !receivingLocation || !quarantineLocation || saving} onClick={()=>setReviewOpen(true)} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-40"><Package className="h-4 w-4"/>{saving ? "Recording…" : "Review receipt"}</button>
              </section>

              <section className="rounded-lg bg-card p-4">
                <div className="flex items-center gap-2"><Truck className="h-4 w-4 text-muted-foreground"/><h3 className="text-sm font-semibold">A note on receiving</h3></div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">Barcode scanning identifies products on the selected purchase order. Accepted units remain staged for inspection and putaway; damaged units are recorded separately in quarantine.</p>
              </section>
              <section className="rounded-lg bg-card p-4">
                <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Recently received</h3><p className="mt-1 text-xs text-muted-foreground">Latest goods receipts</p></div><Link href="/goods-receipt-history" className="shrink-0 text-xs font-medium text-primary hover:underline">View history</Link></div>
                {receipts.length ? <div className="max-h-[300px] space-y-2 overflow-y-auto">{receipts.slice(0,6).map(receipt=><div key={receipt.id} className="rounded-md bg-background/70 p-3"><div className="flex items-center justify-between gap-2"><span className="truncate text-xs font-medium">{receipt.purchaseOrder?.supplierName ?? "Supplier"}</span><span className="text-[10px] text-muted-foreground">{new Date(receipt.receivedAt).toLocaleDateString()}</span></div><p className="mt-1 text-xs text-muted-foreground">{receipt.receiptNumber} · {receipt.purchaseOrder?.reference ?? "Purchase order"}</p><p className="mt-1 text-[11px] text-muted-foreground">{receipt.lines.reduce((sum,line)=>sum+line.deliveredQuantity,0)} units received</p></div>)}</div> : <p className="text-xs text-muted-foreground">No goods receipts recorded yet.</p>}
              </section>
            </aside>
          </div>
          <div className="rounded-lg bg-card p-4"><div className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-600"/><h3 className="text-sm font-semibold">How receiving stays safe</h3></div><p className="mt-2 text-xs leading-5 text-muted-foreground">A barcode scan identifies a product; it does not change stock. Goods are recorded against the selected purchase order. Accepted units remain staged until inspection and putaway, while damaged units are quarantined. The backend validates and records the receipt automatically.</p></div>
        </>
      )}

      {cameraOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="camera-title"><div className="w-full max-w-xl rounded-xl bg-background p-4 shadow-xl"><div className="mb-3 flex items-center justify-between"><div><h2 id="camera-title" className="font-semibold">Scan product barcode</h2><p className="mt-1 text-xs text-muted-foreground">Hold the barcode steady inside the camera frame.</p></div><button onClick={closeCamera} className="rounded-md p-2 text-muted-foreground hover:bg-accent" aria-label="Close camera"><X className="h-5 w-5"/></button></div>{cameraError ? <p className="rounded-md bg-secondary p-4 text-sm text-muted-foreground">{cameraError}</p> : <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full rounded-lg bg-black object-cover"/>}<div className="mt-3 flex justify-end"><button onClick={closeCamera} className="rounded-md border px-4 py-2 text-sm hover:bg-accent">Close scanner</button></div></div></div>}

      {reviewOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="receipt-review-title"><div className="w-full max-w-xl rounded-xl bg-background shadow-xl"><div className="flex items-start justify-between border-b p-5"><div><span className="text-xs font-medium text-muted-foreground">RECEIPT REVIEW</span><h2 id="receipt-review-title" className="mt-1 text-lg font-semibold">Review this delivery</h2><p className="mt-1 text-xs text-muted-foreground">Check the receipt lines and destination details before recording.</p></div><button onClick={()=>setReviewOpen(false)} className="rounded-md p-1 text-muted-foreground hover:bg-accent" aria-label="Close review"><X className="h-5 w-5"/></button></div><div className="max-h-[65vh] space-y-4 overflow-y-auto p-5 text-sm">{error && <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}<div className="flex justify-between gap-4"><span className="text-muted-foreground">Purchase order</span><span className="font-medium">{order?.reference}</span></div><div className="flex justify-between gap-4"><span className="text-muted-foreground">Supplier</span><span className="font-medium">{order?.supplierName}</span></div><div className="flex justify-between gap-4"><span className="text-muted-foreground">Warehouse</span><span className="font-medium">{warehouse?.name}</span></div><div className="flex justify-between gap-4"><span className="text-muted-foreground">Receiving location</span><span className="font-medium">{receivingLocation?.name}</span></div><div className="flex justify-between gap-4"><span className="text-muted-foreground">Quarantine location</span><span className="font-medium">{quarantineLocation?.name}</span></div><div className="divide-y rounded-md border">{receiveLines.map(line=>{const product=order?.lines.find(item=>item.id===line.purchaseOrderLineId);return <div key={line.purchaseOrderLineId} className="p-3"><p className="font-medium">{product?.productVariant.product.name} · {product?.productVariant.name}</p><p className="mt-1 text-xs text-muted-foreground">Delivered {line.deliveredQuantity} · Accepted {line.acceptedQuantity} · Damaged {line.damagedQuantity}</p>{line.batchNumber && <p className="mt-1 text-xs text-muted-foreground">Batch {line.batchNumber}{line.expiryDate ? ` · Expires ${line.expiryDate}` : ""}</p>}</div>})}</div><p className="text-xs text-muted-foreground">Accepted units will be staged for inspection and putaway. Damaged units will be recorded in quarantine.</p></div><div className="flex flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:justify-end"><button onClick={()=>setReviewOpen(false)} disabled={saving} className="h-10 rounded-md border px-4 text-sm">Keep editing</button><button onClick={()=>void submit()} disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">{saving ? <RefreshCw className="h-4 w-4 animate-spin"/> : <CheckCircle2 className="h-4 w-4"/>}{saving ? "Recording receipt…" : "Confirm and record receipt"}</button></div></div></div>}
      <style jsx global>{`.order-items-scroll{scrollbar-width:thin;scrollbar-color:rgba(160,160,160,.72) rgba(255,255,255,.055);scrollbar-gutter:stable}.order-items-scroll::-webkit-scrollbar{width:9px}.order-items-scroll::-webkit-scrollbar-track{background:rgba(255,255,255,.055);border-radius:999px}.order-items-scroll::-webkit-scrollbar-thumb{background:rgba(160,160,160,.72);border:2px solid transparent;border-radius:999px;background-clip:padding-box}.order-items-scroll::-webkit-scrollbar-thumb:hover{background:rgba(190,190,190,.9);background-clip:padding-box}`}</style>
    </main>
  );
}