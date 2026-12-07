"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Clock3,
  Package, PackageCheck, Search, Truck, WalletCards, ClipboardCheck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type QueueKey = "all" | "review" | "picking" | "packing" | "dispatch" | "delivery" | "delivered" | "exceptions";
type FulfillmentStage = "Awaiting review" | "Ready to pick" | "Picking" | "Picked" | "Packing" | "Packed" | "Fulfilled";
type DeliveryStage = "Not dispatched" | "Ready for dispatch" | "In delivery" | "Delivered" | "Failed";
type Activity = { title: string; detail: string; time: string; kind: "success" | "info" | "warning" };
type DemoOrder = {
  id: string; number: string; customer: string; email: string; phone: string; address: string;
  assignedTo: string;
  reviewedBy?: string;
  approvedBy?: string;
  cancelled?: boolean;
  overdueForReview?: boolean;
  placedAt: string; total: number; payment: "Paid" | "Pending"; orderStatus: string;
  fulfillment: FulfillmentStage; delivery: DeliveryStage;
  paymentReference?: string;
  paidAt?: string;
  held?: boolean;
  holdReason?: string;
  internalNotes: { text: string; author: string; time: string }[];
  items: { name: string; variant: string; sku: string; quantity: number }[];
  activity: Activity[];
};

