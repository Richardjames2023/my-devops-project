"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowDownUp, Boxes, RefreshCw } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type Warehouse = { id: string; code: string; name: string };
type Availability = {
  variantId: string; productName: string; variantName: string; sku: string; category: string;
  onHand: number; reserved: number; quarantine: number; expiredQuantity:number; available: number;
  lowStockThreshold: number; inboundQuantity: number; isLowStock: boolean;
  locations: Array<{ locationCode: string; locationName: string; warehouse: Warehouse; onHand: number; reserved: number; available: number }>;
};
type Replenishment = Availability & { suggestedOrderQuantity: number; replenishmentStatus: string };
type ExpiryBatch = { batchId:string; batchNumber:string; expiryDate:string|null; status:string; productName:string; variantName:string; sku:string; category:string; warehouse:Warehouse; locationCode:string; locationName:string; quantity:number; receivedAt:string };
type Movement = {
  id: string; movementType: string; quantity: number; referenceType: string | null; referenceId: string | null;
  reason: string | null; createdAt: string;
  productVariant: { sku: string; name: string; product: { name: string } };
  sourceLocation: { code: string; warehouse: Warehouse } | null;
  destinationLocation: { code: string; warehouse: Warehouse } | null;
};

export default function InventoryReportsPage() {
  const { request, ready } = useStaffSession();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [replenishment, setReplenishment] = useState<Replenishment[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [movementPage,setMovementPage]=useState(1);
  const [movementPages,setMovementPages]=useState(1);
  const [movementType,setMovementType]=useState("");
  const [movementReference,setMovementReference]=useState("");
  const [movementFrom,setMovementFrom]=useState("");
  const [movementTo,setMovementTo]=useState("");
  const [expiryBatches, setExpiryBatches] = useState<ExpiryBatch[]>([]);
  const [tab, setTab] = useState<"availability" | "replenishment" | "movements" | "expiry">("availability");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const suffix = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : "";
      const movementParams=new URLSearchParams({page:String(movementPage),limit:"50"});
      if(warehouseId)movementParams.set("warehouseId",warehouseId);
      if(movementType)movementParams.set("movementType",movementType);
      if(movementReference.trim())movementParams.set("reference",movementReference.trim());
      if(movementFrom)movementParams.set("from",new Date(movementFrom).toISOString());
      if(movementTo)movementParams.set("to",new Date(movementTo+"T23:59:59").toISOString());
      const [w, a, r, m, x] = await Promise.all([
        request("/api/v1/warehouse/warehouses"),
        request("/api/v1/inventory/availability" + suffix),
        request("/api/v1/inventory/replenishment" + suffix),
        request("/api/v1/inventory/movements?" + movementParams.toString()),
        request("/api/v1/inventory/expiry" + suffix),
      ]);
      const payloads = await Promise.all([w, a, r, m, x].map(response => response.json()));
      const failed = [w, a, r, m, x].findIndex(response => !response.ok);
      if (failed >= 0) throw new Error(payloads[failed].message || "Unable to load inventory reports");
      setWarehouses(payloads[0].warehouses ?? []);
      setAvailability(payloads[1].items ?? []);
      setReplenishment(payloads[2].items ?? []);
      setMovements(payloads[3].items ?? []);
      setMovementPages(payloads[3].pagination?.pages ?? 1);
      setExpiryBatches(payloads[4].items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load inventory reports");
    } finally {
      setLoading(false);
    }
  }, [request, warehouseId, movementPage, movementType, movementReference, movementFrom, movementTo]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const number = (value: number) => new Intl.NumberFormat().format(value);
  const selectedRows = tab === "availability" ? availability : tab === "replenishment" ? replenishment : tab === "expiry" ? expiryBatches : movements;

  return <main className="w-full space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-2 text-sm text-muted-foreground"><Link href="/inventory/operations" className="hover:underline">Inventory operations</Link> / Reports</p>
        <h1 className="text-2xl font-semibold tracking-tight">Stock reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">Current sellable availability, replenishment needs and the warehouse movement ledger.</p>
      </div>
      <Link href="/inventory/stocktakes" className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent">Stocktakes</Link><Link href="/inventory/category-tracking" className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent">Category tracking</Link><Link href="/inventory/serials" className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent">Serial registry</Link><button onClick={() => void load()} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}
    <section className="flex flex-wrap items-end gap-3 rounded-xl bg-card p-4">
      <label className="grid min-w-56 gap-1.5 text-sm"><span className="font-medium">Warehouse</span>
        <select value={warehouseId} onChange={event => setWarehouseId(event.target.value)} className="h-10 rounded-md border bg-background px-3">
          <option value="">All assigned warehouses</option>
          {warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} · {warehouse.code}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setTab("availability")} className={`h-10 rounded-md px-3 text-sm ${tab === "availability" ? "bg-[#0D62F1] text-white" : "border hover:bg-accent"}`}><Boxes className="mr-2 inline h-4 w-4"/>Availability</button>
        <button onClick={() => setTab("replenishment")} className={`h-10 rounded-md px-3 text-sm ${tab === "replenishment" ? "bg-[#0D62F1] text-white" : "border hover:bg-accent"}`}><Activity className="mr-2 inline h-4 w-4"/>Replenishment</button>
        <button onClick={() => setTab("movements")} className={`h-10 rounded-md px-3 text-sm ${tab === "movements" ? "bg-[#0D62F1] text-white" : "border hover:bg-accent"}`}><ArrowDownUp className="mr-2 inline h-4 w-4"/>Movement history</button><button onClick={() => setTab("expiry")} className={`h-10 rounded-md px-3 text-sm ${tab === "expiry" ? "bg-[#0D62F1] text-white" : "border hover:bg-accent"}`}>Batch expiry</button>
      </div>
    </section>
    {tab === "movements" && <section className="grid gap-3 rounded-xl bg-card p-4 md:grid-cols-4"><label className="grid gap-1 text-xs font-medium">Movement type<input value={movementType} onChange={e=>{setMovementType(e.target.value);setMovementPage(1);}} placeholder="e.g. PUTAWAY" className="h-9 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">Reference<input value={movementReference} onChange={e=>{setMovementReference(e.target.value);setMovementPage(1);}} placeholder="Receipt, transfer or reason" className="h-9 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">From date<input type="date" value={movementFrom} onChange={e=>{setMovementFrom(e.target.value);setMovementPage(1);}} className="h-9 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">To date<input type="date" value={movementTo} onChange={e=>{setMovementTo(e.target.value);setMovementPage(1);}} className="h-9 rounded-md border bg-background px-3 text-sm"/></label></section>}
    {loading ? <div className="rounded-xl bg-card p-10 text-center text-sm text-muted-foreground">Loading stock reports…</div> : tab === "movements" ? (
      <section className="overflow-hidden rounded-xl bg-card">
        <div className="border-b px-4 py-3"><h2 className="font-semibold">Location movement history</h2><p className="mt-1 text-xs text-muted-foreground">Latest 50 movements. Transfers appear with both source and destination locations.</p></div>
        {movements.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No location movements found.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Movement</th><th className="px-4 py-3 text-right">Units</th><th className="px-4 py-3">From</th><th className="px-4 py-3">To</th><th className="px-4 py-3">Reference</th></tr></thead><tbody className="divide-y">{movements.map(item => <tr key={item.id}><td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</td><td className="px-4 py-3"><p className="font-medium">{item.productVariant.product.name}</p><p className="text-xs text-muted-foreground">{item.productVariant.sku}</p></td><td className="px-4 py-3">{item.movementType}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.quantity)}</td><td className="px-4 py-3">{item.sourceLocation ? item.sourceLocation.warehouse.code + " / " + item.sourceLocation.code : "—"}</td><td className="px-4 py-3">{item.destinationLocation ? item.destinationLocation.warehouse.code + " / " + item.destinationLocation.code : "—"}</td><td className="px-4 py-3 text-xs">{item.referenceType ?? "—"}{item.referenceId ? " · " + item.referenceId.slice(0, 8) : ""}</td></tr>)}</tbody></table></div>}
        <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground"><span>Page {movementPage} of {movementPages}</span><div className="flex gap-2"><button disabled={movementPage<=1||loading} onClick={()=>setMovementPage(page=>page-1)} className="rounded-md border px-3 py-1.5 disabled:opacity-40">Previous</button><button disabled={movementPage>=movementPages||loading} onClick={()=>setMovementPage(page=>page+1)} className="rounded-md border px-3 py-1.5 disabled:opacity-40">Next</button></div></div>
      </section>
    ) : tab === "expiry" ? (
      <section className="overflow-hidden rounded-xl bg-card">
        <div className="border-b px-4 py-3"><h2 className="font-semibold">Batch and expiry monitoring</h2><p className="mt-1 text-xs text-muted-foreground">Tracked batches with remaining quantity, ordered by expiry date. Expired stock and stock expiring within 30 days are flagged.</p></div>
        {expiryBatches.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No active batches with expiry dates found.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3">Product / SKU</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Warehouse / location</th><th className="px-4 py-3">Expiry</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Units</th></tr></thead><tbody className="divide-y">{expiryBatches.map(item=><tr key={item.batchId+item.locationCode}><td className="px-4 py-3"><p className="font-medium">{item.productName} · {item.variantName}</p><p className="text-xs text-muted-foreground">{item.sku} · {item.category}</p></td><td className="px-4 py-3">{item.batchNumber}</td><td className="px-4 py-3">{item.warehouse.code} / {item.locationCode}</td><td className="px-4 py-3">{item.expiryDate?new Date(item.expiryDate).toLocaleDateString():"Missing"}</td><td className="px-4 py-3"><span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold">{item.status.replaceAll("_"," ")}</span></td><td className="px-4 py-3 text-right tabular-nums">{number(item.quantity)}</td></tr>)}</tbody></table></div>}
      </section>
    ) : (
      <section className="overflow-hidden rounded-xl bg-card">
        <div className="border-b px-4 py-3"><h2 className="font-semibold">{tab === "availability" ? "Stock availability" : "Replenishment recommendations"}</h2><p className="mt-1 text-xs text-muted-foreground">{tab === "availability" ? "Sellable units less active location reservations. Quarantined stock is shown separately." : "Items at or below their configured low-stock threshold, net of open purchase-order quantities."}</p></div>
        {selectedRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{tab === "availability" ? "No inventory records found." : "No items currently require replenishment."}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3">Product / SKU</th><th className="px-4 py-3">Category</th><th className="px-4 py-3 text-right">On hand</th><th className="px-4 py-3 text-right">Reserved</th><th className="px-4 py-3 text-right">Quarantine</th><th className="px-4 py-3 text-right">Expired</th><th className="px-4 py-3 text-right">Available</th><th className="px-4 py-3 text-right">Inbound</th><th className="px-4 py-3 text-right">{tab === "availability" ? "Threshold" : "Suggested order"}</th></tr></thead><tbody className="divide-y">{(tab === "availability" ? availability : replenishment).map(item => <tr key={item.variantId}><td className="px-4 py-3"><p className="font-medium">{item.productName} · {item.variantName}</p><p className="text-xs text-muted-foreground">{item.sku}</p></td><td className="px-4 py-3 text-muted-foreground">{item.category}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.onHand)}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.reserved)}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.quarantine)}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.expiredQuantity)}</td><td className={`px-4 py-3 text-right font-semibold tabular-nums ${item.isLowStock ? "text-rose-600" : ""}`}>{number(item.available)}</td><td className="px-4 py-3 text-right tabular-nums">{number(item.inboundQuantity)}</td><td className="px-4 py-3 text-right tabular-nums">{tab === "availability" ? number(item.lowStockThreshold) : number((item as Replenishment).suggestedOrderQuantity)}</td></tr>)}</tbody></table></div>}
      </section>
    )}
  </main>;
}
