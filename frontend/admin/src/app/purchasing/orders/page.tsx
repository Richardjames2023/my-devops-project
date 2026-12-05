"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import Link from "next/link";
import { INITIAL_ORDERS, type PurchaseOrder, type PurchaseOrderStatus } from "@/lib/purchase-orders";
import {
  ArrowDownUp, ArrowRight, CalendarDays, Check, CheckCircle2,
  ClipboardCheck, FilePlus2, Filter, LayoutGrid, List, MapPin,
  MoreHorizontal, Package, Plus, Search, SlidersHorizontal,
  Truck, X,
} from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type PurchaseOrderStatus = "DRAFT" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
type PurchaseOrder = {
  id: string;
  supplier: string;
  supplierInitials: string;
  reference: string;
  status: PurchaseOrderStatus;
  createdAt: string;
  expectedAt: string;
  location: string;
  itemSummary: string;
  lineCount: number;
  orderedUnits: number;
  receivedUnits: number;
  total: number;
};

const INITIAL_ORDERS: PurchaseOrder[] = [
  { id: "po-1048", supplier: "TechSource Distributors", supplierInitials: "TS", reference: "PO-2026-1048", status: "PARTIALLY_RECEIVED", createdAt: "02 Dec 2026", expectedAt: "05 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Headphones, chargers and USB-C cables", lineCount: 3, orderedUnits: 200, receivedUnits: 12, total: 2_486_000 },
  { id: "po-1052", supplier: "Nova Mobile Supplies", supplierInitials: "NM", reference: "PO-2026-1052", status: "OPEN", createdAt: "03 Dec 2026", expectedAt: "08 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Bluetooth speakers and power banks", lineCount: 2, orderedUnits: 60, receivedUnits: 0, total: 1_955_500 },
  { id: "po-1046", supplier: "GadgetHub Wholesale", supplierInitials: "GH", reference: "PO-2026-1046", status: "RECEIVED", createdAt: "28 Nov 2026", expectedAt: "03 Dec 2026", location: "Abuja Distribution Centre", itemSummary: "Phone cases and screen protectors", lineCount: 4, orderedUnits: 84, receivedUnits: 84, total: 684_000 },
  { id: "po-1043", supplier: "PrimeTech Imports", supplierInitials: "PI", reference: "PO-2026-1043", status: "RECEIVED", createdAt: "26 Nov 2026", expectedAt: "02 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Wireless keyboards and mice", lineCount: 2, orderedUnits: 32, receivedUnits: 32, total: 1_120_000 },
  { id: "po-1041", supplier: "Digital Depot", supplierInitials: "DD", reference: "PO-2026-1041", status: "DRAFT", createdAt: "04 Dec 2026", expectedAt: "12 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Bluetooth audio accessories", lineCount: 3, orderedUnits: 75, receivedUnits: 0, total: 945_000 },
  { id: "po-1039", supplier: "Nova Mobile Supplies", supplierInitials: "NM", reference: "PO-2026-1039", status: "PARTIALLY_RECEIVED", createdAt: "24 Nov 2026", expectedAt: "01 Dec 2026", location: "Abuja Distribution Centre", itemSummary: "Power banks and charging accessories", lineCount: 3, orderedUnits: 120, receivedUnits: 48, total: 2_760_000 },
];

const STATUS_META: Record<PurchaseOrderStatus, { label: string; className: string; step: number }> = {
  DRAFT: { label: "Draft", className: "bg-muted text-muted-foreground", step: 0 },
  OPEN: { label: "Open", className: "bg-sky-500/10 text-sky-500", step: 1 },
  PARTIALLY_RECEIVED: { label: "Partially received", className: "bg-[#FD6800]/10 text-[#FD6800]", step: 2 },
  RECEIVED: { label: "Received", className: "bg-emerald-500/10 text-emerald-500", step: 3 },
  CANCELLED: { label: "Cancelled", className: "bg-rose-500/10 text-rose-500", step: 0 },
};

const money = (amount: number) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", maximumFractionDigits: 0,
}).format(amount);