const DEMO_STAFF = ["Unassigned", "Richard James", "Ada Okafor", "Samuel Eze", "Fatima Bello"];
const initialOrders: DemoOrder[] = [
  {
    id: "o-1001", number: "CCB-10482", customer: "Amara Okafor", email: "amara.okafor@example.com", phone: "+234 803 555 0142",
    address: "12 Aminu Kano Crescent, Wuse 2, Abuja", placedAt: "07 Dec 2026, 10:42", total: 62500,
    payment: "Paid", orderStatus: "Confirmed", fulfillment: "Awaiting review", delivery: "Not dispatched",
    assignedTo: "Unassigned",
    paymentReference: "PSK-CCB-10482-7F3A", paidAt: "07 Dec 2026 · 10:44", internalNotes: [],
    items: [{ name: "Classic Court Sneakers", variant: "White / EU 38", sku: "SHO-CCS-WHT-38", quantity: 1 }],
    activity: [
      { title: "Payment confirmed", detail: "Paystack · ₦62,500", time: "07 Dec · 10:44", kind: "success" },
      { title: "Order placed", detail: "Customer checkout completed", time: "07 Dec · 10:42", kind: "info" },
    ],
  },
  {
    id: "o-1002", number: "CCB-10481", customer: "Daniel Ibrahim", email: "daniel.ibrahim@example.com", phone: "+234 809 222 0188",
    address: "4 Gana Street, Maitama, Abuja", placedAt: "07 Dec 2026, 09:18", total: 118000,
    payment: "Paid", orderStatus: "Processing", fulfillment: "Picking", delivery: "Not dispatched",
    assignedTo: "Ada Okafor", reviewedBy: "Richard James", approvedBy: "Richard James",
    paymentReference: "PSK-CCB-10481-2B91", paidAt: "07 Dec 2026 · 09:20", internalNotes: [],
    items: [
      { name: "Everyday Leather Tote", variant: "Black / Standard", sku: "BAG-ELT-BLK", quantity: 1 },
      { name: "Minimalist Wristwatch", variant: "Silver", sku: "ACC-MWW-SLV", quantity: 1 },
    ],
    activity: [
      { title: "Picking started", detail: "Warehouse team · 2 items", time: "07 Dec · 09:52", kind: "info" },
      { title: "Payment confirmed", detail: "Paystack · ₦118,000", time: "07 Dec · 09:20", kind: "success" },
      { title: "Order placed", detail: "Customer checkout completed", time: "07 Dec · 09:18", kind: "info" },
    ],
  },
  {
    id: "o-1003", number: "CCB-10479", customer: "Zainab Bello", email: "zainab.bello@example.com", phone: "+234 706 111 9004",
    address: "18 Adetokunbo Ademola Crescent, Wuse 2, Abuja", placedAt: "06 Dec 2026, 16:05", total: 39500,
    payment: "Paid", orderStatus: "Processing", fulfillment: "Packed", delivery: "Ready for dispatch",
    assignedTo: "Samuel Eze", reviewedBy: "Richard James", approvedBy: "Richard James",
    paymentReference: "PSK-CCB-10479-8D42", paidAt: "06 Dec 2026 · 16:07", internalNotes: [],
    items: [{ name: "Studio Crossbody Bag", variant: "Cream", sku: "BAG-SCB-CRM", quantity: 1 }],
    activity: [
      { title: "Package packed", detail: "1 package · Awaiting courier handover", time: "07 Dec · 11:06", kind: "success" },
      { title: "Picking completed", detail: "Items verified", time: "07 Dec · 10:38", kind: "success" },
      { title: "Payment confirmed", detail: "Paystack · ₦39,500", time: "06 Dec · 16:07", kind: "success" },
    ],
  },
  {
    id: "o-1004", number: "CCB-10476", customer: "Tunde Adeyemi", email: "tunde.adeyemi@example.com", phone: "+234 812 444 1033",
    address: "22 Usuma Street, Maitama, Abuja", placedAt: "06 Dec 2026, 12:31", total: 84000,
    payment: "Paid", orderStatus: "Fulfilled", fulfillment: "Fulfilled", delivery: "In delivery",
    assignedTo: "Fatima Bello", reviewedBy: "Richard James", approvedBy: "Richard James",
    paymentReference: "PSK-CCB-10476-1A55", paidAt: "06 Dec 2026 · 12:34", internalNotes: [],
    items: [{ name: "Wireless Noise-Cancelling Headphones", variant: "Midnight Black", sku: "AUD-HDP-001", quantity: 1 }],
    activity: [
      { title: "Out for delivery", detail: "Assigned delivery agent · Package 1 of 1", time: "07 Dec · 08:35", kind: "info" },
      { title: "Courier handover", detail: "Package dispatched", time: "07 Dec · 07:50", kind: "success" },
      { title: "Package packed", detail: "Verified and sealed", time: "06 Dec · 17:10", kind: "success" },
    ],
  },
  {
    id: "o-1005", number: "CCB-10470", customer: "Chika Nwosu", email: "chika.nwosu@example.com", phone: "+234 803 909 1180",
    address: "7 Kado Estate Road, Kado, Abuja", placedAt: "05 Dec 2026, 14:10", total: 24500,
    payment: "Paid", orderStatus: "Completed", fulfillment: "Fulfilled", delivery: "Delivered",
    assignedTo: "Fatima Bello", reviewedBy: "Richard James", approvedBy: "Richard James",
    paymentReference: "PSK-CCB-10470-4E10", paidAt: "05 Dec 2026 · 14:12", internalNotes: [],
    items: [{ name: "Essential Cotton Shirt", variant: "White / Medium", sku: "APP-ECS-WHT-M", quantity: 1 }],
    activity: [
      { title: "Delivered", detail: "Recipient confirmed · Proof recorded", time: "06 Dec · 13:22", kind: "success" },
      { title: "Out for delivery", detail: "Assigned delivery agent", time: "06 Dec · 10:18", kind: "info" },
      { title: "Payment confirmed", detail: "Paystack · ₦24,500", time: "05 Dec · 14:12", kind: "success" },
    ],
  },
  {
    id: "o-1006", number: "CCB-10468", customer: "Ifeoma Eze", email: "ifeoma.eze@example.com", phone: "+234 807 330 5501",
    address: "Customer address requires confirmation", placedAt: "05 Dec 2026, 11:20", total: 78500,
    payment: "Paid", orderStatus: "Confirmed", fulfillment: "Awaiting review", delivery: "Not dispatched",
    assignedTo: "Unassigned", overdueForReview: true,
    paymentReference: "PSK-CCB-10468-9C27", paidAt: "05 Dec 2026 · 11:22", internalNotes: [],
    items: [{ name: "Minimalist Wristwatch", variant: "Gold", sku: "ACC-MWW-GLD", quantity: 1 }],
    activity: [
      { title: "Address flagged", detail: "Delivery team requires address confirmation", time: "05 Dec · 11:25", kind: "warning" },
      { title: "Payment confirmed", detail: "Paystack · ₦78,500", time: "05 Dec · 11:22", kind: "success" },
    ],
  },
];

