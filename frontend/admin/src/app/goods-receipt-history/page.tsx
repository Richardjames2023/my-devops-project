"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CalendarDays, ClipboardList, Package, RefreshCw, Search, Warehouse } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type ReceiptLine = {
  id: string;
  deliveredQuantity: number;
  acceptedQuantity: number;
  damagedQuantity: number;
  batchNumber?: string | null;
  expiryDate?: string | null;
  purchaseOrderLine: {
    productVariant: {
      sku: string;
      name: string;
      product: { name: string };
    };
  };
};
type GoodsReceipt = {
  id: string;
  receiptNumber: string;
  receivedAt: string;
  notes?: string | null;
  warehouse?: { id: string; code: string; name: string } | null;
  purchaseOrder?: { id: string; reference: string; supplierName: string; status: string } | null;
  receivedBy?: { firstName: string; lastName: string } | null;
  lines: ReceiptLine[];
  inspections?: Array<{ id: string; reference: string; inspectedAt: string }>;
};

const dateTime = (value: string) => new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));

export default function GoodsReceiptHistoryPage() {
  const { request, ready } = useStaffSession();
  const [receipts, setReceipts] = useState<GoodsReceipt[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await request("/api/v1/warehouse/goods-receipts");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load goods receipt history.");
      setReceipts(payload.goodsReceipts ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load goods receipt history.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return receipts;
    return receipts.filter(receipt => [
      receipt.receiptNumber,
      receipt.purchaseOrder?.reference,
      receipt.purchaseOrder?.supplierName,
      receipt.warehouse?.name,
      receipt.warehouse?.code,
      ...receipt.lines.flatMap(line => [
        line.purchaseOrderLine.productVariant.product.name,
        line.purchaseOrderLine.productVariant.name,
        line.purchaseOrderLine.productVariant.sku,
      ]),
    ].some(value => value?.toLowerCase().includes(term)));
  }, [receipts, search]);

  return (
    <main className="warehouse-page w-full max-w-none space-y-5 px-0.5 pb-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Warehouse className="h-4 w-4"/><span>Warehouse</span><span className="text-muted-foreground/50">/</span>
            <Link href="/scan-and-receive" className="hover:text-foreground">Scan and receive</Link><span className="text-muted-foreground/50">/</span>
            <span className="text-foreground">Goods receipt history</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Goods receipt history</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review recorded supplier deliveries and the quantities received into each warehouse.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/scan-and-receive" className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><ArrowLeft className="h-4 w-4"/>Back to receiving</Link>
          <button onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Refresh</button>
        </div>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}

      <section className="rounded-lg bg-card">
        <div className="flex flex-col gap-3 border-b border-border/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold">Recorded receipts</h2><p className="mt-1 text-xs text-muted-foreground">{filtered.length} of {receipts.length} receipts</p></div>
          <div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search receipt, supplier, PO or product" aria-label="Search goods receipts" className="h-9 w-full rounded-md border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"/></div>
        </div>

        {loading ? <div className="p-10 text-center text-sm text-muted-foreground">Loading goods receipt history…</div>
          : filtered.length === 0 ? <div className="p-10 text-center"><ClipboardList className="mx-auto h-8 w-8 text-muted-foreground"/><p className="mt-3 text-sm font-medium">{receipts.length ? "No matching receipts" : "No goods receipts recorded yet"}</p><p className="mt-1 text-xs text-muted-foreground">{receipts.length ? "Try another search term." : "Completed receiving records will appear here."}</p></div>
          : <div className="divide-y divide-border/60">
            {filtered.map(receipt => {
              const delivered = receipt.lines.reduce((sum, line) => sum + line.deliveredQuantity, 0);
              const accepted = receipt.lines.reduce((sum, line) => sum + line.acceptedQuantity, 0);
              const damaged = receipt.lines.reduce((sum, line) => sum + line.damagedQuantity, 0);
              return <article key={receipt.id} className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{receipt.receiptNumber}</h3><span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium">{receipt.purchaseOrder?.reference ?? "Purchase order unavailable"}</span></div>
                    <p className="mt-1 text-sm text-muted-foreground">{receipt.purchaseOrder?.supplierName ?? "Supplier unavailable"} · {receipt.warehouse?.name ?? "Warehouse unavailable"}</p>
                  </div>
                  <div className="shrink-0 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5"/>{dateTime(receipt.receivedAt)}</span></div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md bg-secondary/40 p-3"><p className="text-[11px] text-muted-foreground">Products</p><p className="mt-1 text-lg font-semibold tabular-nums">{receipt.lines.length}</p></div>
                  <div className="rounded-md bg-secondary/40 p-3"><p className="text-[11px] text-muted-foreground">Delivered</p><p className="mt-1 text-lg font-semibold tabular-nums">{delivered}</p></div>
                  <div className="rounded-md bg-secondary/40 p-3"><p className="text-[11px] text-muted-foreground">Accepted / staged</p><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600">{accepted}</p></div>
                  <div className="rounded-md bg-secondary/40 p-3"><p className="text-[11px] text-muted-foreground">Damaged / quarantined</p><p className="mt-1 text-lg font-semibold tabular-nums text-amber-600">{damaged}</p></div>
                </div>
                <div className="divide-y rounded-md border">
                  {receipt.lines.map(line => <div key={line.id} className="flex flex-col gap-1 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0"><p className="truncate font-medium">{line.purchaseOrderLine.productVariant.product.name} · {line.purchaseOrderLine.productVariant.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{line.purchaseOrderLine.productVariant.sku}{line.batchNumber ? ` · Batch ${line.batchNumber}` : ""}{line.expiryDate ? ` · Expires ${new Date(line.expiryDate).toLocaleDateString()}` : ""}</p></div>
                    <p className="shrink-0 text-xs tabular-nums text-muted-foreground">Delivered {line.deliveredQuantity} · Accepted {line.acceptedQuantity} · Damaged {line.damagedQuantity}</p>
                  </div>)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Received by {receipt.receivedBy ? `${receipt.receivedBy.firstName} ${receipt.receivedBy.lastName}` : "Staff member"}</span>
                  <span>{receipt.inspections?.length ? `${receipt.inspections.length} inspection record(s)` : "Awaiting inspection"}</span>
                </div>
                {receipt.notes && <p className="text-xs text-muted-foreground">Notes: {receipt.notes}</p>}
              </article>;
            })}
          </div>}
      </section>
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Package className="h-3.5 w-3.5"/>Accepted goods remain staged until inspection and putaway are completed.</div>
    </main>
  );
}
