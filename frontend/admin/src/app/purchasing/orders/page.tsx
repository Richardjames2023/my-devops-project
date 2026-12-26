"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownUp, ArrowRight, CalendarDays, Check, CheckCircle2, ClipboardCheck,
  FilePlus2, Filter, LayoutGrid, List, MapPin, Package, Plus, Search,
  SlidersHorizontal, Truck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { useStaffSession } from "@/lib/staff-session";

type Variant = { id: string; sku: string; name: string; product: { name: string }; costPrice: string | null };
type Supplier = { id: string; name: string; code: string; isActive: boolean; defaultCurrency: string | null; paymentTerms: string | null };
type Line = { id: string; orderedQuantity: number; unitCost: string; productVariant: { sku: string; name: string; product: { name: string } } };
type Order = {
  id: string; reference: string; supplierName: string; status: string; currency: string;
  createdAt: string; expectedDeliveryDate?: string | null; supplierReference?: string | null;
  paymentTerms?: string | null; notes?: string | null; lines: Line[];
};
type Status = "ALL" | "DRAFT" | "APPROVED" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
const FILTERS: { value: Status; label: string }[] = [
  { value: "ALL", label: "All orders" }, { value: "DRAFT", label: "Draft" },
  { value: "APPROVED", label: "Approved" }, { value: "OPEN", label: "Open" },
  { value: "PARTIALLY_RECEIVED", label: "Partially received" },
  { value: "RECEIVED", label: "Received" }, { value: "CANCELLED", label: "Cancelled" },
];
const STATUS_META: Record<string, { label: string; tone: string; step: number }> = {
  DRAFT: { label: "Draft", tone: "bg-muted text-muted-foreground", step: 0 },
  APPROVED: { label: "Approved", tone: "bg-violet-500/10 text-violet-600", step: 1 },
  OPEN: { label: "Open", tone: "bg-sky-500/10 text-sky-600", step: 2 },
  PARTIALLY_RECEIVED: { label: "Partially received", tone: "bg-amber-500/10 text-amber-600", step: 3 },
  RECEIVED: { label: "Received", tone: "bg-emerald-500/10 text-emerald-600", step: 4 },
  CANCELLED: { label: "Cancelled", tone: "bg-rose-500/10 text-rose-600", step: 0 },
};
const money = (amount: number, currency: string) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: currency || "NGN", maximumFractionDigits: 0,
}).format(amount);
const dateLabel = (value?: string | null) => value
  ? new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
  : "Not set";