const stages = ["Review", "Picking", "Packing", "Dispatch", "Delivery"];
const queues: { key: QueueKey; label: string; icon: typeof Package }[] = [
  { key: "all", label: "All orders", icon: Package },
  { key: "review", label: "Paid to review", icon: ClipboardCheck },
  { key: "picking", label: "Picking", icon: Package },
  { key: "packing", label: "Packing", icon: PackageCheck },
  { key: "dispatch", label: "Ready for dispatch", icon: Truck },
  { key: "delivery", label: "In delivery", icon: Truck },
  { key: "exceptions", label: "Exceptions", icon: AlertCircle },
];
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(amount);
const hasAddressIssue = (order: DemoOrder) => order.address.toLowerCase().includes("requires");
function isException(order: DemoOrder) { return Boolean(order.held) || hasAddressIssue(order) || order.delivery === "Failed"; }
function belongsToQueue(order: DemoOrder, queue: QueueKey) {
  if (order.cancelled || order.delivery === "Delivered") return queue === "delivered";
  if (queue === "all") return true;
  if (queue === "review") return order.payment === "Paid" && order.fulfillment === "Awaiting review" && !isException(order);
  if (queue === "picking") return ["Ready to pick", "Picking", "Picked"].includes(order.fulfillment);
  if (queue === "packing") return ["Packing"].includes(order.fulfillment);
  if (queue === "dispatch") return order.delivery === "Ready for dispatch";
  if (queue === "delivery") return order.delivery === "In delivery";
  if (queue === "delivered") return order.delivery === "Delivered";
  return isException(order);
}
function getNextAction(order: DemoOrder) {
  if (order.held) return { label: "Order on hold", detail: order.holdReason || "This order is paused until the hold is released.", blocked: true };
  if (hasAddressIssue(order)) return { label: "Resolve delivery details", detail: "Confirm the customer's delivery address before approving this order.", blocked: true };
  if (order.payment !== "Paid") return { label: "Await payment", detail: "Only confirmed paid orders can enter warehouse preparation.", blocked: true };
  if (order.fulfillment === "Awaiting review") return { label: "Approve order for picking", detail: "Check the items, quantities, stock availability and delivery address first.", blocked: false };
  if (order.fulfillment === "Ready to pick") return { label: "Start picking", detail: "Collect each item and variant from its warehouse location.", blocked: false };
  if (order.fulfillment === "Picking") return { label: "Complete picking", detail: "Confirm that every requested item and quantity has been collected.", blocked: false };
  if (order.fulfillment === "Picked") return { label: "Start packing", detail: "Verify the picked items and prepare the package.", blocked: false };
  if (order.fulfillment === "Packing") return { label: "Complete packing", detail: "Confirm the package is sealed and ready for courier handover.", blocked: false };
  if (order.delivery === "Ready for dispatch") return { label: "Hand over to courier", detail: "Record the courier handover before marking this order in delivery.", blocked: false };
  if (order.delivery === "In delivery") return { label: "Confirm delivery", detail: "Record successful receipt by the customer or authorised recipient.", blocked: false };
  return { label: "Workflow complete", detail: "This order has been delivered.", blocked: true };
}

