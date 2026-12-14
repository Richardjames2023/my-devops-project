"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownToLine, CalendarDays, CheckCircle2, ClipboardCheck, Filter, RefreshCw, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import { format, parseISO, subDays, subMonths, startOfDay } from "date-fns";
import { useStaffSession } from "@/lib/staff-session";
import { DatePicker } from "@/components/ui/date-picker";

type InspectionLine = {
  id: string; inspectedQuantity: number; acceptedQuantity: number; rejectedQuantity: number; reason?: string | null;
  goodsReceiptLine: {
    id: string; acceptedQuantity: number;
    purchaseOrderLine: { productVariant: { sku: string; name: string; product: { name: string } } };
  };
};
type Inspection = {
  id: string; reference: string; inspectedAt: string; notes?: string | null;
  inspectedBy?: { firstName: string; lastName: string } | null;
  goodsReceipt: { id: string; receiptNumber: string; warehouse?: { id: string; name: string } | null; purchaseOrder: { reference: string; supplierName: string } };
  lines: InspectionLine[];
};
type ReceiptLine = {
  id: string; acceptedQuantity: number; damagedQuantity: number; deliveredQuantity: number;
  purchaseOrderLine: { productVariant: { sku: string; name: string; product: { name: string; category: { requiresSerialTracking: boolean } } } };
  serialUnits: Array<{ serialNumber: string; status: string }>;
  inspectionLines: Array<{ inspectedQuantity: number; acceptedQuantity: number; rejectedQuantity: number }>;
};
type Receipt = { id: string; receiptNumber: string; receivedAt: string; warehouse: { name: string } | null; purchaseOrder: { reference: string; supplierName: string }; lines: ReceiptLine[]; inspections: Array<{ id: string; reference: string; inspectedAt: string }> };
type Count = { inspected: string; accepted: string; rejected: string; reason: string; rejectedSerialNumbers: string };
type Outcome = "PASSED" | "PARTIALLY_ACCEPTED" | "FAILED";

const outcomeOf = (record: Inspection): Outcome => {
  const accepted = record.lines.reduce((n, line) => n + line.acceptedQuantity, 0);
  const rejected = record.lines.reduce((n, line) => n + line.rejectedQuantity, 0);
  return rejected === 0 ? "PASSED" : accepted === 0 ? "FAILED" : "PARTIALLY_ACCEPTED";
};
const number = (value: number) => new Intl.NumberFormat().format(value);
const emptyCount = (): Count => ({ inspected: "0", accepted: "0", rejected: "0", reason: "", rejectedSerialNumbers: "" });

