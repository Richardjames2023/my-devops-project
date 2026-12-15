"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Bike, CheckCircle2, Clock3, ExternalLink, Package, RefreshCw, Search, Truck } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type DeliveryStatus = "PENDING" | "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED" | "CANCELLED" | "RETURNED";
type Channel = "INTERNAL" | "EXTERNAL";
type Agent = { id: string; firstName: string; lastName: string; email: string; status: string; _count: { assignedDeliveries: number } };
type LiveDelivery = {
  id: string;
  status: DeliveryStatus;
  channel: Channel;
  provider: string | null;
  externalReference: string | null;
  assignedStaffAccountId: string | null;
  assignedStaff: { id: string; firstName: string; lastName: string; email: string; status: string } | null;
  package: {
    id: string;
    trackingNumber: string | null;
    fulfillment: { order: { id: string; orderNumber: string; customerName: string | null; customerEmail: string | null; customerPhone: string | null; shippingAddress: unknown; createdAt: string } };
  };
  attempts: { id: string; status: string; attemptedAt: string; notes: string | null; location: unknown }[];
};
type Tab = "all" | "internal" | "external";
const statusLabels: Record<DeliveryStatus,string> = {
  PENDING: "Ready for dispatch", ASSIGNED: "Assigned", PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit", OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered",
  FAILED: "Failed", CANCELLED: "Cancelled", RETURNED: "Returned",
};
const statusStyles: Record<DeliveryStatus,string> = {
  PENDING: "bg-blue-500/10 text-blue-600", ASSIGNED: "bg-indigo-500/10 text-indigo-600",
  PICKED_UP: "bg-violet-500/10 text-violet-600", IN_TRANSIT: "bg-cyan-500/10 text-cyan-600",
  OUT_FOR_DELIVERY: "bg-amber-500/10 text-amber-600", DELIVERED: "bg-emerald-500/10 text-emerald-600",
  FAILED: "bg-rose-500/10 text-rose-600", CANCELLED: "bg-muted text-muted-foreground",
  RETURNED: "bg-orange-500/10 text-orange-600",
};
const nextTransitions: Partial<Record<DeliveryStatus,DeliveryStatus[]>> = {
  ASSIGNED: ["PICKED_UP"], PICKED_UP: ["IN_TRANSIT"], IN_TRANSIT: ["OUT_FOR_DELIVERY","FAILED"],
  OUT_FOR_DELIVERY: ["DELIVERED","FAILED"], FAILED: ["ASSIGNED","CANCELLED"],
};
function addressText(value: unknown): string {
  if (!value) return "Shipping address unavailable";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.values(record).filter((part): part is string | number => typeof part === "string" || typeof part === "number").join(", ") || "Shipping address unavailable";
  }
  return "Shipping address unavailable";
}
function StatusPill({status}:{status:DeliveryStatus}) {
  return <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-semibold ${statusStyles[status]}`}>{statusLabels[status]??status}</span>;
}
export default function DispatchDeliveryPage() {
  const { request, ready } = useStaffSession();
  const [deliveries,setDeliveries] = useState<LiveDelivery[]>([]);
  const [agents,setAgents] = useState<Agent[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [tab,setTab] = useState<Tab>("all");
  const [statusFilter,setStatusFilter] = useState("ALL");
  const [query,setQuery] = useState("");
  const [selectedId,setSelectedId] = useState("");
  const [agentId,setAgentId] = useState("");
  const [deliveryChannel,setDeliveryChannel] = useState<Channel>("INTERNAL");
  const [trackingNumber,setTrackingNumber] = useState("");
  const [provider,setProvider] = useState("");
  const [externalReference,setExternalReference] = useState("");
  const [page,setPage] = useState(1);
  const pageSize = 25;
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [deliveryResponse,agentResponse] = await Promise.all([
        request("/api/v1/deliveries/dispatch?page="+page+"&pageSize="+pageSize),
        request("/api/v1/deliveries/agents"),
      ]);
      const [deliveryPayload,agentPayload] = await Promise.all([deliveryResponse.json(),agentResponse.json()]);
      if (!deliveryResponse.ok) throw new Error(deliveryPayload.message || "Unable to load dispatch queue");
      if (!agentResponse.ok) throw new Error(agentPayload.message || "Unable to load delivery agents");
      const items: LiveDelivery[] = deliveryPayload.items ?? [];
      setDeliveries(items); setAgents(agentPayload.agents ?? []);
      setSelectedId(current => current && items.some(item=>item.id===current) ? current : items[0]?.id ?? "");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load dispatch data"); }
    finally { setLoading(false); }
  },[request,page]);
  useEffect(()=>{if(ready)void load();},[ready,load]);
  const selected = deliveries.find(item=>item.id===selectedId) ?? null;
  useEffect(()=>{
    if(!selected)return;
    setAgentId(selected.assignedStaffAccountId ?? "");
    setDeliveryChannel(selected.channel);
    setTrackingNumber(selected.package.trackingNumber ?? "");
    setProvider(selected.provider ?? "");
    setExternalReference(selected.externalReference ?? "");
  },[selectedId,selected?.package.trackingNumber,selected?.provider,selected?.externalReference,selected?.assignedStaffAccountId]);
  const filtered = useMemo(()=>deliveries.filter(item=>{
    const order=item.package.fulfillment.order;
    const matchesTab=tab==="all"||(tab==="internal"?item.channel==="INTERNAL":item.channel==="EXTERNAL");
    const matchesStatus=statusFilter==="ALL"||item.status===statusFilter;
    const haystack=[order.orderNumber,order.customerName??"",order.customerEmail??"",order.customerPhone??"",item.package.trackingNumber??"",item.provider??"",item.externalReference??""].join(" ").toLowerCase();
    return matchesTab&&matchesStatus&&haystack.includes(query.trim().toLowerCase());
  }),[deliveries,tab,statusFilter,query]);
  const counts = useMemo(()=>({
    ready:deliveries.filter(d=>d.status==="PENDING").length,
    active:deliveries.filter(d=>["ASSIGNED","PICKED_UP","IN_TRANSIT","OUT_FOR_DELIVERY"].includes(d.status)).length,
    delivered:deliveries.filter(d=>d.status==="DELIVERED").length,
    exceptions:deliveries.filter(d=>d.status==="FAILED").length,
  }),[deliveries]);
  const act = async (path:string,body:unknown,success:string) => {
    setSaving(true);setError("");setNotice("");
    try {
      const response=await request(path,{method:"PATCH",body:JSON.stringify(body)});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.message||"The delivery update failed");
      setNotice(success);await load();
    } catch(e) {setError(e instanceof Error?e.message:"The delivery update failed");}
    finally {setSaving(false);}
  };
  const assign = () => {
    if(!selected||!agentId){setError("Choose a delivery agent before assigning this shipment.");return;}
    void act("/api/v1/deliveries/"+selected.id+"/assignment",{staffAccountId:agentId},"Delivery assigned successfully.");
  };
  const changeStatus = (status:DeliveryStatus) => {
    if(!selected)return;
    void act("/api/v1/deliveries/"+selected.id+"/status",{status},"Delivery status updated to "+statusLabels[status]+".");
  };
  const saveTracking = () => {
    if(!selected)return;
    if(!trackingNumber.trim()){setError("Enter the courier tracking number.");return;}
    void act("/api/v1/deliveries/"+selected.id+"/tracking",{
      trackingNumber:trackingNumber.trim(),channel:deliveryChannel,
      ...(provider.trim()?{provider:provider.trim()}:{}),
      ...(externalReference.trim()?{externalReference:externalReference.trim()}:{}),
    },"External courier tracking details saved.");
  };
  const internalCount=deliveries.filter(d=>d.channel==="INTERNAL").length;
  const externalCount=deliveries.filter(d=>d.channel==="EXTERNAL").length;
  return <main className="space-y-5 pb-10">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Truck size={14}/> Operations / Shipping & delivery</p><h1 className="text-2xl font-semibold tracking-tight">Dispatch & delivery</h1><p className="mt-1 text-sm text-muted-foreground">Manage courier assignment, shipment progress and delivery exceptions after warehouse handover.</p></div>
      <button onClick={()=>void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm"><RefreshCw size={15} className={loading?"animate-spin":""}/>Refresh</button>
    </header>
    {error&&<div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-600">{error}</div>}
    {notice&&<div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-600">{notice}</div>}
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {([{label:"Ready for dispatch",value:counts.ready,icon:Package},{label:"Active deliveries",value:counts.active,icon:Activity},{label:"Delivered",value:counts.delivered,icon:CheckCircle2},{label:"Delivery exceptions",value:counts.exceptions,icon:AlertTriangle}]).map(item=><div key={item.label} className="rounded-xl border border-border/70 bg-card p-4"><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">{item.label}</p><item.icon size={16} className="text-muted-foreground"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{item.value}</p></div>)}
    </section>
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 p-4">
        <div><h2 className="text-sm font-semibold">Dispatch queue</h2><p className="mt-1 text-xs text-muted-foreground">Only persistent deliveries handed over from Warehouse Fulfilment appear here.</p></div>
        <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-600">Live backend data</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 p-3">
        {([{id:"all",label:"All deliveries",count:deliveries.length},{id:"internal",label:"Internal",count:internalCount},{id:"external",label:"External couriers",count:externalCount}] as const).map(item=><button key={item.id} onClick={()=>setTab(item.id)} className={`rounded-lg px-3 py-2 text-xs font-medium ${tab===item.id?"bg-[#0D62F1]/10 text-[#0D62F1]":"text-muted-foreground hover:bg-muted"}`}>{item.label}<span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px]">{item.count}</span></button>)}
        <div className="ml-auto flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="relative min-w-[190px] flex-1 sm:flex-none"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search order or tracking…" className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-xs outline-none focus:border-[#0D62F1]"/></div>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="h-9 rounded-lg border bg-background px-3 text-xs"><option value="ALL">All statuses</option>{Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
        </div>
      </div>
      {loading?<div className="p-12 text-center text-sm text-muted-foreground">Loading dispatch records…</div>:filtered.length===0?<div className="p-12 text-center"><Truck className="mx-auto h-8 w-8 text-muted-foreground/40"/><p className="mt-3 text-sm font-semibold">No deliveries match this view</p><p className="mt-1 text-xs text-muted-foreground">Packages appear here after warehouse staff hand them over to dispatch.</p></div>:<div className="grid min-w-0 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="divide-y divide-border/70">
          {filtered.map(item=>{const order=item.package.fulfillment.order;return <button key={item.id} onClick={()=>setSelectedId(item.id)} className={`block w-full p-4 text-left transition hover:bg-muted/40 ${selectedId===item.id?"bg-[#0D62F1]/5 border-l-2 border-l-[#0D62F1]":""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{order.orderNumber}</span><StatusPill status={item.status}/></div>
            <p className="mt-1 text-xs text-muted-foreground">{order.customerName||order.customerEmail||"Customer"} · Package {item.package.id.slice(0,8)}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground"><span>{item.channel==="INTERNAL"?"Internal delivery":"External courier"}</span><span>{item.assignedStaff?item.assignedStaff.firstName+" "+item.assignedStaff.lastName:"Unassigned"}</span>{item.package.trackingNumber&&<span>Tracking: {item.package.trackingNumber}</span>}</div>
          </button>;})}
          <div className="flex items-center justify-between p-3 text-xs text-muted-foreground"><span>Page {page} · Showing {deliveries.length} records</span><div className="flex gap-2"><button disabled={page===1||loading} onClick={()=>setPage(v=>Math.max(1,v-1))} className="rounded-md border px-3 py-1.5 disabled:opacity-40">Previous</button><button disabled={deliveries.length<pageSize||loading} onClick={()=>setPage(v=>v+1)} className="rounded-md border px-3 py-1.5 disabled:opacity-40">Next</button></div></div>
        </div>
        {selected?<aside className="border-t border-border/70 p-4 xl:border-l xl:border-t-0">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Shipment details</p><h3 className="mt-1 text-base font-semibold">{selected.package.fulfillment.order.orderNumber}</h3><p className="mt-1 text-xs text-muted-foreground">{selected.package.fulfillment.order.customerName||"Customer"}</p></div><StatusPill status={selected.status}/></div>
          <div className="mt-4 rounded-lg bg-muted/40 p-3"><p className="text-[11px] font-medium text-muted-foreground">Delivery destination</p><p className="mt-1 text-xs leading-5">{addressText(selected.package.fulfillment.order.shippingAddress)}</p><p className="mt-2 text-xs text-muted-foreground">{selected.package.fulfillment.order.customerPhone||selected.package.fulfillment.order.customerEmail||"No customer contact"}</p></div>
          <div className="mt-4 space-y-2"><h4 className="text-xs font-semibold">Delivery channel</h4><select value={deliveryChannel} onChange={e=>setDeliveryChannel(e.target.value as Channel)} className="h-9 w-full rounded-lg border bg-background px-3 text-xs"><option value="INTERNAL" disabled={selected.channel==="EXTERNAL"}>ClickClickBuy internal delivery</option><option value="EXTERNAL">External courier</option></select></div>
          {deliveryChannel==="INTERNAL"&&<div className="mt-4 space-y-2"><h4 className="text-xs font-semibold">Assign delivery agent</h4><select value={agentId} onChange={e=>setAgentId(e.target.value)} className="h-10 w-full rounded-lg border bg-background px-3 text-xs"><option value="">Choose an active delivery agent</option>{agents.map(agent=><option key={agent.id} value={agent.id}>{agent.firstName} {agent.lastName} · {agent._count.assignedDeliveries} active</option>)}</select><button disabled={saving||!agentId} onClick={assign} className="h-9 w-full rounded-lg bg-[#0D62F1] px-3 text-xs font-semibold text-white disabled:opacity-40">Save assignment</button><p className="text-[10px] text-muted-foreground">Agent availability and active workload are shown from staff records.</p></div>}
          {deliveryChannel==="EXTERNAL"&&<div className="mt-4 space-y-2"><h4 className="text-xs font-semibold">External courier tracking</h4><input value={provider} onChange={e=>setProvider(e.target.value)} placeholder="Courier / provider name" className="h-9 w-full rounded-lg border bg-background px-3 text-xs"/><input value={externalReference} onChange={e=>setExternalReference(e.target.value)} placeholder="Courier booking reference" className="h-9 w-full rounded-lg border bg-background px-3 text-xs"/><input value={trackingNumber} onChange={e=>setTrackingNumber(e.target.value)} placeholder="Tracking number (required)" className="h-9 w-full rounded-lg border bg-background px-3 text-xs"/><button disabled={saving||!trackingNumber.trim()} onClick={saveTracking} className="h-9 w-full rounded-lg border px-3 text-xs font-semibold disabled:opacity-40">Save tracking details</button><p className="text-[10px] text-muted-foreground">Manual tracking is unavailable when an active courier-managed shipment controls tracking updates.</p></div>}
          {deliveryChannel==="INTERNAL"&&selected.channel==="INTERNAL"&&nextTransitions[selected.status]?.length?<div className="mt-5 space-y-2"><h4 className="text-xs font-semibold">Update delivery progress</h4>{nextTransitions[selected.status]!.map(status=><button key={status} disabled={saving} onClick={()=>changeStatus(status)} className="flex h-9 w-full items-center justify-between rounded-lg border px-3 text-xs hover:bg-muted disabled:opacity-40"><span>{statusLabels[status]}</span><span>→</span></button>)}</div>:null}
          {selected.status==="PENDING"&&deliveryChannel==="INTERNAL"&&<p className="mt-3 text-[11px] text-muted-foreground">Assign an agent to move this delivery into the assigned state.</p>}
          {selected.attempts.length>0&&<div className="mt-5"><h4 className="text-xs font-semibold">Recent delivery attempts</h4><div className="mt-2 space-y-2">{selected.attempts.map(attempt=><div key={attempt.id} className="rounded-lg border p-2.5"><p className="text-xs font-medium">{attempt.status.replaceAll("_"," ")}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(attempt.attemptedAt).toLocaleString()}</p>{attempt.notes&&<p className="mt-1 text-xs text-muted-foreground">{attempt.notes}</p>}</div>)}</div></div>}
          <div className="mt-5 flex items-center gap-2 text-[10px] text-muted-foreground"><ExternalLink size={13}/> Package preparation remains in Warehouse Fulfilment.</div>
        </aside>:null}
      </div>}
    </section>
    <p className="text-[11px] text-muted-foreground">Courier booking automation, live GPS and provider capacity are not represented here unless supplied by a connected courier integration.</p>
  </main>;
}
