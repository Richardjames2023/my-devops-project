import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, ClipboardCheck,
  FilePlus2, MapPin, Package, Truck,
} from "lucide-react";
import { INITIAL_ORDERS, type PurchaseOrderStatus } from "@/lib/purchase-orders";

const statusMeta: Record<PurchaseOrderStatus, { label: string; tone: string; step: number }> = {
  DRAFT: { label: "Draft", tone: "bg-muted text-muted-foreground", step: 0 },
  OPEN: { label: "Open", tone: "bg-sky-500/10 text-sky-500", step: 1 },
  PARTIALLY_RECEIVED: { label: "Partially received", tone: "bg-[#FD6800]/10 text-[#FD6800]", step: 2 },
  RECEIVED: { label: "Received", tone: "bg-emerald-500/10 text-emerald-500", step: 3 },
  CANCELLED: { label: "Cancelled", tone: "bg-rose-500/10 text-rose-500", step: 0 },
};

const money = (amount: number) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", maximumFractionDigits: 0,
}).format(amount);

export default async function PurchaseOrderDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = INITIAL_ORDERS.find((item) => item.id === id);
  if (!order) notFound();

  const meta = statusMeta[order.status];
  const progress = order.orderedUnits ? Math.round((order.receivedUnits / order.orderedUnits) * 100) : 0;
  const steps = [
    { label: "Created", icon: FilePlus2, active: order.status !== "CANCELLED" },
    { label: "Ordered", icon: ClipboardCheck, active: meta.step >= 1 },
    { label: "Receiving", icon: Truck, active: meta.step >= 2 },
    { label: "Received", icon: CheckCircle2, active: meta.step >= 3 },
  ];

  return (
    <main className="purchase-order-details w-full space-y-5">
      <style>{`
        @keyframes po-detail-enter { from { opacity: 0; transform: translateY(7px); } to { opacity: 1; transform: translateY(0); } }
        .purchase-order-details { animation: po-detail-enter 280ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .purchase-order-details { animation: none; } }
      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Link href="/purchasing/orders" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />Back to purchase orders
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{order.reference}</h1>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${meta.tone}`}>{meta.label}</span>
          </div>
          <p className="text-sm text-muted-foreground">{order.supplier}</p>
        </div>
        {order.status !== "DRAFT" && order.status !== "RECEIVED" && order.status !== "CANCELLED" && (
          <Link href="/scan-and-receive" className="inline-flex h-10 items-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0953D0]">
            Receive items <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      <section className="rounded-lg bg-primary-foreground p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Receiving progress</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{progress}%</p>
            <p className="mt-1 text-sm text-muted-foreground">{order.receivedUnits} of {order.orderedUnits} units received</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Purchase order value</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{money(order.total)}</p>
          </div>
        </div>
        <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-[#0D62F1] transition-all" style={{ width: `${progress}%` }} />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return <div key={step.label} className="flex items-center gap-2">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${step.active ? "bg-[#0D62F1]/10 text-[#0D62F1]" : "bg-muted text-muted-foreground"}`}>
                <Icon className="h-4 w-4" />
              </span>
              <div><p className={`text-xs font-medium ${step.active ? "text-foreground" : "text-muted-foreground"}`}>{step.label}</p><p className="text-[10px] text-muted-foreground">{step.active ? "Completed / current" : "Pending"}</p></div>
            </div>;
          })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <section className="space-y-4 rounded-lg bg-primary-foreground p-5">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="font-semibold">Order overview</h2><p className="mt-1 text-xs text-muted-foreground">Supplier order and delivery information</p></div>
            <Package className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="grid gap-4 border-t border-background pt-4 sm:grid-cols-2">
            <div><p className="text-xs text-muted-foreground">Supplier</p><p className="mt-1 text-sm font-medium">{order.supplier}</p></div>
            <div><p className="text-xs text-muted-foreground">Purchase order reference</p><p className="mt-1 text-sm font-medium">{order.reference}</p></div>
            <div><p className="text-xs text-muted-foreground">Created</p><p className="mt-1 text-sm font-medium">{order.createdAt}</p></div>
            <div><p className="text-xs text-muted-foreground">Expected delivery</p><p className="mt-1 flex items-center gap-2 text-sm font-medium"><CalendarDays className="h-4 w-4 text-muted-foreground" />{order.expectedAt}</p></div>
            <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">Receiving location</p><p className="mt-1 flex items-center gap-2 text-sm font-medium"><MapPin className="h-4 w-4 text-muted-foreground" />{order.location}</p></div>
          </div>
        </section>

        <section className="space-y-4 rounded-lg bg-primary-foreground p-5">
          <div><h2 className="font-semibold">Order quantities</h2><p className="mt-1 text-xs text-muted-foreground">Current receiving position</p></div>
          <div className="space-y-3 border-t border-background pt-4">
            <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Products on order</span><span className="font-medium tabular-nums">{order.lineCount}</span></div>
            <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Units ordered</span><span className="font-medium tabular-nums">{order.orderedUnits}</span></div>
            <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Units received</span><span className="font-medium tabular-nums text-emerald-500">{order.receivedUnits}</span></div>
            <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Still expected</span><span className="font-medium tabular-nums">{Math.max(0, order.orderedUnits - order.receivedUnits)}</span></div>
          </div>
          <div className="rounded-md bg-background p-3">
            <p className="text-xs text-muted-foreground">Order description</p>
            <p className="mt-1 text-sm font-medium">{order.itemSummary}</p>
          </div>
        </section>
      </div>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg bg-primary-foreground p-5">
          <h2 className="font-semibold">Order contents</h2>
          <p className="mt-1 text-xs text-muted-foreground">Items included in this supplier order</p>
          <div className="mt-4 flex items-start gap-3 rounded-md bg-background p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#0D62F1]/10 text-[#0D62F1]"><Package className="h-5 w-5" /></span>
            <div className="min-w-0"><p className="text-sm font-medium">{order.itemSummary}</p><p className="mt-1 text-xs text-muted-foreground">{order.lineCount} product lines · {order.orderedUnits} units ordered</p></div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Line-level quantities and unit costs are maintained on the purchase order.</p>
        </div>
        <div className="rounded-lg bg-primary-foreground p-5">
          <h2 className="font-semibold">Receiving history</h2>
          <p className="mt-1 text-xs text-muted-foreground">Current goods-receipt position</p>
          <div className="mt-4 rounded-md bg-background p-4">
            <div className="flex items-center justify-between gap-3"><span className="text-sm text-muted-foreground">Units received</span><span className="text-sm font-semibold tabular-nums">{order.receivedUnits} / {order.orderedUnits}</span></div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#0D62F1]" style={{ width: `${progress}%` }} /></div>
            <p className="mt-3 text-xs text-muted-foreground">{order.receivedUnits > 0 ? `${order.receivedUnits} units have been recorded against this purchase order.` : "No units have been recorded as received against this purchase order yet."}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