const FILTERS: { value: "ALL" | PurchaseOrderStatus; label: string }[] = [
  { value: "ALL", label: "All orders" },
  { value: "DRAFT", label: "Draft" },
  { value: "OPEN", label: "Open" },
  { value: "PARTIALLY_RECEIVED", label: "Partially received" },
  { value: "RECEIVED", label: "Received" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function PurchaseOrdersPage() {
  const [orders, setOrders] = useState(INITIAL_ORDERS);
  const [status, setStatus] = useState<"ALL" | PurchaseOrderStatus>("ALL");
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("all");
  const [location, setLocation] = useState("all");
  const [view, setView] = useState<"list" | "grid">("grid");
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [portalReady, setPortalReady] = useState(false);
  const [newSupplier, setNewSupplier] = useState("");
  const [newExpectedDate, setNewExpectedDate] = useState("");
  const [newLocation, setNewLocation] = useState("Lagos Main Warehouse");
  const [notice, setNotice] = useState("");

  useEffect(() => setPortalReady(true), []);

  const suppliers = useMemo(() => Array.from(new Set(orders.map((order) => order.supplier))), [orders]);
  const locations = useMemo(() => Array.from(new Set(orders.map((order) => order.location))), [orders]);
  const counts = useMemo(() => ({
    ALL: orders.length,
    DRAFT: orders.filter((order) => order.status === "DRAFT").length,
    OPEN: orders.filter((order) => order.status === "OPEN").length,
    PARTIALLY_RECEIVED: orders.filter((order) => order.status === "PARTIALLY_RECEIVED").length,
    RECEIVED: orders.filter((order) => order.status === "RECEIVED").length,
    CANCELLED: orders.filter((order) => order.status === "CANCELLED").length,
  }), [orders]);

  const visibleOrders = useMemo(() => orders.filter((order) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [order.reference, order.supplier, order.itemSummary].some((value) => value.toLowerCase().includes(query));
    return matchesSearch
      && (status === "ALL" || order.status === status)
      && (supplier === "all" || order.supplier === supplier)
      && (location === "all" || order.location === location);
  }).sort((a, b) => {
    const dateValue = (value: string) => value === "Today" ? Number.POSITIVE_INFINITY : new Date(value).getTime();
    return dateValue(b.createdAt) - dateValue(a.createdAt);
  }), [orders, search, status, supplier, location]);

  const resetFilters = () => { setStatus("ALL"); setSearch(""); setSupplier("all"); setLocation("all"); };

  const createOrderDraft = () => {
    if (!newSupplier.trim() || !newExpectedDate) return;
    const reference = `PO-2026-${1053 + orders.length - INITIAL_ORDERS.length}`;
    const draft: PurchaseOrder = {
      id: reference.toLowerCase(), supplier: newSupplier.trim(),
      supplierInitials: newSupplier.trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(),
      reference, status: "DRAFT", createdAt: "Today", expectedAt: new Date(newExpectedDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      location: newLocation, itemSummary: "No products added yet", lineCount: 0, orderedUnits: 0, receivedUnits: 0, total: 0,
    };
    setOrders((current) => [draft, ...current]);
    setStatus("ALL"); setSupplier("all"); setLocation("all");
    setNewOrderOpen(false); setNewSupplier(""); setNewExpectedDate("");
    setNotice("Purchase order draft created. Add products when the purchase order editor is connected.");
  };

  return (
    <main className="purchase-orders-page w-full space-y-5">
      <style>{`
        @keyframes po-enter { from { opacity: 0; transform: translateY(7px); } to { opacity: 1; transform: translateY(0); } }
        .purchase-orders-page { animation: po-enter 320ms ease-out both; }
        .po-card { animation: po-enter 260ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .purchase-orders-page, .po-card { animation: none; } }
      `}</style>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Package className="h-4 w-4" /><span>Purchasing</span><span className="text-muted-foreground/50">/</span><span className="text-foreground">Purchase orders</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Purchase orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create, track and manage supplier orders from one place.</p>
        </div>
        <button onClick={() => setNewOrderOpen(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white transition-all duration-200 hover:bg-[#0953D0] active:scale-[0.98]">
          <Plus className="h-4 w-4" />New purchase
        </button>
      </div>

      {notice && <div className="flex items-center justify-between gap-3 rounded-md bg-[#0D62F1]/10 px-4 py-3 text-sm text-[#0953D0]"><span className="flex items-center gap-2"><Check className="h-4 w-4" />{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice"><X className="h-4 w-4" /></button></div>}

      <div className="grid items-start gap-5 xl:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="space-y-5 rounded-lg bg-primary-foreground p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Filter orders</h2>
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
          </div>

          <section>
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Purchase status</p>
            <div className="grid grid-cols-2 gap-2">
              {FILTERS.map((filter) => (
                <button key={filter.value} onClick={() => setStatus(filter.value)} className={`flex min-h-10 items-center justify-between gap-1 rounded-md px-2.5 text-left text-xs transition-all duration-200 ${status === filter.value ? "bg-[#0D62F1]/10 text-[#0D62F1] ring-1 ring-[#0D62F1]/60" : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
                  <span>{filter.label}</span><span className="text-[10px] tabular-nums opacity-75">{counts[filter.value]}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Filter by</p>
            <Select value={location} onValueChange={setLocation}>
              <SelectTrigger className="h-10 border-0 bg-background shadow-none"><SelectValue placeholder="Location" /></SelectTrigger>
              <SelectContent><SelectItem value="all">All locations</SelectItem>{locations.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={supplier} onValueChange={setSupplier}>
              <SelectTrigger className="h-10 border-0 bg-background shadow-none"><SelectValue placeholder="Supplier" /></SelectTrigger>
              <SelectContent><SelectItem value="all">All suppliers</SelectItem>{suppliers.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={status} onValueChange={(value) => setStatus(value as "ALL" | PurchaseOrderStatus)}>
              <SelectTrigger className="h-10 border-0 bg-background shadow-none"><SelectValue placeholder="Order status" /></SelectTrigger>
              <SelectContent>{FILTERS.map((filter) => <SelectItem key={filter.value} value={filter.value}>{filter.label}</SelectItem>)}</SelectContent>
            </Select>
          </section>

          <div className="border-t border-background pt-3">
            <button onClick={resetFilters} className="flex w-full items-center justify-center gap-2 rounded-md py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"><ArrowDownUp className="h-3.5 w-3.5" />Reset filters</button>
          </div>
        </aside>

        <section className="min-w-0 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search purchase order, supplier or product..." className="h-11 w-full rounded-md border-0 bg-primary-foreground pl-9 pr-3 text-sm outline-none transition-all focus:ring-2 focus:ring-[#0D62F1]/50" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Showing {visibleOrders.length} of {orders.length} orders</span>
              <div className="flex rounded-md bg-primary-foreground p-1">
                <button onClick={() => setView("list")} aria-label="List view" className={`rounded p-2 transition-colors ${view === "list" ? "bg-background text-[#0D62F1]" : "text-muted-foreground hover:text-foreground"}`}><List className="h-4 w-4" /></button>
                <button onClick={() => setView("grid")} aria-label="Grid view" className={`rounded p-2 transition-colors ${view === "grid" ? "bg-background text-[#0D62F1]" : "text-muted-foreground hover:text-foreground"}`}><LayoutGrid className="h-4 w-4" /></button>
              </div>
            </div>
          </div>

          {visibleOrders.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-lg bg-primary-foreground px-6 text-center">
              <Filter className="h-8 w-8 text-muted-foreground/60" />
              <h3 className="mt-3 font-medium">No purchase orders found</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">Try changing your search or filters to find the purchase order you need.</p>
              <button onClick={resetFilters} className="mt-4 text-sm font-medium text-[#0D62F1] hover:underline">Clear filters</button>
            </div>
          ) : (
            <div className={view === "list" ? "space-y-3" : "grid gap-3 lg:grid-cols-2"}>
              {visibleOrders.map((order, index) => {
                const meta = STATUS_META[order.status];
                const progress = order.orderedUnits ? Math.round((order.receivedUnits / order.orderedUnits) * 100) : 0;
                return (
                  <article key={order.id} style={{ animationDelay: `${index * 35}ms` }} className="po-card group rounded-lg bg-primary-foreground p-4 transition-colors duration-200 hover:bg-accent/30 sm:p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-background text-xs font-semibold text-[#0D62F1]">{order.supplierInitials}</div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold">{order.reference}</h3>
                            <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${meta.className}`}>{meta.label}</span>
                          </div>
                          <p className="mt-1 truncate text-sm text-muted-foreground">{order.supplier}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right"><p className="text-sm font-semibold tabular-nums">{money(order.total)}</p><p className="mt-0.5 text-[10px] text-muted-foreground">Order value</p></div>
                        <button aria-label={`More actions for ${order.reference}`} className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"><MoreHorizontal className="h-4 w-4" /></button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{order.location}</span>
                      <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />Expected {order.expectedAt}</span>
                      <span className="inline-flex items-center gap-1.5"><Package className="h-3.5 w-3.5" />{order.lineCount} {order.lineCount === 1 ? "product" : "products"}</span>
                    </div>

                    <div className="mt-3 rounded-md bg-background/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div><p className="text-xs font-medium">{order.itemSummary}</p><p className="mt-1 text-[10px] text-muted-foreground">Created {order.createdAt}</p></div>
                        <p className="text-xs font-semibold tabular-nums">{order.receivedUnits} <span className="font-normal text-muted-foreground">/ {order.orderedUnits} units</span></p>
                      </div>
                      <div className="mt-3 flex items-center gap-1.5">
                        {[
                          { label: "Created", icon: FilePlus2, active: meta.step >= 0 && order.status !== "CANCELLED" },
                          { label: "Ordered", icon: ClipboardCheck, active: meta.step >= 1 },
                          { label: "Receiving", icon: Truck, active: meta.step >= 2 },
                          { label: "Received", icon: CheckCircle2, active: meta.step >= 3 },
                        ].map((step, stepIndex) => {
                          const Icon = step.icon;
                          return <div key={step.label} className="flex min-w-0 flex-1 items-center gap-1.5">
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step.active ? "bg-[#0D62F1]/15 text-[#0D62F1]" : "bg-muted text-muted-foreground/60"}`}><Icon className="h-3.5 w-3.5" /></span>
                            <span className={`hidden truncate text-[10px] sm:block ${step.active ? "text-foreground" : "text-muted-foreground/60"}`}>{step.label}</span>
                            {stepIndex < 3 && <span className={`h-px min-w-2 flex-1 ${meta.step > stepIndex ? "bg-[#0D62F1]/70" : "bg-muted"}`} />}
                          </div>;
                        })}
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#0D62F1] transition-all duration-500" style={{ width: `${progress}%` }} /></div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-muted-foreground">{progress}% received</span>
                      <Link href={`/purchasing/orders/${order.id}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D62F1] transition-colors hover:text-[#3D83F5]">View details<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {newOrderOpen && portalReady && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/65 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="new-po-title">
          <div className="my-auto w-full max-w-lg rounded-xl bg-background shadow-2xl ring-1 ring-white/10">
            <div className="flex items-start justify-between p-5">
              <div><p className="text-[11px] font-semibold uppercase tracking-wider text-[#0D62F1]">Purchasing</p><h2 id="new-po-title" className="mt-1 text-lg font-semibold">New purchase order</h2><p className="mt-1 text-sm text-muted-foreground">Start a purchase order by selecting a supplier and delivery details.</p></div>
              <button onClick={() => setNewOrderOpen(false)} aria-label="Close" className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-4 px-5 pb-5">
              <div className="space-y-1.5"><label className="text-xs font-medium" htmlFor="po-supplier">Supplier name</label><input id="po-supplier" value={newSupplier} onChange={(event) => setNewSupplier(event.target.value)} placeholder="Enter supplier name" className="h-10 w-full rounded-md bg-primary-foreground px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/50" /></div>
              <div className="space-y-1.5"><label className="text-xs font-medium">Expected delivery date</label><Popover><PopoverTrigger asChild><button type="button" className="flex h-10 w-full items-center justify-between rounded-md bg-primary-foreground px-3 text-left text-sm outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-[#0D62F1]/50"><span className={newExpectedDate ? "text-foreground" : "text-muted-foreground"}>{newExpectedDate ? format(new Date(`${newExpectedDate}T12:00:00`), "dd MMM yyyy") : "Choose expected delivery date"}</span><CalendarDays className="h-4 w-4 text-muted-foreground" /></button></PopoverTrigger><PopoverContent align="start" className="z-[110] w-auto border-0 bg-primary-foreground p-2 shadow-xl"><Calendar mode="single" selected={newExpectedDate ? new Date(`${newExpectedDate}T12:00:00`) : undefined} onSelect={(date) => setNewExpectedDate(date ? format(date, "yyyy-MM-dd") : "")} disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))} initialFocus /></PopoverContent></Popover></div>
              <div className="space-y-1.5"><label className="text-xs font-medium">Receiving location</label><Select value={newLocation} onValueChange={setNewLocation}><SelectTrigger className="h-10 border-0 bg-primary-foreground shadow-none"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Lagos Main Warehouse">Lagos Main Warehouse</SelectItem><SelectItem value="Abuja Distribution Centre">Abuja Distribution Centre</SelectItem></SelectContent></Select></div>
              <p className="rounded-md bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">The next step will let you add products, quantities and unit costs. Supplier and delivery details are kept with this draft.</p>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border/40 p-4 sm:flex-row sm:justify-end"><button onClick={() => setNewOrderOpen(false)} className="h-10 rounded-md px-4 text-sm transition-colors hover:bg-accent">Cancel</button><button disabled={!newSupplier.trim() || !newExpectedDate} onClick={createOrderDraft} className="h-10 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white transition-all hover:bg-[#0953D0] disabled:cursor-not-allowed disabled:opacity-50">Create draft</button></div>
          </div>
        </div>, document.body
      )}
    </main>
  );
}