export default function OrdersAndPickingPage() {
  const [orders, setOrders] = useState(initialOrders);
  const [queue, setQueue] = useState<QueueKey>("all");
  const [workspace, setWorkspace] = useState<"active" | "completed" | "cancelled">("active");
  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("All staff");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "highest">("newest");
  const [savedView, setSavedView] = useState("All orders");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState("5");
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnError, setReturnError] = useState("");
  const [selectedId, setSelectedId] = useState(initialOrders[0].id);
  const [noteDraft, setNoteDraft] = useState("");
  const [holdReasonDraft, setHoldReasonDraft] = useState("");
  const selected = orders.find((order) => order.id === selectedId) ?? orders[0];
  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      const inWorkspace = workspace === "completed" ? order.delivery === "Delivered" : workspace === "cancelled" ? Boolean(order.cancelled) : order.delivery !== "Delivered" && !order.cancelled;
      const savedViewMatch = savedView === "My orders awaiting review" ? order.assignedTo === "Richard James" && order.fulfillment === "Awaiting review"
        : savedView === "Unassigned paid orders" ? order.assignedTo === "Unassigned" && order.payment === "Paid"
        : savedView === "Orders awaiting picking" ? ["Ready to pick", "Picking", "Picked"].includes(order.fulfillment)
        : savedView === "Orders held for customer confirmation" ? Boolean(order.held) || hasAddressIssue(order)
        : savedView === "Orders waiting for dispatch" ? order.delivery === "Ready for dispatch"
        : savedView === "Orders overdue for review" ? order.fulfillment === "Awaiting review" && order.payment === "Paid" && Boolean(order.overdueForReview)
        : true;
      return inWorkspace && (workspace !== "active" || belongsToQueue(order, queue)) && savedViewMatch &&
        (assigneeFilter === "All staff" || order.assignedTo === assigneeFilter) &&
        (!term || [order.number, order.customer, order.email, order.phone, ...order.items.map((item) => item.sku)].some((value) => value.toLowerCase().includes(term)));
    }).sort((a,b) => sortOrder === "highest" ? b.total-a.total : sortOrder === "oldest" ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id));
  }, [orders, queue, search, workspace, assigneeFilter, sortOrder, savedView]);
  const numericPageSize = Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / numericPageSize));
  const visibleOrders = filteredOrders.slice((page-1)*numericPageSize, page*numericPageSize);

  const assignOrder = (staff: string) => {
    setOrders((current) => current.map((order) => order.id === selected.id
      ? { ...order, assignedTo: staff, activity: [{ title: "Order assignment changed", detail: `Assigned to ${staff} by current demo user.`, time: "Just now", kind: "info" as const }, ...order.activity] }
      : order));
  };

  const returnToReview = () => {
    if (!["Ready to pick", "Picking"].includes(selected.fulfillment) || selected.held) return;
    setReturnError("");
    setReturnDialogOpen(true);
  };

  const confirmReturnToReview = () => {
    const reason = returnReason.trim();
    if (!reason) { setReturnError("Enter a reason before returning this order to review."); return; }
    setOrders((current) => current.map((order) => order.id === selected.id
      ? { ...order, fulfillment: "Awaiting review", orderStatus: "Confirmed", reviewedBy: undefined, approvedBy: undefined,
          activity: [{ title: "Returned to review", detail: `Reason: ${reason} · Reversed by current demo operator`, time: "Just now", kind: "warning" as const }, ...order.activity] }
      : order));
    setReturnDialogOpen(false);
    setReturnReason("");
    setReturnError("");
  };

  const addInternalNote = () => {
    const text = noteDraft.trim();
    if (!text) return;
    setOrders((current) => current.map((order) => order.id === selected.id
      ? { ...order, internalNotes: [{ text, author: "You", time: "Just now" }, ...order.internalNotes],
          activity: [{ title: "Internal note added", detail: text, time: "Just now", kind: "info" as const }, ...order.activity] }
      : order));
    setNoteDraft("");
  };

  const holdOrder = () => {
    const reason = holdReasonDraft.trim();
    if (!reason || selected.held || selected.delivery === "Delivered") return;
    setOrders((current) => current.map((order) => order.id === selected.id
      ? { ...order, held: true, holdReason: reason,
          activity: [{ title: "Order placed on hold", detail: `${reason} · By current demo user`, time: "Just now", kind: "warning" as const }, ...order.activity] }
      : order));
    setHoldReasonDraft("");
  };

  const releaseOrder = () => {
    if (!selected.held) return;
    setOrders((current) => current.map((order) => order.id === selected.id
      ? { ...order, held: false, holdReason: undefined,
          activity: [{ title: "Order hold released", detail: "Order returned to its previous workflow stage.", time: "Just now", kind: "success" as const }, ...order.activity] }
      : order));
  };

  const runNextAction = () => {
    if (selected.held) return;
    const action = getNextAction(selected);
    if (action.blocked) return;
    setOrders((current) => current.map((order) => {
      if (order.id !== selected.id) return order;
      let fulfillment = order.fulfillment;
      let delivery = order.delivery;
      let orderStatus = order.orderStatus;
      let title = action.label;
      let detail = "Sample order updated locally in preview mode.";
      if (fulfillment === "Awaiting review") { fulfillment = "Ready to pick"; orderStatus = "Processing"; detail = "Reviewed and approved by current demo user; released to picking."; }
      else if (fulfillment === "Ready to pick") { fulfillment = "Picking"; detail = "Warehouse picking started."; }
      else if (fulfillment === "Picking") { fulfillment = "Picked"; detail = "All sample order items and quantities confirmed as picked."; }
      else if (fulfillment === "Picked") { fulfillment = "Packing"; detail = "Packing started after item verification."; }
      else if (fulfillment === "Packing") { fulfillment = "Packed"; delivery = "Ready for dispatch"; detail = "Package sealed and moved to the dispatch queue."; }
      else if (delivery === "Ready for dispatch") { delivery = "In delivery"; fulfillment = "Fulfilled"; orderStatus = "Fulfilled"; detail = "Courier handover recorded in this local preview."; }
      else if (delivery === "In delivery") { delivery = "Delivered"; orderStatus = "Completed"; detail = "Delivery confirmed in this local preview."; }
      return { ...order, fulfillment, delivery, orderStatus,
        reviewedBy: order.fulfillment === "Awaiting review" && fulfillment === "Ready to pick" ? "Current demo user" : order.reviewedBy,
        approvedBy: order.fulfillment === "Awaiting review" && fulfillment === "Ready to pick" ? "Current demo user" : order.approvedBy,
        activity: [{ title, detail: `${detail} · By current demo user`, time: "Just now", kind: "success" as const }, ...order.activity] };
    }));
  };

  const stats = [
    { label: "Paid orders", value: orders.filter((order) => order.payment === "Paid").length, icon: WalletCards },
    { label: "Awaiting review", value: orders.filter((order) => belongsToQueue(order, "review")).length, icon: Clock3 },
    { label: "Ready for dispatch", value: orders.filter((order) => belongsToQueue(order, "dispatch")).length, icon: PackageCheck },
    { label: "Delivery exceptions", value: orders.filter((order) => belongsToQueue(order, "exceptions")).length, icon: AlertCircle },
  ];
  const nextAction = getNextAction(selected);
  const activeStage = selected.delivery === "Delivered" ? 5 : selected.delivery === "In delivery" ? 4 : selected.delivery === "Ready for dispatch" ? 3 : selected.fulfillment === "Packed" ? 3 : selected.fulfillment === "Packing" || selected.fulfillment === "Picked" ? 2 : selected.fulfillment === "Picking" || selected.fulfillment === "Ready to pick" ? 1 : 0;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-10 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Operations <ChevronRight size={13}/> <span className="text-foreground">Orders and picking</span></div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Orders and picking</h1><span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-600">Preview mode</span></div>
          <p className="mt-1 text-sm text-muted-foreground">Review every paid order before releasing it to the warehouse.</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground"><Clock3 size={14}/> Preview mode</div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => <div key={stat.label} className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-sm"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground"><stat.icon size={18}/></div><div><p className="text-xs text-muted-foreground">{stat.label}</p><p className="mt-0.5 text-xl font-semibold tabular-nums">{stat.value}</p></div></div>)}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3">
        {(["active", "completed", "cancelled"] as const).map((view) => <button key={view} type="button" onClick={() => { setWorkspace(view); setPage(1); if (view !== "active") setQueue("all"); }} className={`rounded-lg px-3 py-2 text-xs font-medium capitalize ${workspace === view ? "bg-[#0D62F1] text-white" : "bg-muted text-muted-foreground"}`}>{view === "active" ? "Active orders" : view === "completed" ? "Completed history" : "Cancelled orders"}</button>)}
        <span className="ml-auto text-[10px] text-muted-foreground">{filteredOrders.length} matching sample orders</span>
      </div>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
        <section className="min-w-0 self-start overflow-hidden rounded-2xl bg-card shadow-sm">
          <div className="border-b border-border/60 p-4">
            {workspace === "active" && <div className="flex flex-wrap gap-2">
              {queues.map((item) => {
                const Icon = item.icon;
                const active = queue === item.key;
                const count = orders.filter((order) => belongsToQueue(order, item.key)).length;
                return <button key={item.key} type="button" onClick={() => { setQueue(item.key); setPage(1); }} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${active ? "bg-[#0D62F1] text-white" : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"}`}><Icon size={13}/>{item.label}<span className={`rounded-md px-1.5 py-0.5 text-[10px] ${active ? "bg-white/15" : "bg-background"}`}>{count}</span></button>;
              })}
            </div>}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search orders, customer, phone or SKU" className="h-10 w-full rounded-xl bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></div>
              <Select value={sortOrder} onValueChange={(value) => { setSortOrder(value as typeof sortOrder); setPage(1); }}><SelectTrigger className="h-10 w-full rounded-xl border-0 bg-muted/60 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="oldest">Oldest first</SelectItem><SelectItem value="highest">Highest value</SelectItem></SelectContent></Select>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Select value={savedView} onValueChange={(value) => { setSavedView(value); setPage(1); }}><SelectTrigger aria-label="Saved order views" className="h-10 w-full rounded-lg border-0 bg-muted/60 text-sm"><SelectValue /></SelectTrigger><SelectContent>{["All orders", "My orders awaiting review", "Unassigned paid orders", "Orders awaiting picking", "Orders held for customer confirmation", "Orders waiting for dispatch", "Orders overdue for review"].map((view) => <SelectItem key={view} value={view}>{view}</SelectItem>)}</SelectContent></Select>
              <Select value={assigneeFilter} onValueChange={(value) => { setAssigneeFilter(value); setPage(1); }}><SelectTrigger aria-label="Assigned staff filter" className="h-10 w-full rounded-lg border-0 bg-muted/60 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="All staff">All staff</SelectItem>{DEMO_STAFF.map((staff) => <SelectItem key={staff} value={staff}>{staff}</SelectItem>)}</SelectContent></Select>
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground">Order managers or authorised supervisors assign orders. Staff can filter their own, unassigned or team orders.</p>
          </div>
          <div className="divide-y divide-border/60">
            {visibleOrders.map((order) => <button key={order.id} type="button" onClick={() => setSelectedId(order.id)} className={`w-full p-4 text-left transition-colors hover:bg-muted/30 ${selectedId === order.id ? "bg-[#0D62F1]/5" : ""}`}>
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold">{order.number}</p><p className="mt-1 truncate text-sm">{order.customer}</p><p className="mt-1 text-[11px] text-muted-foreground">{order.placedAt} · {order.items.reduce((sum, item) => sum + item.quantity, 0)} item(s)</p></div><div className="shrink-0 text-right"><p className="text-xs font-semibold tabular-nums">{money(order.total)}</p><span className="mt-2 inline-flex rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-600">{order.payment}</span></div></div>
              <div className="mt-3 flex flex-wrap gap-2"><span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{order.fulfillment}</span><span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{order.delivery}</span>{(isException(order) || order.overdueForReview) && <span className="rounded-md bg-amber-500/10 px-2 py-1 text-[10px] text-amber-600">{order.held ? "On hold" : order.overdueForReview ? "Overdue" : "Needs attention"}</span>}</div>
            </button>)}
            {visibleOrders.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">No sample orders in this queue.</div>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 px-4 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium tabular-nums text-foreground">Showing {filteredOrders.length === 0 ? 0 : (page-1)*numericPageSize+1}–{Math.min(page*numericPageSize, filteredOrders.length)} of {filteredOrders.length} orders</p>
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><span>Rows</span><Select value={pageSize} onValueChange={(value) => { setPageSize(value); setPage(1); }}><SelectTrigger aria-label="Rows per page" className="h-9 w-[76px] border-0 bg-muted/60 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="5">5</SelectItem><SelectItem value="10">10</SelectItem><SelectItem value="25">25</SelectItem><SelectItem value="50">50</SelectItem></SelectContent></Select><span>per page</span></div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page<=1} onClick={() => setPage((value) => Math.max(1,value-1))} className="inline-flex h-10 items-center gap-1 rounded-lg bg-muted px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={16}/>Previous</button>
              <span className="min-w-[100px] text-center text-sm font-semibold tabular-nums">Page {page} of {totalPages}</span>
              <button type="button" disabled={page>=totalPages} onClick={() => setPage((value) => Math.min(totalPages,value+1))} className="inline-flex h-10 items-center gap-1 rounded-lg bg-muted px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40">Next<ChevronRight size={16}/></button>
            </div>
          </div>
        </section>

        <section className="min-w-0 space-y-4">
          <div className="rounded-2xl bg-card p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Selected order</p><h2 className="mt-1 text-lg font-semibold">{selected.number}</h2><p className="mt-1 text-xs text-muted-foreground">Placed {selected.placedAt}</p></div><span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-600">Payment · {selected.payment}</span></div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3"><div><p className="text-[10px] text-muted-foreground">Order status</p><p className="mt-1 text-xs font-semibold">{selected.orderStatus}</p></div><div><p className="text-[10px] text-muted-foreground">Fulfillment status</p><p className="mt-1 text-xs font-semibold">{selected.fulfillment}</p></div><div><p className="text-[10px] text-muted-foreground">Delivery status</p><p className="mt-1 text-xs font-semibold">{selected.delivery}</p></div><div><p className="text-[10px] text-muted-foreground">Order total</p><p className="mt-1 text-xs font-semibold tabular-nums">{money(selected.total)}</p></div></div>
            <div className="mt-4 rounded-xl bg-muted/40 p-3">
              <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold">Payment verification</h3><span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600">Confirmed</span></div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div><p className="text-[10px] text-muted-foreground">Provider</p><p className="mt-1 text-xs font-medium">Paystack</p></div>
                <div><p className="text-[10px] text-muted-foreground">Amount received</p><p className="mt-1 text-xs font-medium">{money(selected.total)}</p></div>
                <div><p className="text-[10px] text-muted-foreground">Payment reference</p><p className="mt-1 break-all text-xs font-medium">{selected.paymentReference || "Not available in preview"}</p></div>
                <div><p className="text-[10px] text-muted-foreground">Confirmed at</p><p className="mt-1 text-xs font-medium">{selected.paidAt || "Not available"}</p></div>
              </div>
              <p className="mt-3 text-[10px] text-muted-foreground">Illustrative payment details for this sample order; not a live Paystack verification.</p>
            </div>
            <div className="mt-5"><h3 className="text-xs font-semibold">Workflow progress</h3><div className="mt-3 grid grid-cols-5 gap-1.5">{stages.map((stage, index) => <div key={stage}><div className={`h-1.5 rounded-full ${index < activeStage ? "bg-emerald-500" : index === activeStage ? "bg-[#0D62F1]" : "bg-muted"}`}/><p className={`mt-1.5 text-[9px] sm:text-[10px] ${index === activeStage ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{stage}</p></div>)}</div></div>
            <div className={`mt-5 rounded-xl border p-3 ${nextAction.blocked ? "border-amber-500/20 bg-amber-500/5" : "border-[#0D62F1]/20 bg-[#0D62F1]/5"}`}>
              <div className="flex items-center gap-2">{nextAction.blocked ? <AlertCircle size={15} className="text-amber-600"/> : <ArrowRight size={15} className="text-[#0D62F1]"/>}<p className="text-xs font-semibold">Next step · {nextAction.label}</p></div>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{nextAction.detail}</p>
              {!nextAction.blocked && <button type="button" onClick={runNextAction} className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white hover:bg-blue-700">{nextAction.label}<ArrowRight size={13}/></button>}
              {isException(selected) && <p className="mt-2 text-[10px] text-amber-700">This sample order is held out of the normal workflow until its delivery details are corrected.</p>}
            </div>
            <div className={`mt-4 rounded-xl border p-3 ${selected.held ? "border-amber-500/30 bg-amber-500/5" : "border-border/60 bg-muted/20"}`}>
              <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold">Order controls</h3>{selected.held && <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-600">On hold</span>}</div>
              {selected.held ? <><p className="mt-2 text-xs text-muted-foreground">Reason: {selected.holdReason}</p><button type="button" onClick={releaseOrder} className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-muted">Release hold <ArrowRight size={13}/></button></> :
                selected.delivery !== "Delivered" ? <><label className="mt-2 block text-[10px] text-muted-foreground" htmlFor="hold-reason">Place order on hold · reason required</label><div className="mt-2 flex gap-2"><input id="hold-reason" value={holdReasonDraft} onChange={(event) => setHoldReasonDraft(event.target.value)} placeholder="e.g. Customer address needs confirmation" className="h-9 min-w-0 flex-1 rounded-lg bg-muted/60 px-3 text-[11px] outline-none focus:ring-2 focus:ring-amber-500/20"/><button type="button" onClick={holdOrder} disabled={!holdReasonDraft.trim()} className="rounded-lg border border-amber-500/30 px-3 text-xs font-semibold text-amber-600 disabled:cursor-not-allowed disabled:opacity-40">Hold</button></div></> : <p className="mt-2 text-xs text-muted-foreground">Delivered orders cannot be placed on hold.</p>}
            </div>
            <div className="mt-5 rounded-xl bg-muted/30 p-3">
              <h3 className="text-xs font-semibold">Internal notes</h3>
              <p className="mt-1 text-[10px] text-muted-foreground">Visible to staff only. These are not sent to the customer.</p>
              <div className="mt-3 flex gap-2"><input value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Add an internal note…" className="h-9 min-w-0 flex-1 rounded-lg bg-muted/60 px-3 text-[11px] outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/><button type="button" onClick={addInternalNote} disabled={!noteDraft.trim()} className="rounded-lg bg-[#0D62F1] px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Add note</button></div>
              {selected.internalNotes.length > 0 ? <div className="mt-3 space-y-2">{selected.internalNotes.map((note, index) => <div key={`${note.time}-${index}`} className="rounded-lg bg-background p-3"><p className="text-xs">{note.text}</p><p className="mt-1 text-[10px] text-muted-foreground">{note.author} · {note.time} · Internal</p></div>)}</div> : <p className="mt-3 text-[10px] text-muted-foreground">No internal notes yet.</p>}
            </div>
            <div className="mt-5 rounded-xl bg-muted/30 p-3">
              <h3 className="text-xs font-semibold">Staff ownership & review accountability</h3>
              <label className="mt-3 block text-[10px] text-muted-foreground" htmlFor="order-assignee">Assigned staff member</label>
              <Select value={selected.assignedTo} onValueChange={assignOrder}><SelectTrigger id="order-assignee" className="mt-1 h-10 w-full border-0 bg-background text-sm"><SelectValue /></SelectTrigger><SelectContent>{DEMO_STAFF.map((staff) => <SelectItem key={staff} value={staff}>{staff}</SelectItem>)}</SelectContent></Select>
              <div className="mt-3 grid grid-cols-2 gap-3"><div><p className="text-[10px] text-muted-foreground">Reviewed by</p><p className="mt-1 text-xs font-medium">{selected.reviewedBy || "Not reviewed yet"}</p></div><div><p className="text-[10px] text-muted-foreground">Approved by</p><p className="mt-1 text-xs font-medium">{selected.approvedBy || "Not approved yet"}</p></div></div>

              {(selected.fulfillment === "Ready to pick" || selected.fulfillment === "Picking") && !selected.held && <button type="button" onClick={returnToReview} className="mt-3 w-full rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-semibold text-amber-600">Return to review</button>}
              {selected.fulfillment === "Picking" && <p className="mt-2 text-[10px] text-amber-600">Confirm that no picked stock needs reconciliation before reversing this stage.</p>}
            </div>
            <div className="mt-5"><h3 className="text-xs font-semibold">Customer</h3><p className="mt-2 text-sm font-medium">{selected.customer}</p><p className="mt-1 text-xs text-muted-foreground">{selected.email} · {selected.phone}</p><p className="mt-2 text-xs leading-5 text-muted-foreground">{selected.address}</p></div>
            <div className="mt-5"><h3 className="text-xs font-semibold">Items to fulfil</h3><div className="mt-2 space-y-2">{selected.items.map((item) => <div key={item.sku} className="flex items-start justify-between gap-3 rounded-xl bg-muted/40 p-3"><div className="min-w-0"><p className="text-xs font-medium">{item.name}</p><p className="mt-1 text-[10px] text-muted-foreground">{item.variant} · {item.sku}</p></div><span className="shrink-0 text-xs font-semibold">×{item.quantity}</span></div>)}</div></div>

          </div>

          <div className="rounded-2xl bg-card p-4 shadow-sm sm:p-5">
            <h3 className="text-sm font-semibold">Order activity</h3>
            <div className="mt-4 space-y-4">{selected.activity.map((event, index) => <div key={`${event.title}-${index}`} className="flex gap-3"><div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${event.kind === "success" ? "bg-emerald-500/10 text-emerald-600" : event.kind === "warning" ? "bg-amber-500/10 text-amber-600" : "bg-[#0D62F1]/10 text-[#0D62F1]"}`}>{event.kind === "success" ? <CheckCircle2 size={14}/> : event.kind === "warning" ? <AlertCircle size={14}/> : <Clock3 size={14}/>}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{event.title}</p><span className="text-[10px] text-muted-foreground">{event.time}</span></div><p className="mt-1 text-[11px] text-muted-foreground">{event.detail}</p></div></div>)}</div>
          </div>
        </section>
      </div>
      {returnDialogOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReturnDialogOpen(false); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="return-review-title" className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-4"><div><h2 id="return-review-title" className="text-lg font-semibold">Return order to review</h2><p className="mt-1 text-sm text-muted-foreground">Move {selected.number} back to Paid to review.</p></div><button type="button" aria-label="Close dialog" onClick={() => setReturnDialogOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={18}/></button></div>
          <div className="mt-4 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">Before continuing, confirm that any items already picked have been returned to stock or reconciled.</div>
          <label htmlFor="return-review-reason" className="mt-4 block text-sm font-medium">Reason for correction <span className="text-destructive">*</span></label>
          <textarea id="return-review-reason" value={returnReason} onChange={(event) => { setReturnReason(event.target.value); setReturnError(""); }} rows={4} autoFocus placeholder="Explain why this order needs to return to review…" className="mt-2 w-full resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus:border-[#0D62F1] focus:ring-2 focus:ring-[#0D62F1]/15"/>
          {returnError && <p role="alert" className="mt-2 text-sm text-destructive">{returnError}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setReturnDialogOpen(false)} className="h-10 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted">Cancel</button><button type="button" onClick={confirmReturnToReview} disabled={!returnReason.trim()} className="h-10 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40">Confirm return to review</button></div>
        </div>
      </div>}
    </div>
  );
}
