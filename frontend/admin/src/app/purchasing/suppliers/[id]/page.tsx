"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Package, Phone, ShoppingBag } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type SupplierRecord = {
  id: string; code: string; name: string; email: string | null; phone: string | null;
  contactName: string | null; address: string | null; city: string | null; state: string | null;
  notes: string | null; isActive: boolean; purchaseOrders: Array<{ id: string; reference: string; supplierName: string; status: string; currency: string; createdAt: string }>;
};
const statusClass: Record<string,string> = { DRAFT:"bg-muted text-muted-foreground", OPEN:"bg-sky-500/10 text-sky-600", PARTIALLY_RECEIVED:"bg-amber-500/10 text-amber-600", RECEIVED:"bg-emerald-500/10 text-emerald-600", CANCELLED:"bg-rose-500/10 text-rose-600" };
export default function SupplierDetailsPage() {
  const params = useParams<{id:string}>();
  const { request, ready } = useStaffSession();
  const [supplier,setSupplier] = useState<SupplierRecord|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  useEffect(()=>{if(!ready)return;let active=true;(async()=>{try{const response=await request(`/api/v1/warehouse/suppliers/${params.id}`);const payload=await response.json();if(!response.ok)throw new Error(payload.message||"Supplier not found");if(active)setSupplier(payload.supplier);}catch(e){if(active)setError(e instanceof Error?e.message:"Unable to load supplier");}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[ready,request,params.id]);
  if(loading)return <main className="p-8 text-sm text-muted-foreground">Loading supplier…</main>;
  if(error||!supplier)return <main className="space-y-4"><Link href="/purchasing/suppliers" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4"/>Suppliers</Link><section className="rounded-xl bg-card p-8"><h1 className="text-xl font-semibold">Supplier unavailable</h1><p className="mt-1 text-sm text-muted-foreground">{error||"This supplier record could not be found."}</p></section></main>;
  return <main className="w-full space-y-5 pb-10">
    <Link href="/purchasing/suppliers" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4"/>Back to suppliers</Link>
    <section className="rounded-xl bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-4"><div className="grid h-14 w-14 place-items-center rounded-full bg-[#0D62F1]/10 text-lg font-semibold text-[#0D62F1]">{supplier.name.split(/\\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</div><div><div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight">{supplier.name}</h1><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${supplier.isActive?"bg-emerald-500/10 text-emerald-600":"bg-muted text-muted-foreground"}`}>{supplier.isActive?"Active":"Inactive"}</span></div><p className="mt-1 text-sm text-muted-foreground">{supplier.code} · {supplier.contactName||"No contact assigned"}</p></div></div><div className="flex flex-wrap gap-2">{supplier.email&&<a href={`mailto:${supplier.email}`} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><Mail className="h-4 w-4"/>Email</a>}{supplier.phone&&<a href={`tel:${supplier.phone.replace(/\\s/g,"")}`} className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0D62F1] px-3 text-sm font-medium text-white hover:bg-[#0953D0]"><Phone className="h-4 w-4"/>Call</a>}</div></div>
      <div className="mt-5 grid gap-4 border-t pt-4 sm:grid-cols-3"><div className="flex gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 text-muted-foreground"/><div><p className="text-xs text-muted-foreground">Address</p><p className="mt-1">{[supplier.address,supplier.city,supplier.state].filter(Boolean).join(", ")||"Not provided"}</p></div></div><div className="flex gap-2 text-sm"><Mail className="mt-0.5 h-4 w-4 text-muted-foreground"/><div><p className="text-xs text-muted-foreground">Email</p><p className="mt-1 break-all">{supplier.email||"Not provided"}</p></div></div><div className="flex gap-2 text-sm"><Phone className="mt-0.5 h-4 w-4 text-muted-foreground"/><div><p className="text-xs text-muted-foreground">Phone</p><p className="mt-1">{supplier.phone||"Not provided"}</p></div></div></div>
      {supplier.notes&&<p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{supplier.notes}</p>}
    </section>
    <section className="rounded-xl bg-card p-5"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">Purchase orders</h2><p className="text-xs text-muted-foreground">Orders linked to this supplier</p></div><div className="flex items-center gap-2 text-sm text-muted-foreground"><ShoppingBag className="h-4 w-4"/>{supplier.purchaseOrders.length}</div></div>
      {supplier.purchaseOrders.length===0?<div className="py-10 text-center"><Package className="mx-auto h-7 w-7 text-muted-foreground/50"/><p className="mt-2 text-sm font-medium">No purchase orders yet</p><p className="mt-1 text-xs text-muted-foreground">New purchase orders linked to this supplier will appear here.</p></div>:<div className="divide-y">{supplier.purchaseOrders.map(order=><div key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{order.reference}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(order.createdAt).toLocaleDateString()}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusClass[order.status]||"bg-muted"}`}>{order.status.replaceAll("_"," ")}</span></div>)}</div>}
    </section>
  </main>;
}