const totalFor = (order: Order) => order.lines.reduce((sum, line) => sum + Number(line.unitCost) * line.orderedQuantity, 0);
const unitsFor = (order: Order) => order.lines.reduce((sum, line) => sum + line.orderedQuantity, 0);
const initials = (name: string) => name.split(/\\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase();

export default function PurchaseOrdersPage() {
  const { request, ready } = useStaffSession();
  const [orders, setOrders] = useState<Order[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("ALL");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [view, setView] = useState<"list" | "grid">("grid");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [supplierReference, setSupplierReference] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [notes, setNotes] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [lines, setLines] = useState<Array<{ productVariantId: string; orderedQuantity: string; unitCost: string }>>([
    { productVariantId: "", orderedQuantity: "1", unitCost: "0" },
  ]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [o, s, v] = await Promise.all([
        request("/api/v1/warehouse/purchase-orders"),
        request("/api/v1/warehouse/suppliers"),
        request("/api/v1/warehouse/purchase-order-variants"),
      ]);
      const [op, sp, vp] = await Promise.all([o.json(), s.json(), v.json()]);
      if (!o.ok) throw new Error(op.message || "Unable to load purchase orders");
      if (!s.ok) throw new Error(sp.message || "Unable to load suppliers");
      if (!v.ok) throw new Error(vp.message || "Unable to load product variants");
      setOrders(op.purchaseOrders ?? []); setSuppliers(sp.suppliers ?? []); setVariants(vp.variants ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load purchasing data");
    } finally { setLoading(false); }
  }, [request]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const supplierNames = useMemo(() => Array.from(new Set(orders.map(o => o.supplierName))).sort(), [orders]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(f => [
    f.value, f.value === "ALL" ? orders.length : orders.filter(o => o.status === f.value).length,
  ])) as Record<Status, number>, [orders]);
  const filtered = useMemo(() => orders.filter(o => {
    const query = search.trim().toLowerCase();
    const haystack = [o.reference, o.supplierName, ...o.lines.flatMap(l => [l.productVariant.product.name, l.productVariant.sku])]
      .join(" ").toLowerCase();
    return (status === "ALL" || o.status === status)
      && (supplierFilter === "all" || o.supplierName === supplierFilter)
      && (!query || haystack.includes(query));
  }), [orders, status, supplierFilter, search]);
  const resetFilters = () => {
    setStatus("ALL");
    setSupplierFilter("all");
    setSearch("");
  };
  const addLine = () => setLines(v => [...v, { productVariantId: "", orderedQuantity: "1", unitCost: "0" }]);

  const create = async () => {
    if (!reference.trim() || !supplierId || lines.some(l => !l.productVariantId || Number(l.orderedQuantity) < 1 || Number(l.unitCost) < 0)) {
      setError("Complete the purchase order reference, supplier and every product line."); return;
    }
    setSaving(true); setError("");
    try {
      const response = await request("/api/v1/warehouse/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          reference: reference.trim(), supplierId, supplierReference: supplierReference.trim() || undefined,
          currency, notes: notes.trim() || undefined, expectedDeliveryDate: expectedDeliveryDate || undefined,
          paymentTerms: paymentTerms.trim() || undefined,
          lines: lines.map(l => ({ productVariantId: l.productVariantId, orderedQuantity: Number(l.orderedQuantity), unitCost: l.unitCost })),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to create purchase order");
      setOpen(false); setReference(""); setSupplierId(""); setSupplierReference(""); setNotes("");
      setExpectedDeliveryDate(""); setPaymentTerms(""); setCurrency("NGN");
      setLines([{ productVariantId: "", orderedQuantity: "1", unitCost: "0" }]);
      setNotice("Draft purchase order created."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create purchase order"); }
    finally { setSaving(false); }
  };

  const lifecycle = async (id: string, action: "approve" | "issue" | "cancel") => {
    setSaving(true); setError("");
    try {
      const response = await request(`/api/v1/warehouse/purchase-orders/${id}/${action}`, {
        method: "POST", ...(action === "cancel" ? { body: JSON.stringify({ reason: "Cancelled from purchasing workspace" }) } : {}),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || `Unable to ${action} purchase order`);
      setNotice(action === "approve" ? "Purchase order approved." : action === "issue" ? "Purchase order issued for receiving." : "Purchase order cancelled.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : `Unable to ${action} order`); }
    finally { setSaving(false); }
  };

  return (
    <main className="purchase-orders-page w-full space-y-5 pb-10">
      <style>{`
        @keyframes po-enter { from { opacity: 0; transform: translateY(7px); } to { opacity: 1; transform: translateY(0); } }
        .purchase-orders-page { animation: po-enter 320ms ease-out both; }
        .po-card { animation: po-enter 260ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .purchase-orders-page, .po-card { animation: none; } }
      `}</style>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><Package className="h-4 w-4" /><span>Purchasing</span><span className="text-muted-foreground/50">/</span><span className="text-foreground">Purchase orders</span></div>
          <h1 className="text-2xl font-semibold tracking-tight">Purchase orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create supplier orders, track incoming quantities and hand issued orders to receiving.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm transition-colors hover:bg-accent disabled:opacity-50">Refresh</button>
          <button onClick={() => setOpen(v => !v)} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0953D0]"><Plus className="h-4 w-4" />New purchase</button>
        </div>
      </div>

      {error && <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X className="h-4 w-4" /></button></div>}
      {notice && <div className="flex items-center justify-between gap-3 rounded-md bg-emerald-500/10 px-4 py-3 text-sm text-emerald-600"><span className="flex items-center gap-2"><Check className="h-4 w-4" />{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice"><X className="h-4 w-4" /></button></div>}

      {open && <section className="space-y-4 rounded-xl bg-card p-5">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold">Create purchase order</h2><p className="mt-1 text-xs text-muted-foreground">New orders start as drafts. Approve and issue them when ready for receiving.</p></div><button onClick={() => setOpen(false)} className="rounded-md p-2 text-muted-foreground hover:bg-accent" aria-label="Close"><X className="h-4 w-4" /></button></div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-1 text-xs text-muted-foreground">PO reference<input value={reference} onChange={e => setReference(e.target.value)} placeholder="PO-2026-1101" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground" /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Supplier<SearchableCombobox value={supplierId} onValueChange={value => { setSupplierId(value); const selected = suppliers.find(s => s.id === value); if (selected?.defaultCurrency) setCurrency(selected.defaultCurrency); setPaymentTerms(selected?.paymentTerms ?? ""); }} options={suppliers.filter(s => s.isActive).map(s => ({ value: s.id, label: s.name, keywords: s.code }))} placeholder="Select supplier" searchPlaceholder="Search suppliers..." emptyMessage="No active suppliers found." /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Supplier reference<input value={supplierReference} onChange={e => setSupplierReference(e.target.value)} placeholder="Optional" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground" /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Currency<select value={currency} onChange={e => setCurrency(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm text-foreground">{["NGN","USD","GBP","EUR"].map(c => <option key={c}>{c}</option>)}</select></label>
        </div>
        <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Order lines</h3><button onClick={addLine} className="inline-flex items-center gap-1 text-sm font-medium text-[#0D62F1]"><Plus className="h-3.5 w-3.5" />Add product</button></div>
          {lines.map((line, i) => <div key={i} className="grid gap-2 rounded-lg border p-3 md:grid-cols-[minmax(0,1fr)_120px_150px_auto]">
            <SearchableCombobox value={line.productVariantId} onValueChange={value => setLines(v => v.map((l,j) => j === i ? { ...l, productVariantId: value } : l))} options={variants.map(v => ({ value: v.id, label: `${v.product.name} · ${v.name} · ${v.sku}`, keywords: `${v.product.name} ${v.name} ${v.sku}` }))} placeholder="Select product / variant" searchPlaceholder="Search products, variants or SKU..." emptyMessage="No matching product variants." className="min-w-0" />
            <input type="number" min="1" value={line.orderedQuantity} onChange={e => setLines(v => v.map((l,j) => j === i ? { ...l, orderedQuantity: e.target.value } : l))} className="h-10 rounded-md border bg-background px-3 text-sm" aria-label="Ordered quantity" />
            <input type="number" min="0" step="0.01" value={line.unitCost} onChange={e => setLines(v => v.map((l,j) => j === i ? { ...l, unitCost: e.target.value } : l))} className="h-10 rounded-md border bg-background px-3 text-sm" aria-label="Unit cost" />
            <button disabled={lines.length === 1} onClick={() => setLines(v => v.filter((_,j) => j !== i))} className="h-10 rounded-md border px-3 text-xs disabled:opacity-40">Remove</button>
          </div>)}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted-foreground">Expected delivery<DatePicker value={expectedDeliveryDate} onValueChange={setExpectedDeliveryDate} placeholder="Choose expected delivery date" disabledBeforeToday /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Supplier terms<input value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} placeholder="e.g. Net 30, 50% deposit" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground" /></label>
        </div>
        <label className="grid gap-1 text-xs text-muted-foreground">Notes<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="rounded-md border bg-background p-3 text-sm text-foreground" /></label>
        <div className="flex justify-end"><button disabled={saving} onClick={() => void create()} className="h-10 rounded-md bg-[#0D62F1] px-5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save draft purchase order"}</button></div>
      </section>}

      <div className="grid items-start gap-5 xl:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="space-y-5 rounded-lg bg-primary-foreground p-4">
          <div className="flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Filter orders</h2><SlidersHorizontal className="h-4 w-4 text-muted-foreground" /></div>
          <section><p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Purchase status</p><div className="grid grid-cols-2 gap-2">
            {FILTERS.map(f => <button key={f.value} onClick={() => setStatus(f.value)} className={`flex min-h-10 items-center justify-between gap-1 rounded-md px-2.5 text-left text-xs transition-all ${status === f.value ? "bg-[#0D62F1]/10 text-[#0D62F1] ring-1 ring-[#0D62F1]/50" : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"}`}><span>{f.label}</span><span className="text-[10px] tabular-nums opacity-75">{counts[f.value]}</span></button>)}
          </div></section>
          <section className="space-y-2.5"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Filter by supplier</p>
            <Select value={supplierFilter} onValueChange={setSupplierFilter}><SelectTrigger className="h-10 border-0 bg-background shadow-none"><SelectValue placeholder="Supplier" /></SelectTrigger><SelectContent><SelectItem value="all">All suppliers</SelectItem>{supplierNames.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
          </section>
          <div className="border-t border-background pt-3"><button type="button" onClick={() => resetFilters()} className="flex w-full items-center justify-center gap-2 rounded-md py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"><ArrowDownUp className="h-3.5 w-3.5" />Reset filters</button></div>
        </aside>

        <section className="min-w-0 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search purchase order, supplier or product..." className="h-11 w-full rounded-md border-0 bg-primary-foreground pl-9 pr-3 text-sm outline-none transition-all focus:ring-2 focus:ring-[#0D62F1]/40" /></div>
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{filtered.length} of {orders.length} orders</span><div className="flex rounded-md bg-primary-foreground p-1">
              <button onClick={() => setView("list")} aria-label="List view" className={`rounded p-2 transition-colors ${view === "list" ? "bg-background text-[#0D62F1]" : "text-muted-foreground hover:text-foreground"}`}><List className="h-4 w-4" /></button>
              <button onClick={() => setView("grid")} aria-label="Grid view" className={`rounded p-2 transition-colors ${view === "grid" ? "bg-background text-[#0D62F1]" : "text-muted-foreground hover:text-foreground"}`}><LayoutGrid className="h-4 w-4" /></button>
            </div></div>
          </div>

          {loading ? <div className="flex min-h-64 items-center justify-center rounded-lg bg-primary-foreground text-sm text-muted-foreground">Loading purchase orders…</div>
          : filtered.length === 0 ? <div className="flex min-h-64 flex-col items-center justify-center rounded-lg bg-primary-foreground px-6 text-center"><Filter className="h-8 w-8 text-muted-foreground/60" /><h3 className="mt-3 font-medium">No purchase orders found</h3><p className="mt-1 max-w-sm text-sm text-muted-foreground">Try changing your search or filters to find the purchase order you need.</p><button type="button" onClick={() => resetFilters()} className="mt-4 text-sm font-medium text-[#0D62F1] hover:underline">Clear filters</button></div>
          : <div className={view === "list" ? "space-y-3" : "grid gap-3 lg:grid-cols-2"}>
            {filtered.map((o, index) => {
              const meta = STATUS_META[o.status] ?? STATUS_META.DRAFT;
              const totalUnits = unitsFor(o);
              const receivedUnits = o.status === "RECEIVED" ? totalUnits : 0;
              const progress = o.status === "RECEIVED" ? 100 : 0;
              const steps = [
                { label: "Created", icon: FilePlus2, active: o.status !== "CANCELLED" },
                { label: "Approved", icon: ClipboardCheck, active: ["APPROVED","OPEN","PARTIALLY_RECEIVED","RECEIVED"].includes(o.status) },
                { label: "Receiving", icon: Truck, active: ["PARTIALLY_RECEIVED","RECEIVED"].includes(o.status) },
                { label: "Received", icon: CheckCircle2, active: o.status === "RECEIVED" },
              ];
              return <article key={o.id} style={{ animationDelay: `${index * 35}ms` }} className="po-card group rounded-lg bg-primary-foreground p-4 transition-colors duration-200 hover:bg-accent/30 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-background text-xs font-semibold text-[#0D62F1]">{initials(o.supplierName)}</div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Link href={`/purchasing/orders/${o.id}`} className="font-semibold hover:text-[#0D62F1] hover:underline">{o.reference}</Link><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${meta.tone}`}>{meta.label}</span></div><p className="mt-1 truncate text-sm text-muted-foreground">{o.supplierName}</p></div></div>
                  <div className="text-right"><p className="text-sm font-semibold tabular-nums">{money(totalFor(o), o.currency)}</p><p className="mt-0.5 text-[10px] text-muted-foreground">Order value</p></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />Expected {dateLabel(o.expectedDeliveryDate)}</span>
                  <span className="inline-flex items-center gap-1.5"><Package className="h-3.5 w-3.5" />{o.lines.length} {o.lines.length === 1 ? "product line" : "product lines"}</span>
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{totalUnits} ordered units</span>
                </div>
                <div className="mt-3 rounded-md bg-background/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-medium">{o.lines.slice(0,3).map(l => l.productVariant.product.name).join(", ")}{o.lines.length > 3 ? ` +${o.lines.length - 3} more` : ""}</p><p className="mt-1 text-[10px] text-muted-foreground">Created {dateLabel(o.createdAt)}</p></div><p className="text-xs font-semibold tabular-nums">{receivedUnits} <span className="font-normal text-muted-foreground">/ {totalUnits} units received</span></p></div>
                  <div className="mt-3 flex items-center gap-1.5">{steps.map((step, i) => { const Icon = step.icon; return <div key={step.label} className="flex min-w-0 flex-1 items-center gap-1.5"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step.active ? "bg-[#0D62F1]/10 text-[#0D62F1]" : "bg-muted text-muted-foreground/60"}`}><Icon className="h-3.5 w-3.5" /></span><span className={`hidden truncate text-[10px] sm:block ${step.active ? "text-foreground" : "text-muted-foreground/60"}`}>{step.label}</span>{i < 3 && <span className={`h-px min-w-2 flex-1 ${step.active && steps[i+1].active ? "bg-[#0D62F1]/70" : "bg-muted"}`} />}</div>; })}</div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#0D62F1] transition-all duration-500" style={{ width: `${progress}%` }} /></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] text-muted-foreground">{o.paymentTerms ? `Terms: ${o.paymentTerms}` : o.supplierReference ? `Supplier ref: ${o.supplierReference}` : `${totalUnits} units ordered`}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {o.status === "DRAFT" && <button disabled={saving} onClick={() => void lifecycle(o.id, "approve")} className="rounded-md border px-2.5 py-1.5 text-xs hover:bg-background disabled:opacity-50">Approve</button>}
                    {o.status === "APPROVED" && <button disabled={saving} onClick={() => void lifecycle(o.id, "issue")} className="rounded-md border px-2.5 py-1.5 text-xs hover:bg-background disabled:opacity-50">Issue</button>}
                    {["DRAFT","APPROVED","OPEN"].includes(o.status) && <button disabled={saving} onClick={() => void lifecycle(o.id, "cancel")} className="rounded-md border px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/5 disabled:opacity-50">Cancel</button>}
                    {["OPEN","PARTIALLY_RECEIVED"].includes(o.status) && <Link href="/scan-and-receive" className="inline-flex items-center gap-1 rounded-md bg-[#0D62F1] px-2.5 py-1.5 text-xs font-medium text-white"><Truck className="h-3.5 w-3.5" />Receive</Link>}
                    <Link href={`/purchasing/orders/${o.id}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D62F1] hover:underline">View details<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
                  </div>
                </div>
              </article>;
            })}
          </div>}
        </section>
      </div>
    </main>
  );
}
