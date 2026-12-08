"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, ClipboardList,
  FileText, Package, PackageCheck, Plus, Printer, ScanLine, Search, ShieldCheck,
  Truck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type PickLine = { id: string; name: string; sku: string; variant: string; location: string; ordered: number; picked: number; discrepancy?: { type: string; quantity: number; note: string; proposal: string; resolution: string } };
type Parcel = { id: string; reference: string; items: { lineId: string; quantity: number }[]; status: "Packing" | "Packed"; weight: string; checks: { items: boolean; condition: boolean; seal: boolean; address: boolean } };
type WarehouseOrder = { id: string; number: string; customer: string; address: string; placedAt: string; assignedTo: string; status: "Ready to pick" | "Picking" | "Picked" | "Packing" | "Packed"; lines: PickLine[]; packages: Parcel[]; activity: string[] };

const seedOrders: WarehouseOrder[] = [
  { id: "wh-1", number: "CCB-10482", customer: "Amara Okafor", address: "12 Aminu Kano Crescent, Wuse 2, Abuja", placedAt: "07 Dec · 10:42", assignedTo: "Unassigned", status: "Ready to pick", lines: [
    { id: "li-1", name: "Classic Court Sneakers", sku: "SHO-CCS-WHT-38", variant: "White / EU 38", location: "A-03 · Shelf 2 · Bin 08", ordered: 2, picked: 0 },
    { id: "li-2", name: "Everyday Leather Tote", sku: "BAG-ELT-BLK", variant: "Black / Standard", location: "B-01 · Shelf 1 · Bin 04", ordered: 1, picked: 0 },
  ], packages: [], activity: ["Order released from review"] },
  { id: "wh-2", number: "CCB-10481", customer: "Daniel Ibrahim", address: "4 Gana Street, Maitama, Abuja", placedAt: "07 Dec · 09:18", assignedTo: "Ada Okafor", status: "Picking", lines: [
    { id: "li-3", name: "Everyday Leather Tote", sku: "BAG-ELT-BLK", variant: "Black / Standard", location: "B-01 · Shelf 1 · Bin 04", ordered: 1, picked: 1 },
    { id: "li-4", name: "Minimalist Wristwatch", sku: "ACC-MWW-SLV", variant: "Silver", location: "C-02 · Shelf 3 · Bin 11", ordered: 1, picked: 0 },
  ], packages: [], activity: ["Picking started · Ada Okafor"] },
  { id: "wh-3", number: "CCB-10479", customer: "Zainab Bello", address: "18 Adetokunbo Ademola Crescent, Wuse 2, Abuja", placedAt: "06 Dec · 16:05", assignedTo: "Samuel Eze", status: "Packing", lines: [
    { id: "li-5", name: "Studio Crossbody Bag", sku: "BAG-SCB-CRM", variant: "Cream", location: "B-04 · Shelf 2 · Bin 03", ordered: 1, picked: 1 },
    { id: "li-6", name: "Essential Cotton Shirt", sku: "APP-ECS-WHT-M", variant: "White / Medium", location: "D-01 · Shelf 4 · Bin 02", ordered: 2, picked: 2 },
  ], packages: [{ id: "pkg-1", reference: "PKG-10479-01", items: [{ lineId: "li-5", quantity: 1 }, { lineId: "li-6", quantity: 2 }], status: "Packing", weight: "1.4", checks: { items: true, condition: false, seal: false, address: true } }], activity: ["Picking verified · Samuel Eze", "Package created"] },
  { id: "wh-4", number: "CCB-10476", customer: "Tunde Adeyemi", address: "22 Usuma Street, Maitama, Abuja", placedAt: "06 Dec · 12:31", assignedTo: "Unassigned", status: "Picked", lines: [
    { id: "li-7", name: "Wireless Noise-Cancelling Headphones", sku: "AUD-HDP-001", variant: "Midnight Black", location: "C-03 · Shelf 1 · Bin 06", ordered: 1, picked: 1 },
  ], packages: [], activity: ["All items picked and verified"] },
];

const staff = ["Unassigned", "Richard James", "Ada Okafor", "Samuel Eze", "Fatima Bello"];
const statusStyle: Record<WarehouseOrder["status"], string> = {
  "Ready to pick": "bg-blue-500/10 text-blue-600",
  Picking: "bg-amber-500/10 text-amber-600",
  Picked: "bg-emerald-500/10 text-emerald-600",
  Packing: "bg-violet-500/10 text-violet-600",
  Packed: "bg-emerald-500/10 text-emerald-600",
};

