"use client";

import { useEffect, useMemo, useState } from "react";
import { useStaffSession } from "@/lib/staff-session";
import {
  Activity, AlertTriangle, ArrowUpRight, Bike, Building2,
  Clock3, ExternalLink, MapPin, Package, Plus, Search,
  ShieldCheck, Truck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Channel = "Internal" | "External";
type Status = "Ready for dispatch" | "Assigned" | "Picked up" | "In transit" | "Out for delivery" | "Delivered" | "Failed";
type Event = { title: string; detail: string; time: string };
type Shipment = {
  id: string; order: string; packageRef: string; customer: string; phone: string;
  address: string; area: string; tracking: string; channel: Channel; provider: string;
  agent: string; status: Status; eta: string; updated: string; attempts: number; timeline: Event[];
};
type Tab = "overview" | "internal" | "external" | "shipments";
type LiveDelivery = { id:string; status:string; channel:string; package:{id:string;fulfillment:{order:{orderNumber:string;customerName:string|null;customerEmail:string|null}}} };

const seed: Shipment[] = [
  { id:"s1", order:"CCB-10479", packageRef:"PKG-10479-01", customer:"Zainab Bello", phone:"+234 706 111 9004", address:"18 Adetokunbo Ademola Crescent, Wuse 2, Abuja", area:"Wuse 2", tracking:"CCB-TRK-10479-01", channel:"Internal", provider:"ClickClickBuy delivery", agent:"Unassigned", status:"Ready for dispatch", eta:"Today · 12:00–15:00", updated:"Just packed", attempts:0, timeline:[{title:"Package packed",detail:"Packing checks completed",time:"07 Dec · 11:06"}] },
  { id:"s2", order:"CCB-10476", packageRef:"PKG-10476-01", customer:"Tunde Adeyemi", phone:"+234 803 555 0142", address:"22 Usuma Street, Maitama, Abuja", area:"Maitama", tracking:"CCB-TRK-10476-01", channel:"Internal", provider:"ClickClickBuy delivery", agent:"Ada Okafor", status:"In transit", eta:"Today · 13:00–16:00", updated:"09:42", attempts:0, timeline:[{title:"Picked up",detail:"Collected by Ada Okafor",time:"08 Dec · 09:10"}] },
  { id:"s3", order:"CCB-10470", packageRef:"PKG-10470-01", customer:"Chika Nwosu", phone:"+234 809 222 1188", address:"Plot 14, Gwarinpa Estate, Abuja", area:"Gwarinpa", tracking:"CCB-TRK-10470-01", channel:"External", provider:"Partner courier · manual", agent:"—", status:"Out for delivery", eta:"Today · 10:00–13:00", updated:"10:05 · partner update", attempts:0, timeline:[{title:"Out for delivery",detail:"Status received from partner (sample event)",time:"08 Dec · 10:05"}] },
  { id:"s4", order:"CCB-10468", packageRef:"PKG-10468-01", customer:"Ifeoma Eze", phone:"+234 812 555 0091", address:"7 Aminu Kano Crescent, Wuse 2, Abuja", area:"Wuse 2", tracking:"CCB-TRK-10468-01", channel:"Internal", provider:"ClickClickBuy delivery", agent:"Fatima Bello", status:"Failed", eta:"Reschedule required", updated:"10:20", attempts:1, timeline:[{title:"Delivery failed",detail:"Customer unavailable",time:"08 Dec · 10:20"}] },
  { id:"s5", order:"CCB-10465", packageRef:"PKG-10465-01", customer:"Emeka Obi", phone:"+234 803 400 5512", address:"No. 3, 1st Avenue, Gwarinpa, Abuja", area:"Gwarinpa", tracking:"CCB-TRK-10465-01", channel:"External", provider:"Partner courier · manual", agent:"—", status:"Delivered", eta:"Delivered · 07 Dec", updated:"Yesterday", attempts:1, timeline:[{title:"Delivered",detail:"Recipient confirmation · sample proof reference",time:"07 Dec · 15:42"}] },
  { id:"s6", order:"CCB-10462", packageRef:"PKG-10462-01", customer:"Mariam Yusuf", phone:"+234 803 555 7721", address:"Aminu Kano Crescent, Abuja", area:"Wuse", tracking:"CCB-TRK-10462-01", channel:"External", provider:"Partner courier · manual", agent:"—", status:"Assigned", eta:"Tomorrow · 09:00–12:00", updated:"08:55 · booking pending", attempts:0, timeline:[{title:"Courier selected",detail:"External courier booking is illustrative only",time:"08 Dec · 08:55"}] },
];

const agentsSeed = [
  { name:"Ada Okafor", initials:"AO", area:"Maitama · Wuse", phone:"+234 803 100 2201", status:"On delivery", tasks:2, completed:8 },
  { name:"Samuel Eze", initials:"SE", area:"Gwarinpa · Jabi", phone:"+234 806 220 1104", status:"Available", tasks:0, completed:6 },
  { name:"Fatima Bello", initials:"FB", area:"Wuse 2 · Central", phone:"+234 809 330 4102", status:"On delivery", tasks:1, completed:11 },
  { name:"Musa Ibrahim", initials:"MI", area:"Asokoro · Maitama", phone:"+234 701 440 5503", status:"Offline", tasks:0, completed:4 },
];
const partners = [
  { name:"Partner courier · manual", type:"Manual partner", coverage:"Abuja · sample coverage", state:"Manual workflow", capabilities:["Shipment reference","Manual tracking updates"], tone:"violet" },
  { name:"Sandbox courier", type:"Sandbox adapter", coverage:"Test environment only", state:"Sandbox only", capabilities:["Create shipment","Tracking simulation","Cancellation simulation"], tone:"cyan" },
];
const statuses: Status[] = ["Ready for dispatch","Assigned","Picked up","In transit","Out for delivery","Delivered","Failed"];
const statusTone: Record<Status,string> = {
  "Ready for dispatch":"bg-blue-500/10 text-blue-600", Assigned:"bg-indigo-500/10 text-indigo-600",
  "Picked up":"bg-violet-500/10 text-violet-600", "In transit":"bg-cyan-500/10 text-cyan-600",
  "Out for delivery":"bg-amber-500/10 text-amber-600", Delivered:"bg-emerald-500/10 text-emerald-600",
  Failed:"bg-rose-500/10 text-rose-600",
};
const agents = ["Unassigned", ...agentsSeed.map(a=>a.name)];

function StatusPill({ status }: { status: Status }) {
  return <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-medium ${statusTone[status]}`}>{status}</span>;
}
function SectionHeading({ title, description, action }: { title:string; description?:string; action?:React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">{title}</h2>{description&&<p className="mt-1 text-xs text-muted-foreground">{description}</p>}</div>{action}</div>;
}

export default function DispatchDeliveryPage() {
  const { request, ready } = useStaffSession();
  const [liveDeliveries,setLiveDeliveries] = useState<LiveDelivery[]>([]);
  const [liveLoading,setLiveLoading] = useState(true);
  const [liveError,setLiveError] = useState("");
  const [rows,setRows] = useState(seed);
  const [activeTab,setActiveTab] = useState<Tab>("overview");
  const [query,setQuery] = useState("");
  const [statusFilter,setStatusFilter] = useState("All statuses");
  const [detailId,setDetailId] = useState<string|null>(null);
  const [page,setPage] = useState(1);
  const [pageSize,setPageSize] = useState("10");
  const [bookingId,setBookingId] = useState("s1");
  const [actionFeedback,setActionFeedback] = useState("");
  const [bookingPartner,setBookingPartner] = useState("Partner courier · manual");
  const [trackingNote,setTrackingNote] = useState("");
  const [agentAvailability,setAgentAvailability] = useState<Record<string,string>>({});
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setLiveLoading(true);
    request("/api/v1/deliveries/dispatch?page=1&pageSize=50")
      .then(async response => { const payload = await response.json(); if (!response.ok) throw new Error(payload.message || "Unable to load live dispatch queue"); if (active) setLiveDeliveries(payload.items ?? []); })
      .catch(error => { if (active) setLiveError(error instanceof Error ? error.message : "Unable to load live dispatch queue"); })
      .finally(() => { if (active) setLiveLoading(false); });
    return () => { active = false; };
  }, [ready, request]);
  const detail = rows.find(r=>r.id===detailId) ?? null;
  const internalRows = rows.filter(r=>r.channel==="Internal");
  const externalRows = rows.filter(r=>r.channel==="External");
  const visibleRows = useMemo(()=>rows.filter(r=>
    (activeTab==="internal"?r.channel==="Internal":activeTab==="external"?r.channel==="External":true) &&
    (statusFilter==="All statuses"||r.status===statusFilter) &&
    (!query.trim()||[r.order,r.packageRef,r.customer,r.phone,r.address,r.area,r.tracking,r.agent,r.provider].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))
  ),[rows,activeTab,statusFilter,query]);
  const pageCount = Math.max(1,Math.ceil(visibleRows.length/Number(pageSize)));
  const pageRows = visibleRows.slice((page-1)*Number(pageSize),page*Number(pageSize));
  const count = (status:Status)=>rows.filter(r=>r.status===status).length;
  const update = (id:string, fn:(r:Shipment)=>Shipment)=>setRows(current=>current.map(r=>r.id===id?fn(r):r));
  const assignAgent = (id:string,agent:string)=>{
    const shipment=rows.find(r=>r.id===id);
    if(!shipment)return;
    if(agent!=="Unassigned"&&agent!==shipment.agent&&(agentAvailability[agent]??agentsSeed.find(a=>a.name===agent)?.status)!=="Available"){
      setActionFeedback(`${agent} is not currently available. Choose an available agent.`);
      return;
    }
    update(id,r=>({...r,agent,status:r.status==="Ready for dispatch"&&agent!=="Unassigned"?"Assigned":r.status,timeline:[{title:agent==="Unassigned"?"Agent unassigned":"Internal agent assigned",detail:agent,time:"Just now"},...r.timeline]}));
    setActionFeedback(agent==="Unassigned"?`${shipment.order} is now unassigned.`:`${shipment.order} assigned to ${agent}.`);
  };
  const addEvent = (id:string,title:string,detailText:string,status?:Status)=>update(id,r=>({...r,status:status??r.status,updated:"Just now",timeline:[{title,detail:detailText,time:"Just now"},...r.timeline]}));
  const openTab = (tab:Tab)=>{setActiveTab(tab);setPage(1);setStatusFilter("All statuses");setQuery("");};
  const recordTrackingUpdate = ()=>{
    if(!detailId||!trackingNote.trim())return;
    addEvent(detailId,"Manual tracking note",trackingNote.trim());
    setTrackingNote("");
  };
  const registerBooking = ()=>{
    const shipment=rows.find(r=>r.id===bookingId);
    if(!shipment||shipment.channel!=="Internal"||!["Ready for dispatch","Assigned"].includes(shipment.status)){
      setActionFeedback("Choose an internal shipment that is ready for an external courier handover.");
      return;
    }
    update(shipment.id,r=>({...r,channel:"External",provider:bookingPartner,agent:"—",status:"Assigned",updated:"Booking reference pending",timeline:[{title:"Sample courier booking created",detail:`${bookingPartner} · booking is simulated and no provider was contacted`,time:"Just now"},...r.timeline]}));
    setActiveTab("external");
    setPage(1);
    setActionFeedback(`Sample booking created for ${shipment.order}. No live courier was contacted.`);
  };
  const tabs: {id:Tab;label:string;icon:React.ReactNode;count?:number}[]=[
    {id:"overview",label:"Overview",icon:<Activity size={15}/>},
    {id:"internal",label:"Internal delivery",icon:<Bike size={15}/>,count:internalRows.length},
    {id:"external",label:"External couriers",icon:<Truck size={15}/>,count:externalRows.length},
    {id:"shipments",label:"All shipments",icon:<Package size={15}/>,count:rows.length},
  ];

  return <div className="space-y-5 pb-10">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Truck size={14}/> Operations <span>/</span> Shipping & delivery</div><h1 className="text-2xl font-semibold tracking-tight">Logistics control tower</h1><p className="mt-1 text-sm text-muted-foreground">Manage ClickClickBuy delivery operations and external courier partners in one workspace.</p></div>
      <span className="rounded-full bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600">Preview mode · sample data</span>
    </div>

    <section className="rounded-2xl border border-[#0D62F1]/20 bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Live dispatch queue</h2><p className="mt-1 text-xs text-muted-foreground">Packages handed over from warehouse fulfilment appear here as persistent delivery records.</p></div><span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-600">Connected to backend</span></div>
      {liveError&&<p className="mt-3 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-600">{liveError}</p>}
      {liveLoading?<p className="py-6 text-center text-xs text-muted-foreground">Loading live deliveries…</p>:liveDeliveries.length===0?<p className="py-6 text-center text-xs text-muted-foreground">No packages have been handed over to dispatch yet.</p>:<div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">{liveDeliveries.map(delivery=><div key={delivery.id} className="rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{delivery.package.fulfillment.order.orderNumber}</p><span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium">{delivery.status.replaceAll("_"," ")}</span></div><p className="mt-1 text-xs text-muted-foreground">{delivery.package.fulfillment.order.customerName||delivery.package.fulfillment.order.customerEmail||"Customer"}</p><p className="mt-1 text-[11px] text-muted-foreground">Package {delivery.package.id.slice(0,8)} · {delivery.channel}</p></div>)}</div>}
    </section>
    {actionFeedback&&<div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-[#0D62F1]/20 bg-[#0D62F1]/5 px-3 py-2 text-xs"><span>{actionFeedback}</span><button onClick={()=>setActionFeedback("")} aria-label="Dismiss message" className="text-muted-foreground hover:text-foreground"><X size={14}/></button></div>}
    <div className="flex gap-1 overflow-x-auto border-b border-border/70">
      {tabs.map(tab=><button key={tab.id} onClick={()=>openTab(tab.id)} className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-xs font-medium transition ${activeTab===tab.id?"border-[#0D62F1] text-[#0D62F1]":"border-transparent text-muted-foreground hover:text-foreground"}`}>{tab.icon}{tab.label}{tab.count!==undefined&&<span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">{tab.count}</span>}</button>)}
    </div>

    {activeTab==="overview"&&<>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {([
          ["Ready for dispatch",count("Ready for dispatch"),"Needs assignment"],
          ["In transit",count("In transit")+count("Out for delivery")+count("Picked up"),"Active deliveries"],
          ["Delivered",count("Delivered"),"Completed shipments"],
          ["Delayed / failed",count("Failed"),"Requires attention"],
        ] as const).map(([label,value,sub])=><button key={label} onClick={()=>{setStatusFilter(label==="Delayed / failed"?"Failed":label);setActiveTab("shipments");setPage(1);}} className="rounded-xl bg-card p-4 text-left transition hover:bg-muted/50"><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">{label}</p><span className={`h-2 w-2 rounded-full ${label==="Delivered"?"bg-emerald-500":label==="Delayed / failed"?"bg-rose-500":label==="In transit"?"bg-cyan-500":"bg-blue-500"}`}/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{sub}</p></button>)}
      </div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
        <section className="overflow-hidden rounded-2xl bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4"><div><h2 className="text-sm font-semibold">Operations map</h2><p className="mt-1 text-xs text-muted-foreground">Illustrative service areas · no live GPS connected</p></div><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">Sample locations</span></div>
          <div className="relative h-[290px] overflow-hidden bg-[#10191b]">
            <svg viewBox="0 0 900 360" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full opacity-80"><defs><pattern id="roadgrid" width="82" height="62" patternUnits="userSpaceOnUse"><path d="M82 0H0V62" fill="none" stroke="#314247" strokeWidth="1.2"/><path d="M0 31H82M41 0V62" fill="none" stroke="#243438" strokeWidth="5"/></pattern></defs><rect width="900" height="360" fill="#10191b"/><rect width="900" height="360" fill="url(#roadgrid)"/><path d="M-20 300L160 240L270 275L410 150L560 190L710 70L930 120" stroke="#2d5550" strokeWidth="13" fill="none"/><path d="M-20 300L160 240L270 275L410 150L560 190L710 70L930 120" stroke="#29c8a7" strokeWidth="3" strokeDasharray="8 8" fill="none"/><path d="M80 20L210 115L360 90L500 260L680 230L860 320" stroke="#34494c" strokeWidth="8" fill="none"/><path d="M80 20L210 115L360 90L500 260L680 230L860 320" stroke="#587174" strokeWidth="1.5" fill="none"/></svg>
            {[{x:"20%",y:"68%",name:"Wuse 2",kind:"hub"},{x:"46%",y:"42%",name:"Maitama",kind:"agent"},{x:"74%",y:"27%",name:"Gwarinpa",kind:"partner"},{x:"61%",y:"73%",name:"Central hub",kind:"hub"}].map(p=><div key={p.name} className="absolute" style={{left:p.x,top:p.y}}><span className={`flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#10191b] shadow-lg ${p.kind==="agent"?"bg-cyan-400 text-[#092126]":p.kind==="partner"?"bg-violet-400 text-[#1d1230]":"bg-emerald-400 text-[#06251e]"}`}>{p.kind==="agent"?<Bike size={14}/>:p.kind==="partner"?<ExternalLink size={13}/>:<MapPin size={14}/>}</span><span className="absolute left-4 top-2 whitespace-nowrap rounded bg-black/60 px-2 py-1 text-[10px] text-white">{p.name}</span></div>)}
            <div className="absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg bg-black/60 px-3 py-2 text-[10px] text-white"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400"/>Service area</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-cyan-400"/>Internal agent (sample)</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-violet-400"/>Courier area (sample)</span></div>
          </div>
        </section>
        <section className="rounded-2xl bg-card p-4"><SectionHeading title="Delivery capacity" description="Illustrative staffing and partner capacity"/><div className="mt-5 space-y-5">
          <div><div className="flex justify-between text-xs"><span className="font-medium">Internal delivery</span><span className="text-muted-foreground">4 sample agents</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full w-3/4 rounded-full bg-cyan-500"/></div><p className="mt-1 text-[10px] text-muted-foreground">3 assigned · 1 available (illustrative)</p></div>
          <div><div className="flex justify-between text-xs"><span className="font-medium">External couriers</span><span className="text-muted-foreground">2 sample partners</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full w-1/2 rounded-full bg-violet-500"/></div><p className="mt-1 text-[10px] text-muted-foreground">Partner capacity is not connected</p></div>
          <div className="rounded-xl bg-muted/40 p-3"><p className="text-xs font-medium">Channel split</p><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted"><div className="w-1/2 bg-cyan-500"/><div className="w-1/2 bg-violet-500"/></div><div className="mt-2 flex justify-between text-[10px] text-muted-foreground"><span>Internal {internalRows.length}</span><span>External {externalRows.length}</span></div></div>
        </div></section>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal delivery snapshot" description="Our own delivery staff and their workload" action={<button onClick={()=>openTab("internal")} className="text-xs font-medium text-[#0D62F1]">Open workspace <ArrowUpRight size={13} className="ml-1 inline"/></button>}/><div className="mt-4 grid grid-cols-2 gap-3">{[{label:"Agents",value:"4"},{label:"Assigned tasks",value:String(internalRows.filter(r=>r.agent!=="Unassigned").length)},{label:"Unassigned",value:String(internalRows.filter(r=>r.agent==="Unassigned").length)},{label:"Completed",value:String(internalRows.filter(r=>r.status==="Delivered").length)}].map(x=><div key={x.label} className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">{x.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{x.value}</p></div>)}</div></section>
        <section className="rounded-2xl bg-card p-4"><SectionHeading title="External courier snapshot" description="Partner bookings and tracking exceptions" action={<button onClick={()=>openTab("external")} className="text-xs font-medium text-[#0D62F1]">Open workspace <ArrowUpRight size={13} className="ml-1 inline"/></button>}/><div className="mt-4 grid grid-cols-2 gap-3">{[{label:"Partners configured",value:"2"},{label:"External shipments",value:String(externalRows.length)},{label:"Awaiting booking",value:String(externalRows.filter(r=>r.status==="Ready for dispatch").length)},{label:"Partner exceptions",value:String(externalRows.filter(r=>r.status==="Failed").length)}].map(x=><div key={x.label} className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">{x.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{x.value}</p></div>)}</div></section>
      </div>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Needs attention" description="Shipments waiting for action"/><div className="mt-3 grid gap-3 md:grid-cols-2">{rows.filter(r=>r.status==="Failed"||r.status==="Ready for dispatch").map(r=><button key={r.id} onClick={()=>{setDetailId(r.id);}} className="flex items-start gap-3 rounded-xl bg-muted/30 p-3 text-left hover:bg-muted/60"><span className={`mt-1 h-2 w-2 rounded-full ${r.status==="Failed"?"bg-rose-500":"bg-amber-500"}`}/><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{r.order} · {r.status}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.channel} · {r.status==="Failed"?r.timeline[0].detail:"Awaiting dispatch assignment"}</span></span><ArrowUpRight size={14} className="text-muted-foreground"/></button>)}</div></section>
    </>}

    {activeTab==="internal"&&<>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[{label:"Total agents",value:"4",sub:"Sample roster"},{label:"Available",value:String(agentsSeed.filter(a=>(agentAvailability[a.name]??a.status)==="Available").length),sub:"Ready for assignment"},{label:"Active tasks",value:String(internalRows.filter(r=>["Assigned","Picked up","In transit","Out for delivery"].includes(r.status)).length),sub:"Currently in progress"},{label:"Unassigned",value:String(internalRows.filter(r=>r.agent==="Unassigned").length),sub:"Awaiting an agent"}].map(k=><div key={k.label} className="rounded-xl bg-card p-4"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{k.value}</p><p className="mt-1 text-[10px] text-muted-foreground">{k.sub}</p></div>)}
      </div>
      <section className="rounded-2xl bg-card p-4">
        <SectionHeading title="Delivery staff roster" description="Sample team profiles · availability controls are local preview state"/>
        <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-4">{agentsSeed.map(a=>{const state=agentAvailability[a.name]??a.status;return <div key={a.name} className="rounded-xl bg-muted/30 p-4"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-700">{a.initials}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{a.name}</p><p className="text-[10px] text-muted-foreground">{a.phone}</p></div><span className={`h-2 w-2 rounded-full ${state==="Available"?"bg-emerald-500":state==="On delivery"?"bg-cyan-500":"bg-muted-foreground"}`}/></div><p className="mt-3 text-[10px] text-muted-foreground"><MapPin size={11} className="mr-1 inline"/>{a.area}</p><div className="mt-3 flex justify-between text-[10px]"><span className="text-muted-foreground">Active tasks <strong className="ml-1 text-foreground">{a.tasks}</strong></span><span className="text-muted-foreground">Completed <strong className="ml-1 text-foreground">{a.completed}</strong></span></div><Select value={state} onValueChange={v=>setAgentAvailability(current=>({...current,[a.name]:v}))}><SelectTrigger className="mt-3 h-8 bg-background text-[11px]"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Available">Available</SelectItem><SelectItem value="On delivery">On delivery</SelectItem><SelectItem value="Offline">Offline</SelectItem></SelectContent></Select></div>})}</div>
      </section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal dispatch queue" description="Assign and manage ClickClickBuy delivery tasks"/><ShipmentTable availableAgents={agents.filter(a=>a==="Unassigned"||(agentAvailability[a]??agentsSeed.find(item=>item.name===a)?.status)==="Available")} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} onAssign={assignAgent} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal delivery workflow" description="Operational steps represented in this preview"/><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[{n:"01",t:"Ready for dispatch",d:"Packed packages awaiting staff assignment"},{n:"02",t:"Assign agent",d:"Allocate a delivery task to an available team member"},{n:"03",t:"Pickup & handover",d:"Record package collection by the assigned agent"},{n:"04",t:"In transit",d:"Track progress and delivery updates"},{n:"05",t:"Delivery outcome",d:"Capture recipient confirmation or a failed attempt"}].map(s=><div key={s.n} className="rounded-xl bg-muted/30 p-3"><p className="text-[10px] font-semibold text-[#0D62F1]">{s.n}</p><p className="mt-2 text-xs font-semibold">{s.t}</p><p className="mt-1 text-[10px] leading-5 text-muted-foreground">{s.d}</p></div>)}</div></section>
    </>}

    {activeTab==="external"&&<>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[{label:"Courier partners",value:"2",sub:"Sample registry"},{label:"External shipments",value:String(externalRows.length),sub:"Across partner workflows"},{label:"In transit",value:String(externalRows.filter(r=>["In transit","Out for delivery"].includes(r.status)).length),sub:"Partner-reported status (sample)"},{label:"Exceptions",value:String(externalRows.filter(r=>r.status==="Failed").length),sub:"Requires follow-up"}].map(k=><div key={k.label} className="rounded-xl bg-card p-4"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{k.value}</p><p className="mt-1 text-[10px] text-muted-foreground">{k.sub}</p></div>)}</div>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Courier partner registry" description="Provider profiles and declared capabilities · no live credentials or connections"/>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">{partners.map(p=><div key={p.name} className="rounded-xl bg-muted/30 p-4"><div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${p.tone==="violet"?"bg-violet-500/10 text-violet-600":"bg-cyan-500/10 text-cyan-600"}`}><Building2 size={18}/></div><div><p className="text-xs font-semibold">{p.name}</p><p className="mt-1 text-[10px] text-muted-foreground">{p.type}</p></div></div><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{p.state}</span></div><p className="mt-4 text-[10px] text-muted-foreground"><MapPin size={11} className="mr-1 inline"/>{p.coverage}</p><div className="mt-3 flex flex-wrap gap-1.5">{p.capabilities.map(c=><span key={c} className="rounded-md bg-background px-2 py-1 text-[10px] text-muted-foreground">{c}</span>)}</div></div>)}</div>
      </section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Create sample courier booking" description="Demonstrates the handover workflow; does not contact a courier"/>
        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]"><div><label className="mb-1.5 block text-[10px] text-muted-foreground">Shipment awaiting courier</label><Select value={bookingId} onValueChange={setBookingId}><SelectTrigger className="h-10 text-xs"><SelectValue/></SelectTrigger><SelectContent>{rows.filter(r=>r.channel==="Internal"&&["Ready for dispatch","Assigned"].includes(r.status)).map(r=><SelectItem key={r.id} value={r.id}>{r.order} · {r.area}</SelectItem>)}</SelectContent></Select></div><div><label className="mb-1.5 block text-[10px] text-muted-foreground">Courier partner</label><Select value={bookingPartner} onValueChange={setBookingPartner}><SelectTrigger className="h-10 text-xs"><SelectValue/></SelectTrigger><SelectContent>{partners.map(p=><SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>)}</SelectContent></Select></div><button onClick={registerBooking} className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white hover:bg-[#0b55d0]"><Plus size={14}/>Create sample booking</button></div><p className="mt-2 text-[10px] text-muted-foreground">Choose an internal shipment awaiting courier handover. This updates only the local preview; no real booking reference is generated.</p>
      </section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="External shipment queue" description="Partner shipment references, status and tracking history"/><ShipmentTable availableAgents={agents.filter(a=>a==="Unassigned"||(agentAvailability[a]??agentsSeed.find(item=>item.name===a)?.status)==="Available")} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Partner exceptions & reconciliation" description="Operational checks to resolve before considering an external shipment complete"/><div className="mt-4 grid gap-3 md:grid-cols-3">{[{icon:<Clock3 size={16}/>,title:"Stale tracking",detail:"Identify bookings with no recent courier update."},{icon:<AlertTriangle size={16}/>,title:"Delivery exceptions",detail:"Review failed, delayed or disputed partner events."},{icon:<ShieldCheck size={16}/>,title:"Status reconciliation",detail:"Compare partner events with our delivery record before closing."}].map(x=><div key={x.title} className="rounded-xl bg-muted/30 p-3"><div className="flex items-center gap-2 text-amber-600">{x.icon}<p className="text-xs font-semibold text-foreground">{x.title}</p></div><p className="mt-2 text-[10px] leading-5 text-muted-foreground">{x.detail}</p></div>)}</div></section>
    </>}

    {activeTab==="shipments"&&<section className="rounded-2xl bg-card p-4"><SectionHeading title="All shipments" description="Search and review every internal and external delivery"/><ShipmentTable availableAgents={agents.filter(a=>a==="Unassigned"||(agentAvailability[a]??agentsSeed.find(item=>item.name===a)?.status)==="Available")} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>}

    {detail&&<ShipmentDetail shipment={detail} onClose={()=>setDetailId(null)} onAssign={assignAgent} availableAgents={agents.filter(a=>a==="Unassigned"||a===detail.agent||(agentAvailability[a]??agentsSeed.find(item=>item.name===a)?.status)==="Available")} onEvent={addEvent} note={trackingNote} onNote={setTrackingNote} onAddNote={recordTrackingUpdate}/>}
  </div>;
}

function ShipmentTable({rows,onSelect,onAssign,availableAgents=agents,allCount,query,onQuery,statusFilter,onStatusFilter,page,pageCount,pageSize,onPage,onPageSize}:{
  rows:Shipment[];onSelect:(id:string)=>void;onAssign?:(id:string,agent:string)=>void;availableAgents?:string[];allCount?:number;query?:string;onQuery?:(v:string)=>void;statusFilter?:string;onStatusFilter?:(v:string)=>void;page?:number;pageCount?:number;pageSize?:string;onPage?:(v:number)=>void;onPageSize?:(v:string)=>void;
}) {
  return <div className="mt-4">
    {(onQuery||onStatusFilter)&&<div className="mb-4 flex flex-wrap gap-2"><div className="relative min-w-[220px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={query??""} onChange={e=>onQuery?.(e.target.value)} placeholder="Search order, customer, phone, address, tracking..." className="h-10 w-full rounded-lg border border-border/70 bg-background pl-9 pr-3 text-xs outline-none focus:border-[#0D62F1]"/></div><Select value={statusFilter??"All statuses"} onValueChange={v=>onStatusFilter?.(v)}><SelectTrigger className="h-10 w-[170px] text-xs"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="All statuses">All statuses</SelectItem>{statuses.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>}
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-muted/30 text-[10px] uppercase tracking-wide text-muted-foreground"><tr>{["Shipment","Destination","Channel / provider","Assigned to","Status","ETA",""].map(h=><th key={h} className="px-3 py-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-border/60">{rows.map(r=><tr key={r.id} className="transition hover:bg-muted/30"><td className="px-3 py-3"><p className="font-semibold">{r.order}</p><p className="mt-1 text-[10px] text-muted-foreground">{r.packageRef} · {r.tracking}</p></td><td className="px-3 py-3"><p>{r.area}</p><p className="mt-1 text-[10px] text-muted-foreground">{r.customer}</p></td><td className="px-3 py-3"><span className={`rounded-md px-2 py-1 text-[10px] ${r.channel==="Internal"?"bg-cyan-500/10 text-cyan-600":"bg-violet-500/10 text-violet-600"}`}>{r.channel}</span><p className="mt-1 text-[10px] text-muted-foreground">{r.provider}</p></td><td className="px-3 py-3">{r.channel==="Internal"&&onAssign?<Select value={r.agent} onValueChange={v=>onAssign(r.id,v)}><SelectTrigger className="h-8 w-[140px] text-[10px]"><SelectValue/></SelectTrigger><SelectContent>{agents.map(a=><SelectItem key={a} value={a} disabled={a!=="Unassigned"&&a!==r.agent&&!availableAgents.includes(a)}>{a}{a!=="Unassigned"&&a!==r.agent&&!availableAgents.includes(a)?" · unavailable":""}</SelectItem>)}</SelectContent></Select>:<span className="text-muted-foreground">{r.channel==="External"?"Courier partner":"—"}</span>}</td><td className="px-3 py-3"><StatusPill status={r.status}/></td><td className="px-3 py-3 whitespace-nowrap">{r.eta}</td><td className="px-3 py-3"><button onClick={()=>onSelect(r.id)} className="rounded-md border border-border px-2.5 py-1.5 text-[10px] hover:bg-muted">Details</button></td></tr>)}</tbody></table></div>
    {rows.length===0&&<div className="py-10 text-center text-xs text-muted-foreground">No shipments match these filters.</div>}
    {page!==undefined&&<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs"><span className="text-muted-foreground">Showing {allCount?((page-1)*Number(pageSize))+1:0}–{Math.min(page*Number(pageSize??10),allCount??0)} of {allCount??0}</span><div className="flex items-center gap-2"><Select value={pageSize} onValueChange={v=>onPageSize?.(v)}><SelectTrigger className="h-8 w-[82px] text-xs"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="10">10 rows</SelectItem><SelectItem value="25">25 rows</SelectItem><SelectItem value="50">50 rows</SelectItem><SelectItem value="100">100 rows</SelectItem></SelectContent></Select><button disabled={page<=1} onClick={()=>onPage?.(page-1)} className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40">Previous</button><span>Page {page} of {pageCount}</span><button disabled={page>=Number(pageCount)} onClick={()=>onPage?.(page+1)} className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40">Next</button></div></div>}
  </div>;
}

function ShipmentDetail({shipment,onClose,onAssign,availableAgents,onEvent,note,onNote,onAddNote}:{
  shipment:Shipment;onClose:()=>void;onAssign:(id:string,agent:string)=>void;availableAgents:string[];onEvent:(id:string,title:string,detail:string,status?:Status)=>void;note:string;onNote:(v:string)=>void;onAddNote:()=>void;
}) {
  return <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div role="dialog" aria-modal="true" aria-labelledby="shipment-detail-title" className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
    <div className="flex items-start justify-between"><div><p className="text-xs text-muted-foreground">Shipment details · {shipment.channel} delivery</p><h2 id="shipment-detail-title" className="mt-1 text-xl font-semibold">{shipment.order}</h2><p className="mt-1 text-sm text-muted-foreground">{shipment.packageRef} · {shipment.customer} · {shipment.phone}</p></div><button onClick={onClose} aria-label="Close details" className="rounded-lg p-2 hover:bg-muted"><X size={18}/></button></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Delivery address</p><p className="mt-1 text-sm">{shipment.address}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Tracking reference</p><p className="mt-1 break-all text-sm">{shipment.tracking}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Channel / provider</p><p className="mt-1 text-sm">{shipment.channel} · {shipment.provider}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Delivery assignment</p><p className="mt-1 text-sm">{shipment.agent}</p></div></div>
    {shipment.channel==="Internal"&&<div className="mt-4 rounded-xl bg-muted/30 p-3"><label className="mb-2 block text-[10px] text-muted-foreground">Assign internal delivery agent</label><Select value={shipment.agent} onValueChange={v=>onAssign(shipment.id,v)}><SelectTrigger className="h-9 text-xs"><SelectValue/></SelectTrigger><SelectContent>{availableAgents.map(a=><SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent></Select></div>}
    <div className="mt-5"><h3 className="text-sm font-semibold">Shipment event history</h3><div className="mt-3 space-y-3">{shipment.timeline.map((event,i)=><div key={i} className="flex gap-3"><span className="mt-1 h-2 w-2 rounded-full bg-cyan-500"/><div><p className="text-xs font-semibold">{event.title}</p><p className="mt-1 text-xs text-muted-foreground">{event.detail} · {event.time}</p></div></div>)}</div></div>
    {shipment.channel==="External"&&<div className="mt-4 rounded-xl bg-muted/30 p-3"><label className="mb-2 block text-[10px] text-muted-foreground">Add sample partner tracking note</label><div className="flex gap-2"><input value={note} onChange={e=>onNote(e.target.value)} placeholder="e.g. Collected at partner hub" className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-xs"/><button onClick={onAddNote} disabled={!note.trim()} className="rounded-lg bg-[#0D62F1] px-3 text-xs font-medium text-white disabled:opacity-40">Add note</button></div></div>}
    <p className="mt-5 rounded-lg bg-muted/40 p-3 text-[11px] text-muted-foreground">Sample shipment data only. Partner tracking events, GPS positions, ETA calculations and proof-of-delivery evidence are not live integrations. Preview actions reset when the page is refreshed.</p>
    <div className="mt-4 flex flex-wrap justify-between gap-2"><div className="flex gap-2"><button onClick={()=>onEvent(shipment.id,"Marked picked up","Sample pickup confirmation","Picked up")} className="rounded-lg border border-border px-3 py-2 text-[10px]">Mark picked up</button><button onClick={()=>onEvent(shipment.id,"Marked in transit","Sample status update","In transit")} className="rounded-lg border border-border px-3 py-2 text-[10px]">Mark in transit</button></div><button onClick={onClose} className="rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-semibold text-white">Close</button></div>
  </div></div>;
}
