"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Plus, RefreshCw, Save, Send, CheckCircle2 } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import {SelectField} from "@/components/ui/select-field";

type Warehouse = { id: string; code: string; name: string };
type Line = { id: string; locationId: string; productVariantId: string; batchId:string|null; batch:{batchNumber:string;expiryDate:string|null}|null; countedSerialNumbers:string[]; expectedQuantity: number | null; countedQuantity: number | null; variance: number | null; notes: string | null; location: { code: string; name: string }; productVariant: { sku: string; name: string; product: { name: string; category:{requiresSerialTracking:boolean} } } };
type Stocktake = { id: string; reference: string; status: string; warehouse: Warehouse; lines: Line[]; createdAt: string };

export default function StocktakesPage() {
  const { request, ready } = useStaffSession();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [stocktakes, setStocktakes] = useState<Stocktake[]>([]);
  const [selected, setSelected] = useState<Stocktake | null>(null);
  const [warehouseId, setWarehouseId] = useState("");
  const [reference, setReference] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [serialCounts, setSerialCounts] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [w, s] = await Promise.all([
        request("/api/v1/warehouse/warehouses"),
        request("/api/v1/inventory/stocktakes"),
      ]);
      const wp = await w.json(); const sp = await s.json();
      if (!w.ok) throw new Error(wp.message || "Unable to load warehouses");
      if (!s.ok) throw new Error(sp.message || "Unable to load stocktakes");
      setWarehouses(wp.warehouses ?? []);
      setStocktakes(sp.stocktakes ?? []);
      if (!warehouseId && wp.warehouses?.[0]) setWarehouseId(wp.warehouses[0].id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load stocktakes"); }
    finally { setLoading(false); }
  }, [request, warehouseId]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const openStocktake = async (id: string) => {
    try {
      const response = await request(`/api/v1/inventory/stocktakes/${id}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to open stocktake");
      setSelected(payload.stocktake);
      setCounts(Object.fromEntries(payload.stocktake.lines.map((line: Line) => [line.id, line.countedQuantity == null ? "" : String(line.countedQuantity)])));
      setSerialCounts(Object.fromEntries(payload.stocktake.lines.map((line:Line)=>[line.id,(line.countedSerialNumbers??[]).join("\\n")])));
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to open stocktake"); }
  };

  const create = async () => {
    if (!warehouseId || !reference.trim()) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await request("/api/v1/inventory/stocktakes", { method: "POST", body: JSON.stringify({ warehouseId, reference: reference.trim() }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to create stocktake");
      setReference(""); setNotice("Stocktake created. Record the physical count for every line.");
      await load(); await openStocktake(payload.stocktake.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create stocktake"); }
    finally { setSaving(false); }
  };

  const saveCount = async (line: Line) => {
    const value = counts[line.id];
    if (value === "" || !Number.isInteger(Number(value)) || Number(value) < 0) { setError("Enter a whole-number count of zero or more."); return; }
    setSaving(true); setError("");
    try {
      const response = await request(`/api/v1/inventory/stocktakes/${selected?.id}/lines/${line.id}/count`, { method: "PATCH", body: JSON.stringify({ countedQuantity: Number(value), countedSerialNumbers: (serialCounts[line.id]??"").split(/[\n,;]+/).map(value=>value.trim()).filter(Boolean) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to save count");
      if (selected) setSelected({ ...selected, lines: selected.lines.map(item => item.id === line.id ? { ...item, ...payload.line } : item) });
      setNotice("Count saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save count"); }
    finally { setSaving(false); }
  };

  const transition = async (action: "submit" | "approve") => {
    if (!selected) return;
    setSaving(true); setError("");
    try {
      const response = await request(`/api/v1/inventory/stocktakes/${selected.id}/${action}`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || `Unable to ${action} stocktake`);
      setNotice(action === "submit" ? "Stocktake submitted for approval." : "Stocktake approved and inventory variances posted.");
      await load(); await openStocktake(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : `Unable to ${action} stocktake`); }
    finally { setSaving(false); }
  };

  return <main className="space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><ClipboardCheck className="h-4 w-4"/>Inventory / Stocktakes</div><h1 className="text-2xl font-semibold tracking-tight">Physical stocktakes</h1><p className="mt-1 text-sm text-muted-foreground">Count stock by storage location, review variances and post approved corrections.</p></div>
      <button onClick={() => void load()} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}
    {notice && <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-600">{notice}</div>}
    <section className="grid gap-3 rounded-xl bg-card p-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
      <label className="grid gap-1.5 text-sm"><span className="font-medium">Warehouse</span><SelectField value={warehouseId} onValueChange={setWarehouseId} options={warehouses.map(w=>({value:w.id,label:`${w.name} · ${w.code}`}))} className="h-10 rounded-md border bg-background px-3"/></label>
      <label className="grid gap-1.5 text-sm"><span className="font-medium">Stocktake reference</span><input value={reference} onChange={e=>setReference(e.target.value)} placeholder="ST-2026-001" className="h-10 rounded-md border bg-background px-3"/></label>
      <button disabled={saving||!warehouseId||!reference.trim()} onClick={()=>void create()} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0D62F1] px-4 text-sm font-medium text-white disabled:opacity-50"><Plus className="h-4 w-4"/>Start stocktake</button>
    </section>
    <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
      <section className="rounded-xl bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Stocktake history</h2>
        {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p> : stocktakes.length===0 ? <p className="py-8 text-center text-sm text-muted-foreground">No stocktakes yet.</p> : <div className="space-y-2">{stocktakes.map(s=><button key={s.id} onClick={()=>void openStocktake(s.id)} className={`w-full rounded-lg border p-3 text-left transition-colors hover:bg-accent ${selected?.id===s.id?"border-[#0D62F1] bg-[#0D62F1]/5":""}`}><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{s.reference}</span><span className="rounded-full bg-muted px-2 py-1 text-[10px] font-medium">{s.status}</span></div><p className="mt-1 text-xs text-muted-foreground">{s.warehouse.name} · {new Date(s.createdAt).toLocaleDateString()}</p></button>)}</div>}
      </section>
      <section className="min-w-0 rounded-xl bg-card p-4">
        {!selected ? <div className="grid min-h-64 place-items-center text-center"><div><ClipboardCheck className="mx-auto h-8 w-8 text-muted-foreground/50"/><p className="mt-3 text-sm font-medium">Select a stocktake</p><p className="mt-1 text-xs text-muted-foreground">Choose a stocktake to record counts and review variances.</p></div></div> : <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{selected.reference}</h2><p className="text-xs text-muted-foreground">{selected.warehouse.name} · {selected.lines.length} stock lines</p></div><div className="flex gap-2">{selected.status==="COUNTING"&&<button disabled={saving||selected.lines.some(l=>l.countedQuantity===null)} onClick={()=>void transition("submit")} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm disabled:opacity-50"><Send className="h-4 w-4"/>Submit</button>}{selected.status==="SUBMITTED"&&<button disabled={saving} onClick={()=>void transition("approve")} className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0D62F1] px-3 text-sm font-medium text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4"/>Approve & post</button>}</div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-3 pr-3">Product</th><th className="py-3 pr-3">Location</th><th className="py-3 pr-3 text-right">Expected</th><th className="py-3 pr-3">Physical count</th><th className="py-3 pr-3 text-right">Variance</th><th className="py-3 text-right">Action</th></tr></thead><tbody>{selected.lines.map(line=><tr key={line.id} className="border-b last:border-0"><td className="py-3 pr-3"><p className="font-medium">{line.productVariant.product.name}</p><p className="text-xs text-muted-foreground">{line.productVariant.sku}</p>{line.batch&&<p className="text-xs text-muted-foreground">Batch {line.batch.batchNumber}{line.batch.expiryDate?" · Expires "+new Date(line.batch.expiryDate).toLocaleDateString():""}</p>}</td><td className="py-3 pr-3">{line.location.code}<p className="text-xs text-muted-foreground">{line.location.name}</p></td><td className="py-3 pr-3 text-right tabular-nums">{line.expectedQuantity===null?"Hidden until submission":line.expectedQuantity}</td><td className="py-3 pr-3"><div className="space-y-2"><input disabled={selected.status!=="COUNTING"} type="number" min="0" step="1" value={counts[line.id]??""} onChange={e=>setCounts(current=>({...current,[line.id]:e.target.value}))} className="h-9 w-24 rounded-md border bg-background px-2 text-right tabular-nums disabled:opacity-60"/>{line.productVariant.product.category.requiresSerialTracking&&<textarea disabled={selected.status!=="COUNTING"} rows={2} value={serialCounts[line.id]??""} onChange={e=>setSerialCounts(current=>({...current,[line.id]:e.target.value}))} placeholder="Enter serials, one per line" className="block min-w-44 rounded-md border bg-background p-2 text-xs disabled:opacity-60"/>}</div></td><td className={`py-3 pr-3 text-right font-medium tabular-nums ${(line.variance??0)<0?"text-rose-500":(line.variance??0)>0?"text-emerald-600":"text-muted-foreground"}`}>{line.variance===null?"—":line.variance>0?"+"+line.variance:line.variance}</td><td className="py-3 text-right">{selected.status==="COUNTING"&&<button disabled={saving} onClick={()=>void saveCount(line)} className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent disabled:opacity-50"><Save className="h-3.5 w-3.5"/>Save</button>}</td></tr>)}</tbody></table></div>
        </>}
      </section>
    </div>
  </main>;
}
