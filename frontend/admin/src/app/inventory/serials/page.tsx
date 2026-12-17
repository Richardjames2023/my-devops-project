"use client";

import { useCallback,useEffect,useState } from "react";
import Link from "next/link";
import { RefreshCw,Search,Hash } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import {SelectField} from "@/components/ui/select-field";

type Warehouse={id:string;code:string;name:string};
type SerialUnit={
 id:string;serialNumber:string;status:string;receivedAt:string;
 productVariant:{sku:string;name:string;product:{name:string;category:{name:string}}};
 batch:{batchNumber:string;expiryDate:string|null}|null;
 location:{code:string;warehouse:Warehouse}|null;
 packageItemPick:{location:{code:string;warehouse:Warehouse};packageItem:{packageId:string}}|null;transferLine:{sourceLocation:{code:string;warehouse:Warehouse};destinationLocation:{code:string;warehouse:Warehouse}}|null;
};
export default function InventorySerialsPage(){
 const {request,ready}=useStaffSession();
 const [items,setItems]=useState<SerialUnit[]>([]);
 const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
 const [warehouseId,setWarehouseId]=useState("");
 const [status,setStatus]=useState("");
 const [search,setSearch]=useState("");
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [w]=await Promise.all([request("/api/v1/warehouse/warehouses")]);
   const wp=await w.json();if(!w.ok)throw new Error(wp.message||"Unable to load warehouses");
   setWarehouses(wp.warehouses??[]);
   const params=new URLSearchParams({limit:"100"});
   if(warehouseId)params.set("warehouseId",warehouseId);
   if(status)params.set("status",status);
   if(search.trim())params.set("search",search.trim());
   const response=await request("/api/v1/inventory/serials?"+params.toString());
   const payload=await response.json();if(!response.ok)throw new Error(payload.message||"Unable to load serial registry");
   setItems(payload.items??[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load serial registry");}
  finally{setLoading(false);}
 },[request,warehouseId,status,search]);
 useEffect(()=>{if(ready)void load();},[ready,load]);
 return <main className="w-full space-y-5 pb-10">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><Link href="/inventory/reports" className="mb-2 inline-block text-xs text-muted-foreground hover:underline">Inventory reports</Link><h1 className="text-2xl font-semibold tracking-tight">Serial number registry</h1><p className="mt-1 text-sm text-muted-foreground">Trace individual units from receiving through putaway, picking and delivery.</p></div><button onClick={()=>void load()} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm"><RefreshCw className="h-4 w-4"/>Refresh</button></div>
  {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
  <section className="flex flex-wrap items-end gap-3 rounded-xl bg-card p-4">
   <label className="grid min-w-48 flex-1 gap-1 text-xs font-medium">Search serial, SKU or product<div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Enter serial number or product" className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm"/></div></label>
   <label className="grid min-w-44 gap-1 text-xs font-medium">Warehouse<SelectField value={warehouseId} onValueChange={setWarehouseId} options={[{value:"",label:"All assigned warehouses"},...warehouses.map(w=>({value:w.id,label:w.name}))]} className="h-10 rounded-md border bg-background px-3 text-sm"/></label>
   <label className="grid min-w-40 gap-1 text-xs font-medium">Status<SelectField value={status} onValueChange={setStatus} options={[{value:"",label:"All statuses"},...["RECEIVING","RESERVED","IN_TRANSIT","AVAILABLE","QUARANTINED","PICKED","SOLD","WRITTEN_OFF"].map(value=>({value,label:value}))]} className="h-10 rounded-md border bg-background px-3 text-sm"/></label>
   <button onClick={()=>void load()} className="h-10 rounded-md bg-[#0D62F1] px-4 text-sm font-medium text-white">Apply filters</button>
  </section>
  <section className="overflow-hidden rounded-xl bg-card">
   <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="font-semibold">Tracked units</h2><p className="mt-1 text-xs text-muted-foreground">{items.length} records shown · newest receipts first</p></div><Hash className="h-5 w-5 text-muted-foreground"/></div>
   {loading?<p className="p-10 text-center text-sm text-muted-foreground">Loading serial records…</p>:items.length===0?<p className="p-10 text-center text-sm text-muted-foreground">No serial records match these filters.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3">Serial number</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Batch / expiry</th><th className="px-4 py-3">Current location</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Received</th></tr></thead><tbody className="divide-y">{items.map(item=><tr key={item.id}><td className="px-4 py-3 font-mono text-xs font-semibold">{item.serialNumber}</td><td className="px-4 py-3"><p className="font-medium">{item.productVariant.product.name} · {item.productVariant.name}</p><p className="text-xs text-muted-foreground">{item.productVariant.sku} · {item.productVariant.product.category.name}</p></td><td className="px-4 py-3"><p>{item.batch?.batchNumber??"—"}</p><p className="text-xs text-muted-foreground">{item.batch?.expiryDate?new Date(item.batch.expiryDate).toLocaleDateString():"No expiry date"}</p></td><td className="px-4 py-3">{item.location?item.location.warehouse.code+" / "+item.location.code:item.packageItemPick?item.packageItemPick.location.warehouse.code+" / picked":item.transferLine?"In transit · "+item.transferLine.sourceLocation.warehouse.code+" → "+item.transferLine.destinationLocation.warehouse.code:"—"}</td><td className="px-4 py-3"><span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold">{item.status.replaceAll("_"," ")}</span></td><td className="px-4 py-3 text-xs text-muted-foreground">{new Date(item.receivedAt).toLocaleDateString()}</td></tr>)}</tbody></table></div>}
  </section>
 </main>;
}
