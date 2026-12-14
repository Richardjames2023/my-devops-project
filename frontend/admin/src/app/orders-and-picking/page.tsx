"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Package, PackageCheck, RefreshCw, Search, Truck, WalletCards } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStaffSession } from "@/lib/staff-session";

type Payment = { id: string; provider: string; status: string; amount: string | number; currency: string; createdAt: string; paidAt: string | null };
type PackageRecord = { id: string; status: string; trackingNumber: string | null; delivery: { id: string; status: string; provider: string | null } | null };
type OrderItem = { id: string; productName: string; variantName: string; sku: string; quantity: number; totalPrice: string | number };
type Staff = { id: string; firstName: string; lastName: string; email: string; status: string };
type Order = {
  assignedStaffAccountId?: string | null; assignedStaffAccount?: Staff | null; heldAt?: string | null; holdReason?: string | null;
  id: string; orderNumber: string; status: string; customerName: string | null; customerEmail: string | null; customerPhone: string | null;
  subtotal: string | number; discountAmount: string | number; deliveryFee: string | number; totalAmount: string | number; currency: string;
  createdAt: string; updatedAt: string; shippingAddress?: unknown; items: OrderItem[]; payments: Payment[];
  fulfillment: { id: string; status: string; packages: PackageRecord[] } | null;
};
type OrderDetail = Order & { auditLogs?: Array<{ id: string; action: string; newValues?: unknown; createdAt: string; user?: { firstName: string; lastName: string } | null; staffAccount?: { firstName: string; lastName: string } | null }> };
type Queue = "all" | "review" | "picking" | "packing" | "dispatch" | "delivery" | "exceptions";
const money = (amount: string | number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(amount));
const dateLabel = (value: string) => new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const addressLabel = (value: unknown) => {
  if (!value || typeof value !== "object") return "No shipping address recorded";
  const address = value as Record<string, unknown>;
  return [address.addressLine1, address.addressLine2, address.street, address.city, address.state, address.postalCode, address.country]
    .filter((part): part is string => typeof part === "string" && Boolean(part.trim())).join(", ") || "Shipping address recorded";
};
const paymentFor = (order: Order) => order.payments?.[0] ?? null;
const deliveryStatuses = (order: Order) => order.fulfillment?.packages.map(pkg => pkg.delivery?.status).filter(Boolean) as string[] ?? [];
const fulfillmentLabel = (order: Order) => {
  if (!order.fulfillment) return "Awaiting fulfillment";
  const statuses = order.fulfillment.packages.map(pkg => pkg.status);
  if (statuses.length && statuses.every(status => ["PACKED", "HANDED_TO_COURIER", "IN_TRANSIT", "DELIVERED"].includes(status))) return "Packed";
  if (statuses.some(status => status === "PACKING")) return "Packing";
  if (statuses.length) return "Picking";
  return order.fulfillment.status.replaceAll("_", " ");
};
const deliveryLabel = (order: Order) => {
  const statuses = deliveryStatuses(order);
  if (statuses.some(status => ["DELIVERED", "COMPLETED"].includes(status))) return "Delivered";
  if (statuses.some(status => ["FAILED", "DELIVERY_FAILED"].includes(status))) return "Failed";
  if (statuses.some(status => ["IN_TRANSIT", "OUT_FOR_DELIVERY", "PICKED_UP", "ASSIGNED"].includes(status)) || order.fulfillment?.packages.some(pkg => ["HANDED_TO_COURIER", "IN_TRANSIT"].includes(pkg.status))) return "In delivery";
  if (statuses.some(status => status === "FAILED") || order.fulfillment?.packages.some(pkg => ["LOST", "DAMAGED"].includes(pkg.status))) return "Failed";
  if (order.fulfillment?.packages.some(pkg => pkg.status === "PACKED")) return "Ready for dispatch";
  return "Not dispatched";
};
const isException = (order: Order) => order.status === "CANCELLED" || paymentFor(order)?.status !== "SUCCESS" || deliveryLabel(order) === "Failed";
const queues: { key: Queue; label: string; icon: typeof Package }[] = [
  { key: "all", label: "All orders", icon: Package }, { key: "review", label: "Paid to review", icon: WalletCards },
  { key: "picking", label: "Picking", icon: Package }, { key: "packing", label: "Packing", icon: PackageCheck },
  { key: "dispatch", label: "Ready for dispatch", icon: Truck }, { key: "delivery", label: "In delivery", icon: Truck },
  { key: "exceptions", label: "Exceptions", icon: AlertCircle },
];

