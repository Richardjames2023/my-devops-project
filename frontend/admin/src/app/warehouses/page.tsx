"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, MapPin, Plus, RefreshCw, ToggleLeft, ToggleRight } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type Location = { id: string; code: string; name: string; type: "RECEIVING" | "STORAGE" | "QUARANTINE"; isActive: boolean; parentId: string | null };
type Warehouse = { id: string; code: string; name: string; isActive: boolean; locations: Location[] };

export default function WarehousesPage() {
  const { request, ready } = useStaffSession();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [warehouseCode, setWarehouseCode] = useState("");
  const [warehouseName, setWarehouseName] = useState("");
  const [locationCode, setLocationCode] = useState("");
  const [locationName, setLocationName] = useState("");
  const [locationType, setLocationType] = useState<Location["type"]>("STORAGE");
  const [parentId, setParentId] = useState("");
  const [showWarehouseForm, setShowWarehouseForm] = useState(false);
  const [showLocationForm, setShowLocationForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await request("/api/v1/warehouse/warehouses/manage");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load warehouses");
      const items = payload.warehouses ?? [];
      setWarehouses(items);
      if (!selectedId && items[0]) setSelectedId(items[0].id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load warehouses"); }
    finally { setLoading(false); }
  }, [request, selectedId]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const createWarehouse = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await request("/api/v1/warehouse/warehouses", { method: "POST", body: JSON.stringify({ code: warehouseCode, name: warehouseName }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to create warehouse");
      setWarehouseCode(""); setWarehouseName(""); setShowWarehouseForm(false); setSelectedId(payload.warehouse.id);
      setNotice("Warehouse created."); await load(); setSelectedId(payload.warehouse.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create warehouse"); }
    finally { setSaving(false); }
  };

  const createLocation = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedId) return; setSaving(true); setError(""); setNotice("");
    try {
      const response = await request(`/api/v1/warehouse/warehouses/${selectedId}/locations`, { method: "POST", body: JSON.stringify({ code: locationCode, name: locationName, type: locationType, ...(parentId ? { parentId } : {}) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to create location");
      setLocationCode(""); setLocationName(""); setParentId(""); setShowLocationForm(false);
      setNotice("Warehouse location created."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create location"); }
    finally { setSaving(false); }
  };

  const toggleWarehouse = async (warehouse: Warehouse) => {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await request(`/api/v1/warehouse/warehouses/${warehouse.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !warehouse.isActive }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to update warehouse");
      setNotice(warehouse.isActive ? "Warehouse deactivated." : "Warehouse activated."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update warehouse"); }
    finally { setSaving(false); }
  };

  const toggleLocation = async (warehouse: Warehouse, location: Location) => {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await request(`/api/v1/warehouse/warehouses/${warehouse.id}/locations/${location.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !location.isActive }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to update location");
      setNotice(location.isActive ? "Location deactivated." : "Location activated."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update location"); }
    finally { setSaving(false); }
  };

  const selected = warehouses.find(item => item.id === selectedId) ?? null;
  return <main className="w-full space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="mb-2 text-sm text-muted-foreground">Inventory / Warehouses</p><h1 className="text-2xl font-semibold tracking-tight">Warehouse management</h1><p className="mt-1 text-sm text-muted-foreground">Manage warehouse facilities, receiving bays, storage locations and quarantine areas.</p></div>
      <div className="flex gap-2"><button onClick={() => void load()} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm"><RefreshCw className="h-4 w-4"/>Refresh</button><button onClick={() => setShowWarehouseForm(value => !value)} className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0D62F1] px-3 text-sm font-medium text-white"><Plus className="h-4 w-4"/>Add warehouse</button></div>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700">{notice}</div>}
    {showWarehouseForm && <form onSubmit={createWarehouse} className="grid gap-3 rounded-xl bg-card p-4 md:grid-cols-[1fr_2fr_auto] md:items-end"><label className="grid gap-1 text-xs font-medium">Warehouse code<input required value={warehouseCode} onChange={e=>setWarehouseCode(e.target.value)} placeholder="LAG-01" className="h-10 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">Warehouse name<input required value={warehouseName} onChange={e=>setWarehouseName(e.target.value)} placeholder="Lagos fulfilment centre" className="h-10 rounded-md border bg-background px-3 text-sm"/></label><button disabled={saving} className="h-10 rounded-md bg-[#0D62F1] px-4 text-sm font-medium text-white disabled:opacity-50">Create warehouse</button></form>}
    {loading ? <div className="rounded-xl bg-card p-10 text-center text-sm text-muted-foreground">Loading warehouses…</div> : <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
      <section className="rounded-xl bg-card p-3"><h2 className="px-2 py-2 text-sm font-semibold">Warehouse directory</h2>{warehouses.length===0?<p className="p-5 text-center text-sm text-muted-foreground">No warehouses configured.</p>:<div className="space-y-1">{warehouses.map(warehouse=><button key={warehouse.id} onClick={()=>setSelectedId(warehouse.id)} className={`w-full rounded-lg p-3 text-left ${selectedId===warehouse.id?"bg-[#0D62F1]/10 text-[#0D62F1]":"hover:bg-muted/60"}`}><div className="flex items-center gap-2"><Building2 className="h-4 w-4"/><span className="text-sm font-medium">{warehouse.name}</span></div><div className="mt-1 flex items-center justify-between pl-6 text-xs text-muted-foreground"><span>{warehouse.code} · {warehouse.locations.length} locations</span><span>{warehouse.isActive?"Active":"Inactive"}</span></div></button>)}</div>}</section>
      <section className="min-w-0 rounded-xl bg-card p-4">
        {!selected?<div className="grid min-h-56 place-items-center text-sm text-muted-foreground">Select a warehouse to manage its locations.</div>:<>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4"><div><div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{selected.name}</h2><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${selected.isActive?"bg-emerald-500/10 text-emerald-700":"bg-muted text-muted-foreground"}`}>{selected.isActive?"Active":"Inactive"}</span></div><p className="mt-1 text-xs text-muted-foreground">{selected.code}</p></div><div className="flex gap-2"><button disabled={saving} onClick={()=>void toggleWarehouse(selected)} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs disabled:opacity-50">{selected.isActive?<ToggleRight className="h-4 w-4"/>:<ToggleLeft className="h-4 w-4"/>}{selected.isActive?"Deactivate":"Activate"}</button><button disabled={!selected.isActive} onClick={()=>setShowLocationForm(value=>!value)} className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0D62F1] px-3 text-xs font-medium text-white disabled:opacity-50"><Plus className="h-4 w-4"/>Add location</button></div></div>
          {showLocationForm && <form onSubmit={createLocation} className="my-4 grid gap-3 rounded-lg bg-muted/40 p-3 md:grid-cols-2"><label className="grid gap-1 text-xs font-medium">Location code<input required value={locationCode} onChange={e=>setLocationCode(e.target.value)} placeholder="A-01-01" className="h-9 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">Location name<input required value={locationName} onChange={e=>setLocationName(e.target.value)} placeholder="Aisle A · Shelf 1" className="h-9 rounded-md border bg-background px-3 text-sm"/></label><label className="grid gap-1 text-xs font-medium">Location type<select value={locationType} onChange={e=>setLocationType(e.target.value as Location["type"])} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="RECEIVING">Receiving</option><option value="STORAGE">Storage</option><option value="QUARANTINE">Quarantine</option></select></label><label className="grid gap-1 text-xs font-medium">Parent location · optional<select value={parentId} onChange={e=>setParentId(e.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="">No parent</option>{selected.locations.filter(location=>location.isActive).map(location=><option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label><div className="flex justify-end gap-2 md:col-span-2"><button type="button" onClick={()=>setShowLocationForm(false)} className="h-9 rounded-md border px-3 text-xs">Cancel</button><button disabled={saving} className="h-9 rounded-md bg-[#0D62F1] px-3 text-xs font-medium text-white disabled:opacity-50">Create location</button></div></form>}
          <div className="mt-4 space-y-2">{selected.locations.length===0?<p className="py-8 text-center text-sm text-muted-foreground">No locations configured for this warehouse.</p>:selected.locations.map(location=><div key={location.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="flex min-w-0 items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-muted"><MapPin className="h-4 w-4 text-muted-foreground"/></div><div><p className="text-sm font-medium">{location.code} · {location.name}</p><p className="mt-1 text-xs text-muted-foreground">{location.type} {location.parentId?"· nested location":""}</p></div></div><div className="flex items-center gap-3"><span className="text-xs text-muted-foreground">{location.isActive?"Active":"Inactive"}</span><button disabled={saving||!selected.isActive} onClick={()=>void toggleLocation(selected,location)} className="rounded-md border p-2 disabled:opacity-50" aria-label={location.isActive?"Deactivate location":"Activate location"}>{location.isActive?<ToggleRight className="h-4 w-4"/>:<ToggleLeft className="h-4 w-4"/>}</button></div></div>)}</div>
        </>}
      </section>
    </div>}
  </main>;
}