export default function WarehouseFulfillmentPage() {
  const [orders, setOrders] = useState(seedOrders);
  const [selectedId, setSelectedId] = useState(seedOrders[0].id);
  const [queue, setQueue] = useState("All");
  const [search, setSearch] = useState("");
  const [workView, setWorkView] = useState<"All tasks" | "My tasks" | "Unassigned">("All tasks");
  const [scanValue, setScanValue] = useState("");
  const [scanFeedback, setScanFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [nextPickLineId, setNextPickLineId] = useState<string | null>(null);
  const [discrepancyLine, setDiscrepancyLine] = useState<string | null>(null);
  const [discrepancyType, setDiscrepancyType] = useState("Missing");
  const [discrepancyQty, setDiscrepancyQty] = useState("1");
  const [discrepancyNote, setDiscrepancyNote] = useState("");
  const [resolution, setResolution] = useState("Re-pick");
  const [packageDraft, setPackageDraft] = useState<Record<string, string>>({});
  const [packingChecks, setPackingChecks] = useState<Record<string, Parcel["checks"]>>({});
  const [printTarget, setPrintTarget] = useState<{ orderId: string; packageId?: string; kind: "slip" | "label" } | null>(null);
  const [showDiscrepancy, setShowDiscrepancy] = useState(false);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const selected = orders.find((order) => order.id === selectedId) ?? orders[0];
  const visibleOrders = useMemo(() => orders.filter((order) => {
    const matchesQueue = queue === "All" || order.status === queue;
    const matchesWorkView = workView === "All tasks" || (workView === "My tasks" && order.assignedTo === "Richard James") || (workView === "Unassigned" && order.assignedTo === "Unassigned");
    const term = search.trim().toLowerCase();
    return matchesQueue && matchesWorkView && (!term || [order.number, order.customer, order.assignedTo, ...order.lines.map((line) => line.sku)].some((value) => value.toLowerCase().includes(term)));
  }), [orders, queue, search, workView]);
  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / pageSize));
  const pagedOrders = visibleOrders.slice((page - 1) * pageSize, page * pageSize);
  const detailOrder = detailOrderId ? orders.find((order) => order.id === detailOrderId) : null;

  const updateOrder = (id: string, updater: (order: WarehouseOrder) => WarehouseOrder) =>
    setOrders((current) => current.map((order) => order.id === id ? updater(order) : order));

  const pickedCount = selected.lines.reduce((sum, line) => sum + line.picked, 0);
  const orderedCount = selected.lines.reduce((sum, line) => sum + line.ordered, 0);
  const unresolved = selected.lines.some((line) => line.discrepancy && !["Re-pick completed", "Approved partial", "Line cancelled"].includes(line.discrepancy.resolution));
  const remainingForPackages = (lineId: string) => {
    const line = selected.lines.find((item) => item.id === lineId);
    const allocated = selected.packages.reduce((sum, parcel) => sum + parcel.items.filter((item) => item.lineId === lineId).reduce((n, item) => n + item.quantity, 0), 0);
    return Math.max(0, (line?.picked ?? 0) - allocated);
  };

  const startPicking = () => updateOrder(selected.id, (order) => ({ ...order, status: "Picking", activity: ["Picking started · Current warehouse operator", ...order.activity] }));
  const scanPickedItem = () => {
    const code = scanValue.trim().toLowerCase();
    if (!code) return;
    if (selected.status === "Ready to pick") {
      setScanFeedback({ type: "error", message: "Start picking this order before scanning items." });
      return;
    }
    const line = selected.lines.find((item) => item.sku.toLowerCase() === code);
    if (!line) {
      const looksLikeOrderNumber = /^ccb[-\s]?\d+$/i.test(scanValue.trim());
      setScanFeedback({ type: "error", message: looksLikeOrderNumber ? "That is an order number, not a product barcode. Scan the barcode on the product or enter its SKU shown below." : "No matching product on this order. Check the product barcode or SKU and try again." });
      return;
    }
    if (line.picked >= line.ordered) {
      setScanFeedback({ type: "error", message: "The required quantity for this item has already been picked." });
      return;
    }
    updateOrder(selected.id, (order) => ({ ...order, status: "Picking", lines: order.lines.map((item) => item.id === line.id ? { ...item, picked: item.picked + 1 } : item), activity: [`Barcode scan confirmed · ${line.sku} · ${line.picked + 1}/${line.ordered} picked`, ...order.activity] }));
    const nextLine = selected.lines.find((item) => item.id !== line.id && item.picked < item.ordered);
    setNextPickLineId(nextLine?.id ?? null);
    setScanFeedback({ type: "success", message: `${line.name} confirmed · ${line.picked + 1} of ${line.ordered}. ${nextLine ? `Next: ${nextLine.name} · ${nextLine.location}` : "All order items are picked. Confirm picking when ready."}` });
    setScanValue("");
  };
  const updatePicked = (lineId: string, value: number) => updateOrder(selected.id, (order) => ({ ...order, status: "Picking", lines: order.lines.map((line) => line.id === lineId ? { ...line, picked: Math.max(0, Math.min(line.ordered, value)) } : line) }));
  const recordDiscrepancy = () => {
    if (!discrepancyLine || !discrepancyNote.trim()) return;
    const qty = Math.max(1, Math.min(Number(discrepancyQty) || 1, selected.lines.find((line) => line.id === discrepancyLine)?.ordered ?? 1));
    updateOrder(selected.id, (order) => ({ ...order, status: "Picking", lines: order.lines.map((line) => line.id === discrepancyLine ? { ...line, discrepancy: { type: discrepancyType, quantity: qty, note: discrepancyNote.trim(), proposal: resolution, resolution: "Pending" } } : line), activity: [`Discrepancy recorded · ${discrepancyType} · ${discrepancyNote.trim()}`, ...order.activity] }));
    setShowDiscrepancy(false); setDiscrepancyLine(null); setDiscrepancyNote(""); setDiscrepancyQty("1"); setResolution("Re-pick");
  };
  const resolveDiscrepancy = (lineId: string, next: string) => updateOrder(selected.id, (order) => ({ ...order, lines: order.lines.map((line) => line.id === lineId && line.discrepancy ? { ...line, discrepancy: { ...line.discrepancy, resolution: next } } : line), activity: [`Discrepancy resolution · ${next}`, ...order.activity] }));
  const completePicking = () => {
    if (unresolved || selected.lines.some((line) => line.picked !== line.ordered && (!line.discrepancy || !["Approved partial", "Line cancelled"].includes(line.discrepancy.resolution)))) return;
    updateOrder(selected.id, (order) => ({ ...order, status: "Picked", activity: ["Picking confirmed · All quantities reconciled", ...order.activity] }));
  };
  const allocatePackage = () => {
    const items = selected.lines.map((line) => ({ lineId: line.id, quantity: Number(packageDraft[line.id] || 0) })).filter((item) => item.quantity > 0);
    if (!items.length || items.some((item) => item.quantity > remainingForPackages(item.lineId))) return;
    const nextNumber = selected.packages.length + 1;
    const parcel: Parcel = { id: `pkg-${selected.id}-${nextNumber}`, reference: `PKG-${selected.number.slice(-5)}-${String(nextNumber).padStart(2, "0")}`, items, status: "Packing", weight: "", checks: { items: false, condition: false, seal: false, address: false } };
    updateOrder(selected.id, (order) => ({ ...order, status: "Packing", packages: [...order.packages, parcel], activity: [`Package ${parcel.reference} allocated`, ...order.activity] }));
    setPackageDraft({});
  };
  const updateCheck = (packageId: string, key: keyof Parcel["checks"], value: boolean) => {
    setPackingChecks((current) => ({ ...current, [packageId]: { ...(current[packageId] ?? selected.packages.find((pkg) => pkg.id === packageId)?.checks ?? { items: false, condition: false, seal: false, address: false }), [key]: value } }));
  };
  const markPacked = (packageId: string) => {
    const parcel = selected.packages.find((pkg) => pkg.id === packageId);
    const checks = packingChecks[packageId] ?? parcel?.checks;
    if (!parcel || !checks || !Object.values(checks).every(Boolean)) return;
    updateOrder(selected.id, (order) => {
      const packages = order.packages.map((pkg) => pkg.id === packageId ? { ...pkg, status: "Packed" as const, checks } : pkg);
      const allPickedAllocated = order.lines.every((line) => packages.reduce((sum, pkg) => sum + pkg.items.filter((item) => item.lineId === line.id).reduce((n, item) => n + item.quantity, 0), 0) === line.picked);
      const allPackagesPacked = packages.length > 0 && packages.every((pkg) => pkg.status === "Packed");
      return { ...order, status: allPickedAllocated && allPackagesPacked ? "Packed" : "Packing", packages, activity: [`Package ${parcel.reference} packed and verified`, ...order.activity] };
    });
  };

  const printData = printTarget ? orders.find((order) => order.id === printTarget.orderId) : null;
  const printPackage = printData?.packages.find((pkg) => pkg.id === printTarget?.packageId);

  return (
    <div className="space-y-5 pb-10">
      <style jsx global>{`
        .warehouse-print { display: none; }
        @media print {
          body * { visibility: hidden !important; }
          .warehouse-print, .warehouse-print * { visibility: visible !important; }
          .warehouse-print { display: block; position: absolute; inset: 0; width: 100%; padding: 24px; background: white !important; color: black !important; }
          .warehouse-print-label { width: 4in; min-height: 6in; border: 1px solid #111; padding: 18px; }
        }
      `}</style>
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div><div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><PackageCheck size={15}/> Operations <span>/</span> Warehouse fulfilment</div><h1 className="text-2xl font-semibold tracking-tight">Warehouse fulfilment</h1><p className="mt-1 text-sm text-muted-foreground">Pick, reconcile, pack and prepare each parcel for dispatch.</p></div>
        <span className="rounded-full bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600">Preview mode · sample data</span>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 print:hidden">
        {[
          { label: "Ready to pick", value: orders.filter((order) => order.status === "Ready to pick").length, icon: ScanLine },
          { label: "Picking", value: orders.filter((order) => order.status === "Picking").length, icon: Package },
          { label: "Picked", value: orders.filter((order) => order.status === "Picked").length, icon: CheckCircle2 },
          { label: "Packing", value: orders.filter((order) => order.status === "Packing" || order.status === "Packed").length, icon: PackageCheck },
        ].map((stat) => { const Icon = stat.icon; return <div key={stat.label} className="rounded-xl bg-card p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>{stat.label}</span><Icon size={16}/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{stat.value}</p></div>; })}
      </div>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] print:hidden">
        <section className="min-w-0 self-start overflow-hidden rounded-2xl bg-card">
          <div className="border-b border-border/60 p-4">
            <div className="mb-3 flex flex-wrap gap-2">{(["All tasks", "My tasks", "Unassigned"] as const).map((item) => <button key={item} type="button" onClick={() => { setWorkView(item); setPage(1); }} className={`rounded-lg px-3 py-2 text-xs font-semibold ${workView === item ? "bg-[#0D62F1] text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>{item}</button>)}</div>
            <div className="flex flex-wrap gap-2">{["All", "Ready to pick", "Picking", "Picked", "Packing", "Packed"].map((item) => <button key={item} type="button" onClick={() => { setQueue(item); setPage(1); }} className={`rounded-lg px-3 py-2 text-xs font-medium ${queue === item ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{item}</button>)}</div>
            <div className="relative mt-3"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search order, customer, staff or SKU" className="h-10 w-full rounded-xl border border-border/70 bg-background pl-9 pr-3 text-sm outline-none transition focus:border-[#0D62F1] focus:ring-2 focus:ring-[#0D62F1]/15"/></div>
          </div>
          <div className="divide-y divide-border/60">
            {pagedOrders.map((order) => <div key={order.id} className={`w-full p-4 transition hover:bg-muted/30 ${selected.id === order.id ? "bg-[#0D62F1]/5" : ""}`}>
              <button type="button" onClick={() => setSelectedId(order.id)} className="w-full text-left">
                <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold">{order.number}</p><p className="mt-1 text-sm">{order.customer}</p><p className="mt-1 text-xs text-muted-foreground">{order.placedAt} · {order.lines.length} lines</p></div><span className="text-sm font-semibold">{order.lines.reduce((sum, line) => sum + line.ordered, 0)} units</span></div>
                <div className="mt-3 flex flex-wrap items-center gap-2"><span className={`rounded-md px-2 py-1 text-[11px] font-medium ${statusStyle[order.status]}`}>{order.status}</span><span className="text-[11px] text-muted-foreground">{order.assignedTo}</span><span className="ml-auto text-[11px] text-muted-foreground">{order.packages.length} packages</span></div>
              </button>
              <div className="mt-2 flex justify-end"><button type="button" onClick={() => setDetailOrderId(order.id)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-[#0D62F1]/50 hover:text-[#0D62F1]">View order details</button></div>
            </div>)}
            {visibleOrders.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 p-4">
              <p className="text-xs text-muted-foreground">Showing {Math.min((page - 1) * pageSize + 1, visibleOrders.length)}–{Math.min(page * pageSize, visibleOrders.length)} of {visibleOrders.length} orders</p>
              <div className="flex items-center gap-2">
                <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}><SelectTrigger className="h-9 w-[105px] rounded-lg border border-border/70 bg-background text-xs"><SelectValue/></SelectTrigger><SelectContent>{[10, 25, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size} / page</SelectItem>)}</SelectContent></Select>
                <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="h-9 rounded-lg border border-border px-3 text-xs disabled:opacity-40">Previous</button>
                <span className="min-w-16 text-center text-xs tabular-nums">Page {page} / {totalPages}</span>
                <button type="button" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={page >= totalPages} className="h-9 rounded-lg border border-border px-3 text-xs disabled:opacity-40">Next</button>
              </div>
            </div>}
            {visibleOrders.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No orders in this queue.</p>}
          </div>
        </section>

        <section className="min-w-0 space-y-4">
          <div className="rounded-2xl bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-muted-foreground">Selected order</p><h2 className="mt-1 text-lg font-semibold">{selected.number}</h2><p className="mt-1 text-xs text-muted-foreground">{selected.customer} · {selected.placedAt}</p></div><Select value={selected.assignedTo} onValueChange={(value) => updateOrder(selected.id, (order) => ({ ...order, assignedTo: value, activity: [`Assigned to ${value}`, ...order.activity] }))}><SelectTrigger className="h-10 w-48 rounded-xl border border-border/70 bg-background text-sm shadow-none transition hover:border-[#0D62F1]/60 focus:ring-2 focus:ring-[#0D62F1]/15"><SelectValue/></SelectTrigger><SelectContent>{staff.map((person) => <SelectItem key={person} value={person}>{person}</SelectItem>)}</SelectContent></Select></div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3"><div><p className="text-[10px] text-muted-foreground">Picking progress</p><p className="mt-1 text-sm font-semibold tabular-nums">{pickedCount} / {orderedCount} units</p></div><div><p className="text-[10px] text-muted-foreground">Packages</p><p className="mt-1 text-sm font-semibold">{selected.packages.length}</p></div></div>
          </div>

          <div className="rounded-2xl bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Pick confirmation</h3>{selected.status === "Ready to pick" && <button type="button" onClick={startPicking} className="rounded-lg bg-[#0D62F1] px-3 py-2 text-xs font-semibold text-white">Start picking</button>}</div>
            {selected.status === "Picking" && <form onSubmit={(event) => { event.preventDefault(); scanPickedItem(); }} className="mt-4 rounded-xl border border-[#0D62F1]/25 bg-[#0D62F1]/5 p-3">
              <label htmlFor="warehouse-barcode" className="mb-2 flex items-center gap-2 text-sm font-semibold"><ScanLine size={16} className="text-[#0D62F1]"/> Scan product barcode</label>
              <p className="mb-2 text-[11px] text-muted-foreground">Scan the barcode on the product, not the order number. In this preview, enter the product SKU shown on the item card.</p>
              <div className="flex gap-2"><input id="warehouse-barcode" autoFocus autoComplete="off" value={scanValue} onChange={(event) => setScanValue(event.target.value)} placeholder="Scan or enter SKU / barcode" className="h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-[#0D62F1] focus:ring-2 focus:ring-[#0D62F1]/15"/><button type="submit" disabled={!scanValue.trim()} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white disabled:opacity-40"><Check size={15}/>Confirm</button></div>
              {scanFeedback && <p role="status" className={`mt-2 text-xs font-medium ${scanFeedback.type === "success" ? "text-emerald-600" : "text-rose-500"}`}>{scanFeedback.message}</p>}
            </form>}
            <div className="mt-3 space-y-3">{selected.lines.map((line) => <div key={line.id} className={`rounded-xl p-3 transition ${nextPickLineId === line.id ? "bg-[#0D62F1]/10 ring-1 ring-[#0D62F1]/30" : "bg-muted/35"}`}>
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold">{line.name}</p><p className="mt-1 text-xs text-muted-foreground">{line.variant} · {line.sku}</p><p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#0D62F1]"><Package size={12}/>{line.location}</p></div><span className="shrink-0 text-xs font-semibold">Ordered ×{line.ordered}</span></div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">Picked</span><input aria-label={`Picked quantity for ${line.name}`} type="number" min="0" max={line.ordered} value={line.picked} onChange={(event) => updatePicked(line.id, Number(event.target.value))} disabled={selected.status === "Ready to pick" || selected.status === "Picked" || selected.status === "Packing" || selected.status === "Packed"} className="h-9 w-16 rounded-lg border border-border bg-background text-center text-sm font-semibold tabular-nums outline-none focus:border-[#0D62F1] disabled:opacity-50"/><span className="text-xs text-muted-foreground">/ {line.ordered}</span></div><button type="button" onClick={() => { setDiscrepancyLine(line.id); setShowDiscrepancy(true); }} disabled={selected.status === "Ready to pick" || selected.status === "Picked" || selected.status === "Packing" || selected.status === "Packed"} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-600 disabled:opacity-40"><AlertTriangle size={13}/>Report issue</button></div>
              {line.discrepancy && <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3"><p className="text-xs font-semibold text-amber-700">{line.discrepancy.type} · {line.discrepancy.quantity} unit(s)</p><p className="mt-1 text-xs text-muted-foreground">{line.discrepancy.note}</p><div className="mt-2 flex flex-wrap items-center gap-2"><Select value={line.discrepancy.resolution} onValueChange={(value) => resolveDiscrepancy(line.id, value)}><SelectTrigger className="h-9 w-48 rounded-lg border border-border/70 bg-background text-xs shadow-none focus:ring-2 focus:ring-[#0D62F1]/15"><SelectValue/></SelectTrigger><SelectContent className="z-[120]">{["Pending", "Re-pick completed", "Approved partial", "Line cancelled", "Customer approval pending"].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select><span className="text-[10px] text-muted-foreground">Resolution</span></div></div>}
            </div>)}</div>
            {(selected.status === "Picking" || selected.status === "Ready to pick") && <button type="button" onClick={completePicking} disabled={unresolved || selected.lines.some((line) => line.picked !== line.ordered && (!line.discrepancy || line.discrepancy.resolution === "Pending"))} className="mt-4 h-10 w-full rounded-lg bg-[#0D62F1] text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Confirm picking</button>}
          </div>

          {(selected.status === "Picked" || selected.status === "Packing" || selected.status === "Packed") && <div className="rounded-2xl bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Package allocation</h3><span className="text-xs text-muted-foreground">{selected.packages.length} parcels</span></div>
            <div className="mt-3 space-y-2">{selected.lines.map((line) => <div key={line.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 p-3"><div className="min-w-0"><p className="text-xs font-medium">{line.name}</p><p className="text-[10px] text-muted-foreground">{line.sku} · {remainingForPackages(line.id)} unallocated</p></div><input aria-label={`Allocate ${line.name} to new package`} type="number" min="0" max={remainingForPackages(line.id)} value={packageDraft[line.id] ?? ""} onChange={(event) => setPackageDraft((current) => ({ ...current, [line.id]: event.target.value }))} className="h-9 w-20 rounded-lg bg-background px-2 text-center text-sm"/></div>)}</div>
            <button type="button" onClick={allocatePackage} disabled={!selected.lines.some((line) => Number(packageDraft[line.id] || 0) > 0) || selected.lines.some((line) => Number(packageDraft[line.id] || 0) > remainingForPackages(line.id))} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0D62F1] text-sm font-semibold text-white disabled:opacity-40"><Plus size={15}/>Create package</button>
            {selected.packages.map((parcel) => {
              const checks = packingChecks[parcel.id] ?? parcel.checks;
              const allAllocated = parcel.items.map((item) => selected.lines.find((line) => line.id === item.lineId)?.name ?? "Item").join(", ");
              return <div key={parcel.id} className="mt-4 rounded-xl border border-border/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{parcel.reference}</p><p className="text-[10px] text-muted-foreground">{allAllocated}</p></div><span className={`rounded-md px-2 py-1 text-[10px] font-medium ${parcel.status === "Packed" ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"}`}>{parcel.status}</span></div>
                <label className="mt-3 block text-xs text-muted-foreground">Weight (kg)<input value={parcel.weight} onChange={(event) => updateOrder(selected.id, (order) => ({ ...order, packages: order.packages.map((pkg) => pkg.id === parcel.id ? { ...pkg, weight: event.target.value } : pkg) }))} className="mt-1 h-9 w-full rounded-lg bg-muted/60 px-3 text-sm" placeholder="e.g. 1.2"/></label>
                {parcel.status !== "Packed" && <div className="mt-3 grid grid-cols-2 gap-2">{([{ key: "items", label: "Items & quantities" }, { key: "condition", label: "Condition" }, { key: "seal", label: "Package sealed" }, { key: "address", label: "Delivery address" }] as const).map((item) => <label key={item.key} className="flex items-center gap-2 rounded-lg bg-muted/50 p-2 text-xs"><input type="checkbox" checked={checks[item.key]} onChange={(event) => updateCheck(parcel.id, item.key, event.target.checked)} className="accent-[#0D62F1]"/>{item.label}</label>)}</div>}
                {parcel.status !== "Packed" && <button type="button" onClick={() => markPacked(parcel.id)} disabled={!Object.values(checks).every(Boolean)} className="mt-3 h-9 w-full rounded-lg bg-[#0D62F1] text-xs font-semibold text-white disabled:opacity-40">Verify and mark packed</button>}
                <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => setPrintTarget({ orderId: selected.id, packageId: parcel.id, kind: "slip" })} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium"><FileText size={13}/>Packing slip</button><button type="button" onClick={() => setPrintTarget({ orderId: selected.id, packageId: parcel.id, kind: "label" })} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium"><Printer size={13}/>Package label</button></div>
              </div>;
            })}
          </div>}
          <div className="rounded-2xl bg-card p-4"><h3 className="text-sm font-semibold">Warehouse activity</h3><div className="mt-3 space-y-2">{selected.activity.map((item, index) => <div key={index} className="flex items-start gap-2 text-xs"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600"/><span>{item}</span></div>)}</div></div>
        </section>
      </div>

      {detailOrder && <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-4 print:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailOrderId(null); }}><div role="dialog" aria-modal="true" aria-labelledby="warehouse-order-detail-title" className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs text-muted-foreground">Order details</p><h2 id="warehouse-order-detail-title" className="mt-1 text-xl font-semibold">{detailOrder.number}</h2><p className="mt-1 text-sm text-muted-foreground">{detailOrder.customer} · {detailOrder.placedAt}</p></div><button type="button" onClick={() => setDetailOrderId(null)} aria-label="Close order details" className="rounded-lg p-2 hover:bg-muted"><X size={18}/></button></div><div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3"><div><p className="text-xs text-muted-foreground">Fulfilment status</p><p className="mt-1 text-sm font-semibold">{detailOrder.status}</p></div><div><p className="text-xs text-muted-foreground">Assigned staff</p><p className="mt-1 text-sm font-semibold">{detailOrder.assignedTo}</p></div></div><div className="mt-5"><h3 className="text-sm font-semibold">Delivery address</h3><p className="mt-2 text-sm text-muted-foreground">{detailOrder.address}</p></div><div className="mt-5"><h3 className="text-sm font-semibold">Items and quantities</h3><div className="mt-2 space-y-2">{detailOrder.lines.map((line) => <div key={line.id} className="rounded-xl bg-muted/40 p-3"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{line.name}</p><span className="text-xs font-semibold">Ordered ×{line.ordered}</span></div><p className="mt-1 text-xs text-muted-foreground">{line.variant} · {line.sku}</p><p className="mt-1 text-xs text-muted-foreground">Picked {line.picked} · {line.location}</p>{line.discrepancy && <p className="mt-2 text-xs text-amber-600">Issue: {line.discrepancy.type} · {line.discrepancy.note} · {line.discrepancy.resolution}</p>}</div>)}</div></div><div className="mt-5"><h3 className="text-sm font-semibold">Packages</h3>{detailOrder.packages.length ? <div className="mt-2 space-y-2">{detailOrder.packages.map((parcel) => <div key={parcel.id} className="rounded-xl bg-muted/40 p-3"><div className="flex justify-between gap-3 text-sm"><span className="font-medium">{parcel.reference}</span><span>{parcel.status}</span></div><p className="mt-1 text-xs text-muted-foreground">{parcel.items.map((item) => `${detailOrder.lines.find((line) => line.id === item.lineId)?.name ?? "Item"} ×${item.quantity}`).join(" · ")}</p></div>)}</div> : <p className="mt-2 text-sm text-muted-foreground">No packages allocated yet.</p>}</div><div className="mt-5"><h3 className="text-sm font-semibold">Activity</h3><div className="mt-2 space-y-2">{detailOrder.activity.map((event, index) => <p key={index} className="rounded-lg bg-muted/40 p-3 text-xs">{event}</p>)}</div></div><div className="mt-5 flex justify-end"><button type="button" onClick={() => { setSelectedId(detailOrder.id); setDetailOrderId(null); }} className="h-10 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white">Open in workspace</button></div></div></div>}
      {showDiscrepancy && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 print:hidden"><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Record picking discrepancy</h2><button type="button" onClick={() => setShowDiscrepancy(false)} className="rounded-lg p-2 hover:bg-muted"><X size={18}/></button></div><label className="mt-4 block text-xs font-medium">Issue type<Select value={discrepancyType} onValueChange={setDiscrepancyType}><SelectTrigger className="mt-1 h-11 w-full rounded-xl border border-border/70 bg-background text-sm shadow-none focus:ring-2 focus:ring-[#0D62F1]/15"><SelectValue/></SelectTrigger><SelectContent className="z-[120]">{["Missing", "Damaged", "Wrong item", "Variant mismatch"].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></label><label className="mt-3 block text-xs font-medium">Affected quantity<input type="number" min="1" value={discrepancyQty} onChange={(event) => setDiscrepancyQty(event.target.value)} className="mt-1 h-10 w-full rounded-lg bg-muted px-3 text-sm"/></label><label className="mt-3 block text-xs font-medium">Details<textarea value={discrepancyNote} onChange={(event) => setDiscrepancyNote(event.target.value)} rows={3} className="mt-1 w-full rounded-lg bg-muted px-3 py-2 text-sm" placeholder="Describe what happened…"/></label><label className="mt-3 block text-xs font-medium">Proposed resolution<Select value={resolution} onValueChange={setResolution}><SelectTrigger className="mt-1 h-11 w-full rounded-xl border border-border/70 bg-background text-sm shadow-none focus:ring-2 focus:ring-[#0D62F1]/15"><SelectValue/></SelectTrigger><SelectContent className="z-[120]">{["Re-pick", "Partial fulfilment", "Cancel line / refund", "Customer approval"].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShowDiscrepancy(false)} className="h-10 rounded-lg border border-border px-4 text-sm">Cancel</button><button type="button" onClick={recordDiscrepancy} disabled={!discrepancyNote.trim()} className="h-10 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white disabled:opacity-40">Save discrepancy</button></div></div></div>}

      {printTarget && printData && <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/60 p-4 print:static print:block print:bg-white print:p-0"><div className="w-full max-w-xl rounded-2xl bg-card p-5 print:hidden"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{printTarget.kind === "slip" ? "Packing slip" : "Package label"}</h2><button type="button" onClick={() => setPrintTarget(null)} className="rounded-lg p-2 hover:bg-muted"><X size={18}/></button></div><p className="mt-1 text-xs text-muted-foreground">{printData.number} · {printPackage?.reference}</p><button type="button" onClick={() => window.print()} className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white"><Printer size={15}/>Print</button></div><div className={`warehouse-print ${printTarget.kind === "label" ? "warehouse-print-label" : "mx-auto max-w-xl"}`}><div className="flex items-center justify-between border-b border-black pb-3"><h1 className="text-xl font-bold">ClickClickBuy</h1><span className="text-xs font-semibold">{printTarget.kind === "slip" ? "PACKING SLIP" : "SHIPMENT LABEL"}</span></div><h2 className="mt-5 text-lg font-bold">{printData.number}</h2><p className="mt-1 text-sm">{printData.customer}</p><p className="mt-1 text-sm">{printData.address}</p>{printPackage && <><p className="mt-5 text-sm font-bold">{printPackage.reference}</p><div className="mt-3 space-y-2">{printPackage.items.map((item) => { const line = printData.lines.find((entry) => entry.id === item.lineId); return <div key={item.lineId} className="flex justify-between gap-3 border-b border-gray-300 py-2 text-sm"><span>{line?.name} · {line?.variant}</span><strong>×{item.quantity}</strong></div>; })}</div></>}{printTarget.kind === "label" && <div className="mt-10 border-y-2 border-black py-6 text-center"><p className="text-2xl font-black tracking-widest">{printPackage?.reference}</p><p className="mt-2 text-xs">Carrier / tracking barcode assigned at dispatch</p></div>}</div></div>}
    </div>
  );
}