export default function OrdersAndPickingPage() {
  const { request, ready } = useStaffSession();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [queue, setQueue] = useState<Queue>("all");
  const [workspace, setWorkspace] = useState<"active" | "completed" | "cancelled">("active");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState("20");
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [holdDraft, setHoldDraft] = useState("");
  const [savingOperation, setSavingOperation] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const serverStatus = workspace === "completed" ? "COMPLETED" : workspace === "cancelled" ? "CANCELLED" : status;
      const params = new URLSearchParams({ page: String(page), limit, ...(search.trim() ? { search: search.trim() } : {}), ...(serverStatus !== "ALL" ? { status: serverStatus } : {}) });
      const response = await request("/api/v1/staff/orders?" + params.toString());
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load staff orders");
      const rows = (payload.orders ?? []) as Order[];
      setOrders(rows); setTotal(payload.pagination?.total ?? rows.length);
      setSelectedId(current => rows.some(order => order.id === current) ? current : rows[0]?.id ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load orders");
    } finally { setLoading(false); }
  }, [request, page, limit, search, status, workspace]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    request("/api/v1/staff/accounts").then(async response => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load staff accounts");
      if (active) setStaff((payload.staff ?? []).filter((member: Staff) => member.status === "ACTIVE"));
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Unable to load staff accounts"); });
    return () => { active = false; };
  }, [request, ready]);

  useEffect(() => {
    if (!ready || !selectedId) { setDetail(null); return; }
    let active = true;
    setDetail(null);
    setDetailLoading(true);
    request("/api/v1/staff/orders/" + selectedId)
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Unable to load order details");
        if (active) setDetail(payload.order as OrderDetail);
      })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Unable to load order details"); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [request, ready, selectedId]);

  const filtered = useMemo(() => orders.filter(order => {
    const fulfillment = fulfillmentLabel(order), delivery = deliveryLabel(order);
    const workspaceMatch = workspace === "completed" ? order.status === "COMPLETED" || delivery === "Delivered"
      : workspace === "cancelled" ? order.status === "CANCELLED"
      : order.status !== "CANCELLED" && order.status !== "COMPLETED" && delivery !== "Delivered";
    const queueMatch = queue === "all" || (queue === "review" && paymentFor(order)?.status === "SUCCESS" && !order.fulfillment)
      || (queue === "picking" && fulfillment === "Picking") || (queue === "packing" && fulfillment === "Packing")
      || (queue === "dispatch" && delivery === "Ready for dispatch") || (queue === "delivery" && delivery === "In delivery")
      || (queue === "exceptions" && isException(order));
    return workspaceMatch && (workspace !== "active" || queueMatch);
  }), [orders, workspace, queue]);
  const selected = detail ?? orders.find(order => order.id === selectedId) ?? null;

  const updateOrderOperation = async (pathSuffix: string, body: unknown) => {
    if (!selected) return;
    setSavingOperation(true); setError("");
    try {
      const response = await request("/api/v1/staff/orders/" + selected.id + "/" + pathSuffix, { method: pathSuffix === "notes" ? "POST" : "PATCH", body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to update order");
      const detailResponse = await request("/api/v1/staff/orders/" + selected.id);
      const detailPayload = await detailResponse.json();
      if (!detailResponse.ok) throw new Error(detailPayload.message || "Order updated, but refresh failed");
      setDetail(detailPayload.order as OrderDetail);
      await load();
      setNoteDraft(""); setHoldDraft("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update order"); }
    finally { setSavingOperation(false); }
  };
  const pages = Math.max(1, Math.ceil(total / Number(limit)));
  const paidCount = orders.filter(order => paymentFor(order)?.status === "SUCCESS").length;
  const reviewCount = orders.filter(order => paymentFor(order)?.status === "SUCCESS" && !order.fulfillment).length;
  const dispatchCount = orders.filter(order => deliveryLabel(order) === "Ready for dispatch").length;
  const exceptionCount = orders.filter(isException).length;

  return <main className="mx-auto w-full max-w-[1600px] space-y-5 pb-10 pt-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Operations <span>›</span><span className="text-foreground">Orders and picking</span></div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Orders and picking</h1>
        <p className="mt-1 text-sm text-muted-foreground">Monitor customer orders and hand eligible work to warehouse fulfillment.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm disabled:opacity-50"><RefreshCw size={15}/>Refresh</button>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{label:"Paid orders · loaded page",value:paidCount,icon:WalletCards},{label:"Awaiting fulfillment · loaded page",value:reviewCount,icon:Clock3},{label:"Ready for dispatch · loaded page",value:dispatchCount,icon:PackageCheck},{label:"Exceptions · loaded page",value:exceptionCount,icon:AlertCircle}].map(stat=><div key={stat.label} className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-sm"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground"><stat.icon size={18}/></div><div><p className="text-xs text-muted-foreground">{stat.label}</p><p className="mt-0.5 text-xl font-semibold tabular-nums">{stat.value}</p></div></div>)}
    </div>
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3">
      {(["active","completed","cancelled"] as const).map(value=><button key={value} type="button" onClick={()=>{setWorkspace(value);setPage(1);setQueue("all");}} className={"rounded-lg px-3 py-2 text-xs font-medium capitalize "+(workspace===value?"bg-[#0D62F1] text-white":"bg-muted text-muted-foreground")}>{value==="active"?"Active orders":value==="completed"?"Completed history":"Cancelled orders"}</button>)}
      <span className="ml-auto text-[10px] text-muted-foreground">{filtered.length} orders on this page · {total} matching server records</span>
    </div>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
      <section className="min-w-0 overflow-hidden rounded-2xl bg-card shadow-sm">
        <div className="border-b border-border/60 p-4">
          {workspace==="active"&&<div className="flex flex-wrap gap-2">{queues.map(item=>{const Icon=item.icon;return <button key={item.key} type="button" onClick={()=>setQueue(item.key)} className={"inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium "+(queue===item.key?"bg-[#0D62F1] text-white":"bg-muted/60 text-muted-foreground")}><Icon size={13}/>{item.label}</button>;})}</div>}
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
            <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Search order number or customer" className="h-10 w-full rounded-xl bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></div>
            <Select value={status} onValueChange={value=>{setStatus(value);setPage(1);}}><SelectTrigger className="h-10 w-full rounded-xl border-0 bg-muted/60 text-sm"><SelectValue placeholder="Order status"/></SelectTrigger><SelectContent><SelectItem value="ALL">All statuses</SelectItem>{["PENDING","CONFIRMED","PROCESSING","PARTIALLY_FULFILLED","FULFILLED","COMPLETED","CANCELLED"].map(value=><SelectItem key={value} value={value}>{value.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select>
          </div>
        </div>
        <div className="divide-y divide-border/60">
          {loading?<div className="p-10 text-center text-sm text-muted-foreground">Loading orders…</div>:filtered.map(order=>{const payment=paymentFor(order);return <button key={order.id} type="button" onClick={()=>setSelectedId(order.id)} className={"w-full p-4 text-left transition-colors hover:bg-muted/30 "+(selectedId===order.id?"bg-[#0D62F1]/5":"")}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold">{order.orderNumber}</p><p className="mt-1 truncate text-sm">{order.customerName||order.customerEmail||"Customer"}</p><p className="mt-1 text-[11px] text-muted-foreground">{dateLabel(order.createdAt)} · {order.items.reduce((sum,item)=>sum+item.quantity,0)} unit(s)</p></div><div className="shrink-0 text-right"><p className="text-xs font-semibold tabular-nums">{money(order.totalAmount,order.currency)}</p><span className={"mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-medium "+(payment?.status==="SUCCESS"?"bg-emerald-500/10 text-emerald-600":"bg-amber-500/10 text-amber-600")}>{payment?.status?.replaceAll("_"," ")??"No payment"}</span></div></div><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{order.status.replaceAll("_"," ")}</span><span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{fulfillmentLabel(order)}</span><span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{deliveryLabel(order)}</span>{isException(order)&&<span className="rounded-md bg-amber-500/10 px-2 py-1 text-[10px] text-amber-600">Needs attention</span>}</div></button>;})}
          {!loading&&filtered.length===0&&<div className="p-10 text-center text-sm text-muted-foreground">No orders match this view.</div>}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border/60 px-4 py-3"><span className="text-xs text-muted-foreground">{total===0?0:(page-1)*Number(limit)+1}–{Math.min(page*Number(limit),total)} of {total}</span><div className="flex items-center gap-2"><Select value={limit} onValueChange={value=>{setLimit(value);setPage(1);}}><SelectTrigger className="h-8 w-[72px]"><SelectValue/></SelectTrigger><SelectContent>{["10","20","50","100"].map(value=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select><button type="button" aria-label="Previous page" disabled={page<=1||loading} onClick={()=>setPage(v=>Math.max(1,v-1))} className="rounded-md bg-muted p-2 disabled:opacity-40"><ChevronLeft size={16}/></button><span className="text-xs tabular-nums">{page}/{pages}</span><button type="button" aria-label="Next page" disabled={page>=pages||loading} onClick={()=>setPage(v=>Math.min(pages,v+1))} className="rounded-md bg-muted p-2 disabled:opacity-40"><ChevronRight size={16}/></button></div></div>
      </section>
      <section className="min-w-0 space-y-4">
        {!selected?<div className="rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground">Select an order to view its details.</div>:<><div className="rounded-2xl bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Selected order</p><h2 className="mt-1 text-lg font-semibold">{selected.orderNumber}</h2><p className="mt-1 text-xs text-muted-foreground">Placed {dateLabel(selected.createdAt)}</p></div><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold">{selected.status.replaceAll("_"," ")}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3"><div><p className="text-[10px] text-muted-foreground">Payment</p><p className="mt-1 text-xs font-semibold">{paymentFor(selected)?.status?.replaceAll("_"," ")??"Not recorded"}</p></div><div><p className="text-[10px] text-muted-foreground">Fulfillment</p><p className="mt-1 text-xs font-semibold">{fulfillmentLabel(selected)}</p></div><div><p className="text-[10px] text-muted-foreground">Delivery</p><p className="mt-1 text-xs font-semibold">{deliveryLabel(selected)}</p></div><div><p className="text-[10px] text-muted-foreground">Order total</p><p className="mt-1 text-xs font-semibold">{money(selected.totalAmount,selected.currency)}</p></div></div>
          <div className="mt-4 rounded-xl bg-muted/40 p-3"><h3 className="text-xs font-semibold">Payment verification</h3>{paymentFor(selected)?<div className="mt-3 grid grid-cols-2 gap-3"><div><p className="text-[10px] text-muted-foreground">Provider</p><p className="mt-1 text-xs font-medium">{paymentFor(selected)?.provider}</p></div><div><p className="text-[10px] text-muted-foreground">Amount</p><p className="mt-1 text-xs font-medium">{money(paymentFor(selected)!.amount,paymentFor(selected)!.currency)}</p></div><div><p className="text-[10px] text-muted-foreground">Payment status</p><p className="mt-1 text-xs font-medium">{paymentFor(selected)?.status}</p></div><div><p className="text-[10px] text-muted-foreground">Confirmed at</p><p className="mt-1 text-xs font-medium">{paymentFor(selected)?.paidAt?dateLabel(paymentFor(selected)!.paidAt!):"Not confirmed"}</p></div></div>:<p className="mt-2 text-xs text-muted-foreground">No payment record is attached to this order.</p>}</div>
          <div className="mt-5"><h3 className="text-xs font-semibold">Customer and delivery</h3><p className="mt-2 text-sm font-medium">{selected.customerName||"Customer"}</p><p className="mt-1 text-xs text-muted-foreground">{selected.customerEmail||"No email"} · {selected.customerPhone||"No phone"}</p><p className="mt-2 text-xs leading-5 text-muted-foreground">{addressLabel(selected.shippingAddress)}</p></div>
          <div className="mt-5"><h3 className="text-xs font-semibold">Items ordered</h3><div className="mt-2 space-y-2">{selected.items.map(item=><div key={item.id} className="flex items-start justify-between gap-3 rounded-xl bg-muted/40 p-3"><div className="min-w-0"><p className="text-xs font-medium">{item.productName}</p><p className="mt-1 text-[10px] text-muted-foreground">{item.variantName} · {item.sku}</p></div><span className="shrink-0 text-xs font-semibold">×{item.quantity}</span></div>)}</div></div>
          <div className="mt-5 rounded-xl border p-3"><h3 className="text-xs font-semibold">Staff ownership</h3><p className="mt-1 text-[11px] text-muted-foreground">Currently assigned to {selected.assignedStaffAccount ? selected.assignedStaffAccount.firstName+" "+selected.assignedStaffAccount.lastName : "No one"}.</p><Select value={selected.assignedStaffAccountId ?? "UNASSIGNED"} onValueChange={value=>void updateOrderOperation("assignment",{staffAccountId:value==="UNASSIGNED"?null:value})}><SelectTrigger className="mt-2 h-9"><SelectValue placeholder="Assign staff"/></SelectTrigger><SelectContent><SelectItem value="UNASSIGNED">Unassigned</SelectItem>{staff.map(member=><SelectItem key={member.id} value={member.id}>{member.firstName} {member.lastName} · {member.email}</SelectItem>)}</SelectContent></Select><h3 className="mt-4 text-xs font-semibold">Order hold</h3>{selected.heldAt?<><p className="mt-1 text-xs text-amber-600">On hold: {selected.holdReason}</p><button type="button" disabled={savingOperation} onClick={()=>void updateOrderOperation("hold",{reason:null})} className="mt-2 h-9 rounded-lg border px-3 text-xs font-semibold disabled:opacity-50">Release hold</button></>:<div className="mt-2 flex gap-2"><input value={holdDraft} onChange={e=>setHoldDraft(e.target.value)} placeholder="Reason for hold" className="h-9 min-w-0 flex-1 rounded-lg bg-muted/60 px-3 text-xs"/><button type="button" disabled={savingOperation||holdDraft.trim().length<3} onClick={()=>void updateOrderOperation("hold",{reason:holdDraft.trim()})} className="h-9 rounded-lg border border-amber-500/30 px-3 text-xs font-semibold text-amber-600 disabled:opacity-40">Hold</button></div>}<h3 className="mt-4 text-xs font-semibold">Internal note</h3><div className="mt-2 flex gap-2"><input value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} placeholder="Add a note for staff…" className="h-9 min-w-0 flex-1 rounded-lg bg-muted/60 px-3 text-xs"/><button type="button" disabled={savingOperation||!noteDraft.trim()} onClick={()=>void updateOrderOperation("notes",{note:noteDraft.trim()})} className="h-9 rounded-lg bg-[#0D62F1] px-3 text-xs font-semibold text-white disabled:opacity-40">Add</button></div></div><div className="mt-5"><h3 className="text-xs font-semibold">Operational hand-off</h3><div className="mt-3 grid gap-2 sm:grid-cols-2"><Link href="/warehouse-fulfillment" className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-3 py-2.5 text-xs font-semibold text-white">Open warehouse fulfillment <ArrowRight size={13}/></Link><Link href="/dispatch-delivery" className="inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold">Open dispatch and delivery <Truck size={13}/></Link></div><p className="mt-2 text-[10px] leading-5 text-muted-foreground">Picking, package status and courier actions are performed in their dedicated operational workspaces.</p></div>
          {detailLoading&&<p className="mt-4 text-[10px] text-muted-foreground">Refreshing order details…</p>}
          <div className="mt-5"><h3 className="text-xs font-semibold">Fulfillment packages</h3>{selected.fulfillment?.packages.length?<div className="mt-2 space-y-2">{selected.fulfillment.packages.map(pkg=><div key={pkg.id} className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium">Package {pkg.id.slice(0,8)}</span><span className="text-[10px] text-muted-foreground">{pkg.status.replaceAll("_"," ")}</span></div>{pkg.trackingNumber&&<p className="mt-1 text-[10px] text-muted-foreground">Tracking: {pkg.trackingNumber}</p>}</div>)}</div>:<p className="mt-2 text-xs text-muted-foreground">No fulfillment packages have been created yet.</p>}</div>
        </div><div className="rounded-2xl bg-card p-4 shadow-sm sm:p-5"><h3 className="text-sm font-semibold">Order audit activity</h3>{detail?.auditLogs?.length?<div className="mt-4 space-y-3">{detail.auditLogs.map(log=><div key={log.id} className="flex gap-3"><CheckCircle2 size={15} className="mt-0.5 text-muted-foreground"/><div><p className="text-xs font-medium">{log.action.replaceAll("_"," ")}</p>{log.action==="ORDER_INTERNAL_NOTE_ADDED"&&typeof log.newValues==="object"&&log.newValues!==null&&<p className="mt-1 text-xs text-muted-foreground">{String((log.newValues as Record<string,unknown>).note??"")}</p>}<p className="mt-1 text-[10px] text-muted-foreground">{dateLabel(log.createdAt)} · {[log.staffAccount?.firstName,log.staffAccount?.lastName].filter(Boolean).join(" ")||[log.user?.firstName,log.user?.lastName].filter(Boolean).join(" ")||"System"}</p></div></div>)}</div>:<p className="mt-3 text-xs text-muted-foreground">No audit activity has been recorded for this order.</p>}</div></>}
      </section>
    </div>
  </main>;
}