export default function GoodsInspectionPage() {
  const { request, ready } = useStaffSession();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [records, setRecords] = useState<Inspection[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [historyLimit, setHistoryLimit] = useState(500);
  const [selectedReceiptId, setSelectedReceiptId] = useState("");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [counts, setCounts] = useState<Record<string, Count>>({});
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [showNewInspection, setShowNewInspection] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [inspectionType, setInspectionType] = useState("ALL");
  const [warehouse, setWarehouse] = useState("ALL");
  const [recordCategory, setRecordCategory] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [period, setPeriod] = useState<"7D" | "30D" | "12M">("7D");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [receiptResponse, inspectionResponse] = await Promise.all([
        request("/api/v1/warehouse/goods-receipts"),
        request("/api/v1/warehouse/goods-inspections"),
      ]);
      const [receiptPayload, inspectionPayload] = await Promise.all([receiptResponse.json(), inspectionResponse.json()]);
      if (!receiptResponse.ok) throw new Error(receiptPayload.message || "Unable to load goods receipts");
      if (!inspectionResponse.ok) throw new Error(inspectionPayload.message || "Unable to load inspection history");
      const receiptList: Receipt[] = receiptPayload.goodsReceipts ?? [];
      const inspectionList: Inspection[] = inspectionPayload.inspections ?? [];
      setReceipts(receiptList); setRecords(inspectionList);
      setTotalRecords(Number(inspectionPayload.total ?? inspectionList.length));
      setHistoryLimit(Number(inspectionPayload.limit ?? 500));
      if (!selectedReceiptId && receiptList[0]) setSelectedReceiptId(receiptList[0].id);
      if (!selectedRecordId && inspectionList[0]) setSelectedRecordId(inspectionList[0].id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load inspection data"); }
    finally { setLoading(false); }
  }, [request, selectedReceiptId, selectedRecordId]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const selectedReceipt = receipts.find(receipt => receipt.id === selectedReceiptId);
  const selectedRecord = records.find(record => record.id === selectedRecordId);
  const remaining = (line: ReceiptLine) => Math.max(0, line.acceptedQuantity - line.inspectionLines.reduce((sum, item) => sum + item.inspectedQuantity, 0));
  const pendingUnits = receipts.reduce((sum, receipt) => sum + receipt.lines.reduce((lineSum, line) => lineSum + remaining(line), 0), 0);
  const inspectedUnits = records.reduce((sum, record) => sum + record.lines.reduce((lineSum, line) => lineSum + line.inspectedQuantity, 0), 0);
  const acceptedUnits = records.reduce((sum, record) => sum + record.lines.reduce((lineSum, line) => lineSum + line.acceptedQuantity, 0), 0);
  const rejectedUnits = records.reduce((sum, record) => sum + record.lines.reduce((lineSum, line) => lineSum + line.rejectedQuantity, 0), 0);

  const warehouses = useMemo(() => Array.from(new Set(records.map(record => record.goodsReceipt.warehouse?.name).filter((value): value is string => Boolean(value)))).sort(), [records]);
  const filteredRecords = useMemo(() => records.filter(record => {
    const outcome = outcomeOf(record);
    const haystack = [record.reference, record.goodsReceipt.receiptNumber, record.goodsReceipt.purchaseOrder.reference, record.goodsReceipt.purchaseOrder.supplierName, record.goodsReceipt.warehouse?.name, ...record.lines.map(line => line.goodsReceiptLine.purchaseOrderLine.productVariant.product.name)].join(" ").toLowerCase();
    const day = format(parseISO(record.inspectedAt), "yyyy-MM-dd");
    return (!search || haystack.includes(search.toLowerCase()))
      && (status === "ALL" || outcome === status)
      && (inspectionType === "ALL" || (inspectionType === "WITH_REJECTIONS" ? record.lines.some(line => line.rejectedQuantity > 0) : record.lines.every(line => line.rejectedQuantity === 0)))
      && (warehouse === "ALL" || record.goodsReceipt.warehouse?.name === warehouse)
      && (recordCategory === "ALL" || (recordCategory === "REJECTED" ? record.lines.some(line => line.rejectedQuantity > 0) : record.lines.some(line => line.acceptedQuantity > 0)))
      && (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  }), [records, search, status, inspectionType, warehouse, recordCategory, dateFrom, dateTo]);

  const trend = useMemo(() => {
    const now = startOfDay(new Date());
    const buckets = period === "7D"
      ? Array.from({ length: 7 }, (_, index) => { const date = subDays(now, 6 - index); return { key: format(date, "yyyy-MM-dd"), label: format(date, "EEE"), inspected: 0, accepted: 0, rejected: 0 }; })
      : period === "30D"
        ? Array.from({ length: 6 }, (_, index) => { const date = subDays(now, 25 - index * 5); return { key: format(date, "yyyy-MM-dd"), label: format(date, "dd MMM"), inspected: 0, accepted: 0, rejected: 0 }; })
        : Array.from({ length: 12 }, (_, index) => { const date = subMonths(now, 11 - index); return { key: format(date, "yyyy-MM"), label: format(date, "MMM"), inspected: 0, accepted: 0, rejected: 0 }; });
    for (const record of records) {
      const date = parseISO(record.inspectedAt);
      const bucket = period === "7D" ? buckets.find(item => item.key === format(date, "yyyy-MM-dd"))
        : period === "30D" ? buckets.find((item, index) => { const start = subDays(now, 30 - index * 5); const end = subDays(now, 25 - index * 5); return date >= start && date <= end; })
          : buckets.find(item => item.key === format(date, "yyyy-MM"));
      if (!bucket) continue;
      for (const line of record.lines) { bucket.inspected += line.inspectedQuantity; bucket.accepted += line.acceptedQuantity; bucket.rejected += line.rejectedQuantity; }
    }
    return buckets;
  }, [records, period]);
  const maxTrend = Math.max(1, ...trend.map(item => item.inspected));

  const resetFilters = () => { setSearch(""); setStatus("ALL"); setInspectionType("ALL"); setWarehouse("ALL"); setRecordCategory("ALL"); setDateFrom(""); setDateTo(""); };

  const exportCsv = () => {
    const columns = ["Inspection reference", "Date", "Receipt", "Purchase order", "Supplier", "Warehouse", "Inspector", "Outcome", "Inspected units", "Accepted units", "Rejected units"];
    const rows = filteredRecords.map(record => {
      const totals = record.lines.reduce((sum, line) => ({ inspected: sum.inspected + line.inspectedQuantity, accepted: sum.accepted + line.acceptedQuantity, rejected: sum.rejected + line.rejectedQuantity }), { inspected: 0, accepted: 0, rejected: 0 });
      return [record.reference, record.inspectedAt, record.goodsReceipt.receiptNumber, record.goodsReceipt.purchaseOrder.reference, record.goodsReceipt.purchaseOrder.supplierName, record.goodsReceipt.warehouse?.name ?? "", [record.inspectedBy?.firstName, record.inspectedBy?.lastName].filter(Boolean).join(" "), outcomeOf(record), totals.inspected, totals.accepted, totals.rejected];
    });
    const csv = [columns, ...rows].map(row => row.map(value => '"' + String(value ?? "").replaceAll('"', '""') + '"').join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "goods-inspection-register.csv"; anchor.click(); URL.revokeObjectURL(url);
  };

  const updateCount = (id: string, patch: Partial<Count>) => setCounts(current => ({ ...current, [id]: { ...(current[id] ?? emptyCount()), ...patch } }));
  const submit = async () => {
    if (!selectedReceipt) { setError("Choose a receipt."); return; }
    const lines = selectedReceipt.lines.map(line => ({ line, count: counts[line.id] })).filter(item => item.count && Number(item.count.inspected) > 0);
    if (!lines.length) { setError("Enter an inspection quantity for at least one receipt line."); return; }
    const payload = lines.map(({ line, count }) => ({
      goodsReceiptLineId: line.id, inspectedQuantity: Number(count!.inspected), acceptedQuantity: Number(count!.accepted), rejectedQuantity: Number(count!.rejected),
      ...(Number(count!.rejected) > 0 ? { reason: count!.reason.trim(), ...(line.purchaseOrderLine.productVariant.product.category.requiresSerialTracking ? { rejectedSerialNumbers: count!.rejectedSerialNumbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean) } : {}) } : {}),
    }));
    if (payload.some(item => {
      const source = selectedReceipt.lines.find(line => line.id === item.goodsReceiptLineId);
      const serialTracked = source?.purchaseOrderLine.productVariant.product.category.requiresSerialTracking;
      return !Number.isInteger(item.inspectedQuantity) || item.inspectedQuantity < 1 || !Number.isInteger(item.acceptedQuantity) || !Number.isInteger(item.rejectedQuantity) || item.acceptedQuantity < 0 || item.rejectedQuantity < 0 || item.acceptedQuantity + item.rejectedQuantity !== item.inspectedQuantity || item.inspectedQuantity > remaining(source!) || (item.rejectedQuantity > 0 && (!item.reason || (serialTracked && (!item.rejectedSerialNumbers || item.rejectedSerialNumbers.length !== item.rejectedQuantity || new Set(item.rejectedSerialNumbers).size !== item.rejectedSerialNumbers.length))));
    })) { setError("Use whole quantities within the remaining balance. Accepted plus rejected must equal inspected, and every rejection needs a reason."); return; }
    setSaving(true); setError("");
    try {
      const response = await request(\`/api/v1/warehouse/goods-receipts/\${selectedReceipt.id}/inspections\`, { method: "POST", body: JSON.stringify({ reference: reference.trim(), idempotencyKey: crypto.randomUUID(), notes: notes.trim() || undefined, lines: payload }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.message || "Unable to save inspection");
      setNotice(\`Inspection \${result.inspection.reference} recorded. Accepted stock is ready for putaway.\`);
      setReference(""); setNotes(""); setCounts({}); setShowNewInspection(false); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save inspection"); }
    finally { setSaving(false); }
  };

  const selectClass = "h-10 rounded-md border bg-background px-3 text-sm text-foreground";
  const outcomeLabel = (outcome: Outcome) => outcome === "PASSED" ? "Passed" : outcome === "FAILED" ? "Failed" : "Partially accepted";
  const outcomeClass = (outcome: Outcome) => outcome === "PASSED" ? "bg-emerald-500/10 text-emerald-600" : outcome === "FAILED" ? "bg-rose-500/10 text-rose-600" : "bg-amber-500/10 text-amber-600";

  return <main className="w-full space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="mb-2 text-sm text-muted-foreground">Inventory / Quality control</p><h1 className="text-2xl font-semibold tracking-tight">Goods inspection</h1><p className="mt-1 text-sm text-muted-foreground">Monitor inspection outcomes, review quality records and inspect accepted goods before putaway.</p></div>
      <div className="flex items-center gap-2"><button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><RefreshCw className="h-4 w-4"/>Refresh</button><button type="button" onClick={() => { setError(""); setShowNewInspection(true); }} className="inline-flex h-10 items-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white hover:bg-[#0954d4]"><ClipboardCheck className="h-4 w-4"/>New inspection</button></div>
    </div>
    {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-600"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4"/>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice"><X className="h-4 w-4"/></button></div>}

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Inspection records</span><ClipboardCheck className="h-4 w-4"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{number(totalRecords)}</p><p className="mt-1 text-xs text-muted-foreground">Persisted quality checks</p></div>
      <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Units inspected</span><ShieldCheck className="h-4 w-4"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{number(inspectedUnits)}</p><p className="mt-1 text-xs text-muted-foreground">Across the loaded history</p></div>
      <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Accepted units</span><CheckCircle2 className="h-4 w-4"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{number(acceptedUnits)}</p><p className="mt-1 text-xs text-muted-foreground">{inspectedUnits ? Math.round(acceptedUnits / inspectedUnits * 100) : 0}% of inspected units</p></div>
      <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Rejected units</span><AlertTriangle className="h-4 w-4"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{number(rejectedUnits)}</p><p className="mt-1 text-xs text-muted-foreground">{number(pendingUnits)} accepted at receiving still awaiting inspection*</p></div>
    </section>
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
      <div className="rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Inspection trend</h2><p className="mt-1 text-xs text-muted-foreground">Inspected, accepted and rejected quantities from saved inspection lines</p></div><div className="flex rounded-lg border p-1 text-xs">{(["7D","30D","12M"] as const).map(value => <button key={value} type="button" onClick={() => setPeriod(value)} className={\`rounded-md px-3 py-1.5 \${period === value ? "bg-[#0D62F1] text-white" : "text-muted-foreground hover:bg-accent"}\`}>{value}</button>)}</div></div>
        <div className="mt-5 flex flex-wrap gap-4 text-[11px] text-muted-foreground"><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-[#0D62F1]"/>Inspected</span><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-emerald-500"/>Accepted</span><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-rose-500"/>Rejected</span></div>
        <div className="mt-4 flex h-36 items-end gap-2 border-b pb-1">{trend.map(item => <div key={item.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><div className="flex h-[112px] w-full items-end justify-center gap-1">{([["inspected","bg-[#0D62F1]"],["accepted","bg-emerald-500"],["rejected","bg-rose-500"]] as const).map(([key,color]) => <div key={key} title={\`\${key}: \${item[key]}\`} className={\`w-full max-w-5 rounded-t-sm \${color}\`} style={{height: \`\${item[key] / maxTrend * 100}%\`, minHeight: item[key] ? 3 : 0}}/>)}</div><span className="text-[10px] text-muted-foreground">{item.label}</span></div>)}</div>
        <p className="mt-3 text-[10px] text-muted-foreground">Trend uses the latest {number(records.length)} of {number(totalRecords)} saved inspection records.</p>
      </div>
      <div className="rounded-xl border bg-card p-5"><h2 className="text-sm font-semibold">Inspection outcomes</h2><p className="mt-1 text-xs text-muted-foreground">Record-level quality results</p><div className="mt-5 space-y-4">{(["PASSED","PARTIALLY_ACCEPTED","FAILED"] as Outcome[]).map(outcome => { const count = records.filter(record => outcomeOf(record) === outcome).length; const percent = records.length ? count / records.length * 100 : 0; return <div key={outcome}><div className="mb-2 flex items-center justify-between text-xs"><span>{outcomeLabel(outcome)}</span><span className="font-semibold tabular-nums">{number(count)}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={\`h-full rounded-full \${outcome === "PASSED" ? "bg-emerald-500" : outcome === "FAILED" ? "bg-rose-500" : "bg-amber-500"}\`} style={{width: \`\${percent}%\`}}/></div></div>; })}</div><div className="mt-6 rounded-lg bg-muted/50 p-3"><p className="text-xs font-medium">Awaiting inspection</p><p className="mt-1 text-xl font-semibold tabular-nums">{number(pendingUnits)} <span className="text-xs font-normal text-muted-foreground">units</span></p><p className="mt-1 text-[10px] text-muted-foreground">From the latest 100 goods receipts available to your warehouse access.</p></div></div>
    </section>

    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="text-sm font-semibold">Inspection register</h2><p className="mt-1 text-xs text-muted-foreground">Review recorded inspections and their line-level results</p></div><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setShowFilters(value => !value)} className={\`inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs \${showFilters ? "bg-accent" : ""}\`}><SlidersHorizontal className="h-4 w-4"/>Filters</button><button type="button" onClick={exportCsv} disabled={!filteredRecords.length} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs disabled:opacity-50"><ArrowDownToLine className="h-4 w-4"/>Export CSV</button></div></div>
      <div className="flex flex-wrap items-center gap-2 border-b p-4"><div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search reference, receipt, supplier or product" className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm"/></div><select value={status} onChange={event => setStatus(event.target.value)} className={selectClass}><option value="ALL">All outcomes</option><option value="PASSED">Passed</option><option value="PARTIALLY_ACCEPTED">Partially accepted</option><option value="FAILED">Failed</option></select><select value={warehouse} onChange={event => setWarehouse(event.target.value)} className={selectClass}><option value="ALL">All warehouses</option>{warehouses.map(value => <option key={value} value={value}>{value}</option>)}</select></div>
      {showFilters && <div className="grid gap-3 border-b bg-muted/20 p-4 sm:grid-cols-2 xl:grid-cols-5"><label className="grid gap-1 text-[11px] text-muted-foreground">Inspection type<select value={inspectionType} onChange={event => setInspectionType(event.target.value)} className={selectClass}><option value="ALL">All inspection types</option><option value="WITH_REJECTIONS">With rejections</option><option value="NO_REJECTIONS">No rejections</option></select></label><label className="grid gap-1 text-[11px] text-muted-foreground">Record category<select value={recordCategory} onChange={event => setRecordCategory(event.target.value)} className={selectClass}><option value="ALL">All categories</option><option value="ACCEPTED">Accepted units</option><option value="REJECTED">Rejected units</option></select></label><label className="grid gap-1 text-[11px] text-muted-foreground">From date<DatePicker value={dateFrom} onValueChange={setDateFrom} placeholder="Start date"/></label><label className="grid gap-1 text-[11px] text-muted-foreground">To date<DatePicker value={dateTo} onValueChange={setDateTo} placeholder="End date"/></label><div className="flex items-end"><button type="button" onClick={resetFilters} className="h-10 w-full rounded-md border px-3 text-xs hover:bg-accent">Reset filters</button></div></div>}
      {loading ? <div className="p-12 text-center text-sm text-muted-foreground">Loading inspection register…</div> : filteredRecords.length === 0 ? <div className="p-12 text-center"><Filter className="mx-auto h-7 w-7 text-muted-foreground"/><p className="mt-3 text-sm font-medium">No inspection records found</p><p className="mt-1 text-xs text-muted-foreground">Adjust your filters or record a new inspection.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-xs"><thead className="bg-muted/40 text-muted-foreground"><tr>{["Reference","Inspection date","Goods receipt / PO","Supplier","Warehouse","Units inspected","Outcome",""].map(label => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y">{filteredRecords.map(record => { const totals = record.lines.reduce((sum, line) => ({ inspected: sum.inspected + line.inspectedQuantity, accepted: sum.accepted + line.acceptedQuantity, rejected: sum.rejected + line.rejectedQuantity }), { inspected: 0, accepted: 0, rejected: 0 }); const outcome = outcomeOf(record); return <tr key={record.id} className={\`cursor-pointer hover:bg-accent/40 \${selectedRecordId === record.id ? "bg-[#0D62F1]/5" : ""}\`} onClick={() => setSelectedRecordId(record.id)}><td className="px-4 py-3 font-semibold">{record.reference}</td><td className="px-4 py-3 text-muted-foreground">{format(parseISO(record.inspectedAt), "dd MMM yyyy, HH:mm")}</td><td className="px-4 py-3"><p className="font-medium">{record.goodsReceipt.receiptNumber}</p><p className="mt-1 text-[10px] text-muted-foreground">{record.goodsReceipt.purchaseOrder.reference}</p></td><td className="px-4 py-3">{record.goodsReceipt.purchaseOrder.supplierName}</td><td className="px-4 py-3">{record.goodsReceipt.warehouse?.name ?? "—"}</td><td className="px-4 py-3"><p className="font-semibold tabular-nums">{number(totals.inspected)}</p><p className="mt-1 text-[10px] text-muted-foreground">{number(totals.accepted)} accepted · {number(totals.rejected)} rejected</p></td><td className="px-4 py-3"><span className={\`rounded-full px-2.5 py-1 text-[10px] font-semibold \${outcomeClass(outcome)}\`}>{outcomeLabel(outcome)}</span></td><td className="px-4 py-3 text-right"><button type="button" onClick={event => { event.stopPropagation(); setSelectedRecordId(record.id); }} className="rounded-md border px-3 py-1.5 hover:bg-accent">View</button></td></tr>; })}</tbody></table></div>}
      {totalRecords > historyLimit && <div className="border-t bg-amber-500/5 px-4 py-3 text-xs text-amber-700">Showing the latest {number(historyLimit)} of {number(totalRecords)} inspections. Older records are not included in the current trend or export.</div>}
    </section>

    {selectedRecord && <section className="rounded-xl border bg-card p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Inspection details</p><h2 className="mt-1 text-base font-semibold">{selectedRecord.reference}</h2><p className="mt-1 text-xs text-muted-foreground">{selectedRecord.goodsReceipt.receiptNumber} · {selectedRecord.goodsReceipt.purchaseOrder.reference} · {format(parseISO(selectedRecord.inspectedAt), "dd MMM yyyy, HH:mm")}</p></div><button type="button" onClick={() => setSelectedRecordId("")} className="rounded-md p-1 text-muted-foreground hover:bg-accent" aria-label="Close inspection details"><X className="h-4 w-4"/></button></div><div className="mt-4 grid gap-3 sm:grid-cols-3">{selectedRecord.lines.map(line => <div key={line.id} className="rounded-lg border p-3"><p className="text-xs font-semibold">{line.goodsReceiptLine.purchaseOrderLine.productVariant.product.name}</p><p className="mt-1 text-[10px] text-muted-foreground">{line.goodsReceiptLine.purchaseOrderLine.productVariant.sku}</p><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div><p className="text-base font-semibold">{line.inspectedQuantity}</p><p className="text-[10px] text-muted-foreground">Inspected</p></div><div><p className="text-base font-semibold text-emerald-600">{line.acceptedQuantity}</p><p className="text-[10px] text-muted-foreground">Accepted</p></div><div><p className="text-base font-semibold text-rose-600">{line.rejectedQuantity}</p><p className="text-[10px] text-muted-foreground">Rejected</p></div></div>{line.reason && <p className="mt-3 border-t pt-2 text-[11px] text-muted-foreground">Reason: {line.reason}</p>}</div>)}</div>{selectedRecord.notes && <p className="mt-3 text-xs text-muted-foreground">Notes: {selectedRecord.notes}</p>}</section>}

    {showNewInspection && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="new-inspection-title"><div className="my-auto w-full max-w-5xl rounded-xl border bg-card shadow-2xl"><div className="flex items-start justify-between border-b p-5"><div><p className="text-[10px] uppercase tracking-wide text-muted-foreground">Quality control workflow</p><h2 id="new-inspection-title" className="mt-1 text-lg font-semibold">Record goods inspection</h2><p className="mt-1 text-xs text-muted-foreground">Inspect accepted receipt quantities in one or more passes.</p></div><button type="button" onClick={() => setShowNewInspection(false)} className="rounded-md p-2 hover:bg-accent" aria-label="Close new inspection"><X className="h-4 w-4"/></button></div>
      <div className="space-y-4 p-5"><label className="grid max-w-xl gap-1 text-xs text-muted-foreground">Goods receipt<select value={selectedReceiptId} onChange={event => { setSelectedReceiptId(event.target.value); setCounts({}); }} className={selectClass}><option value="">Select a receipt</option>{receipts.map(receipt => <option key={receipt.id} value={receipt.id}>{receipt.receiptNumber} · {receipt.purchaseOrder.reference} · {receipt.purchaseOrder.supplierName}</option>)}</select></label>
      {!selectedReceipt ? <p className="rounded-lg bg-muted/40 p-8 text-center text-xs text-muted-foreground">Select a receipt with accepted goods to begin inspection.</p> : <><div className="space-y-3">{selectedReceipt.lines.map(line => { const todo = remaining(line); const current = counts[line.id] ?? emptyCount(); return <div key={line.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold">{line.purchaseOrderLine.productVariant.product.name}</p><p className="mt-1 text-xs text-muted-foreground">{line.purchaseOrderLine.productVariant.sku} · {line.acceptedQuantity} accepted at receiving · {todo} remaining</p>{line.purchaseOrderLine.productVariant.product.category.requiresSerialTracking && <p className="mt-1 text-[10px] text-muted-foreground">Staged serials: {line.serialUnits.filter(unit => unit.status === "RECEIVING").map(unit => unit.serialNumber).join(", ") || "No receiving serials found"}</p>}</div><span className="text-xs text-muted-foreground">{line.inspectionLines.reduce((sum, item) => sum + item.acceptedQuantity, 0)} passed · {line.inspectionLines.reduce((sum, item) => sum + item.rejectedQuantity, 0)} rejected</span></div>{todo > 0 ? <div className="mt-3 grid gap-3 sm:grid-cols-3">{([["inspected","Inspect now"],["accepted","Accepted"],["rejected","Rejected"]] as const).map(([key,label]) => <label key={key} className="grid gap-1 text-[11px] text-muted-foreground">{label}<input type="number" min="0" max={key === "inspected" ? todo : undefined} value={current[key]} onChange={event => updateCount(line.id, { [key]: event.target.value })} className="h-10 rounded-md border bg-background px-3 text-sm text-foreground"/></label>)}{Number(current.rejected) > 0 && <label className="grid gap-1 text-[11px] text-muted-foreground sm:col-span-3">Rejection reason<input value={current.reason} onChange={event => updateCount(line.id, { reason: event.target.value })} placeholder="Describe the defect or mismatch" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground"/></label>}{Number(current.rejected) > 0 && line.purchaseOrderLine.productVariant.product.category.requiresSerialTracking && <label className="grid gap-1 text-[11px] text-muted-foreground sm:col-span-3">Rejected serial numbers<textarea rows={2} value={current.rejectedSerialNumbers} onChange={event => updateCount(line.id, { rejectedSerialNumbers: event.target.value })} placeholder="Enter exactly one serial per rejected unit" className="rounded-md border bg-background p-3 text-sm text-foreground"/></label>}</div> : <p className="mt-3 flex items-center gap-2 text-xs text-emerald-600"><ShieldCheck className="h-4 w-4"/>All accepted units have been inspected.</p>}</div>; })}</div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs text-muted-foreground">Inspection reference<input value={reference} onChange={event => setReference(event.target.value)} placeholder="INS-2026-0001" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground"/></label><label className="grid gap-1 text-xs text-muted-foreground">Inspection notes<input value={notes} onChange={event => setNotes(event.target.value)} placeholder="Optional notes" className="h-10 rounded-md border bg-background px-3 text-sm text-foreground"/></label></div></>}
      </div><div className="flex flex-wrap items-center justify-between gap-3 border-t p-5"><p className="flex items-center gap-2 text-xs text-muted-foreground"><AlertTriangle className="h-4 w-4 text-amber-500"/>Rejected units are moved to quarantine.</p><div className="flex gap-2"><button type="button" onClick={() => setShowNewInspection(false)} className="h-10 rounded-md border px-4 text-sm">Cancel</button><button type="button" disabled={saving || !selectedReceipt || !reference.trim() || !selectedReceipt.lines.some(line => Number(counts[line.id]?.inspected) > 0)} onClick={() => void submit()} className="inline-flex h-10 items-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-semibold text-white disabled:opacity-50"><ClipboardCheck className="h-4 w-4"/>{saving ? "Saving…" : "Record inspection"}</button></div></div></div></div>}
  </main>;
}
