"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type Category = { id:string; name:string; slug:string; parentId:string|null; isActive:boolean; requiresBatchTracking:boolean; requiresExpiryTracking:boolean; requiresSerialTracking:boolean; parent?:{id:string;name:string}|null };

export default function CategoryInventoryTrackingPage() {
  const { request, ready } = useStaffSession();
  const [categories,setCategories]=useState<Category[]>([]);
  const [drafts,setDrafts]=useState<Record<string,Pick<Category,"requiresBatchTracking"|"requiresExpiryTracking"|"requiresSerialTracking">>>({});
  const [saving,setSaving]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const response=await request("/api/v1/categories/admin");
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.message||"Unable to load categories");
      const items:Category[]=payload.categories??[];
      setCategories(items);
      setDrafts(Object.fromEntries(items.map(item=>[item.id,{requiresBatchTracking:item.requiresBatchTracking,requiresExpiryTracking:item.requiresExpiryTracking,requiresSerialTracking:item.requiresSerialTracking}])));
    }catch(e){setError(e instanceof Error?e.message:"Unable to load category tracking settings");}
    finally{setLoading(false);}
  },[request]);

  useEffect(()=>{if(ready)void load();},[ready,load]);

  const update=(id:string,key:"requiresBatchTracking"|"requiresExpiryTracking"|"requiresSerialTracking",value:boolean)=>{
    setDrafts(current=>({...current,[id]:{...current[id], [key]:value}}));
  };
  const save=async(category:Category)=>{
    const policy=drafts[category.id];if(!policy)return;
    setSaving(category.id);setError("");setNotice("");
    try{
      const response=await request(`/api/v1/categories/${category.id}`,{method:"PATCH",body:JSON.stringify(policy)});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.message||"Unable to save category tracking policy");
      setCategories(current=>current.map(item=>item.id===category.id?{...item,...policy}:item));
      setNotice(`Inventory tracking policy saved for ${category.name}.`);
    }catch(e){setError(e instanceof Error?e.message:"Unable to save category tracking policy");}
    finally{setSaving(null);}
  };

  return <main className="w-full space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><Link href="/inventory/reports" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5"/>Stock reports</Link><h1 className="text-2xl font-semibold tracking-tight">Category inventory controls</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Choose which product categories require batch identifiers, expiry dates or unique serial numbers at goods receiving.</p></div>
      <button onClick={()=>void load()} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4"><div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4"/>Receiving enforcement</div><p className="mt-1 text-xs leading-5 text-muted-foreground">When enabled, the receiving workflow requires the corresponding tracking data. Expiry-tracked batches are picked using earliest-expiry-first and expired batches are excluded from picking. Serial-tracked units retain their serial identity through quarantine, putaway, picking and delivery.</p></div>
    {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {notice&&<div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700">{notice}</div>}
    <section className="overflow-hidden rounded-xl bg-card">
      <div className="border-b px-4 py-3"><h2 className="font-semibold">Product category policies</h2><p className="mt-1 text-xs text-muted-foreground">Policies apply to products assigned directly to each category. Reconcile existing stock before enabling a new tracking requirement.</p></div>
      {loading?<p className="p-8 text-center text-sm text-muted-foreground">Loading category policies…</p>:categories.length===0?<p className="p-8 text-center text-sm text-muted-foreground">No categories found.</p>:<div className="divide-y">{categories.map(category=>{
        const policy=drafts[category.id]??category;
        const dirty=policy.requiresBatchTracking!==category.requiresBatchTracking||policy.requiresExpiryTracking!==category.requiresExpiryTracking||policy.requiresSerialTracking!==category.requiresSerialTracking;
        return <div key={category.id} className="grid gap-4 px-4 py-4 lg:grid-cols-[minmax(200px,1fr)_repeat(3,minmax(130px,0.7fr))_auto] lg:items-center">
          <div><p className="text-sm font-semibold">{category.name}</p><p className="mt-1 text-xs text-muted-foreground">{category.parent?.name?category.parent.name+" · ":""}{category.slug}{!category.isActive?" · Inactive":""}</p></div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={policy.requiresBatchTracking} onChange={e=>update(category.id,"requiresBatchTracking",e.target.checked)} className="h-4 w-4 accent-[#0D62F1]"/>Batch tracking</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={policy.requiresExpiryTracking} onChange={e=>update(category.id,"requiresExpiryTracking",e.target.checked)} className="h-4 w-4 accent-[#0D62F1]"/>Expiry tracking</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={policy.requiresSerialTracking} onChange={e=>update(category.id,"requiresSerialTracking",e.target.checked)} className="h-4 w-4 accent-[#0D62F1]"/>Serial tracking</label>
          <button disabled={!dirty||saving===category.id} onClick={()=>void save(category)} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-xs font-medium disabled:opacity-40"><Save className="h-3.5 w-3.5"/>{saving===category.id?"Saving…":"Save"}</button>
        </div>;
      })}</div>}
    </section>
  </main>;
}
