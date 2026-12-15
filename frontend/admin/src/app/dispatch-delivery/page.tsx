"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useStaffSession } from "@/lib/staff-session";
import {
  Activity, AlertTriangle, ArrowUpRight, Bike, Building2,
  Clock3, ExternalLink, MapPin, Package, Search,
  ShieldCheck, Truck, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Channel = "Internal" | "External";
type Status = "Ready for dispatch" | "Assigned" | "Picked up" | "In transit" | "Out for delivery" | "Delivered" | "Failed" | "Cancelled" | "Returned";
type Event = { title: string; detail: string; time: string };
type Shipment = {
  id: string; order: string; packageRef: string; customer: string; phone: string;
  address: string; area: string; tracking: string; channel: Channel; provider: string;
  agent: string; status: Status; eta: string; updated: string; attempts: number; timeline: Event[];
};
type Tab = "overview" | "internal" | "external" | "shipments";
type LiveAgent = {id:string;firstName:string;lastName:string;email:string;status:string;_count:{deliveries:number}};
type AgentInvitation = {id:string;email:string;firstName:string;lastName:string;status:string;expiresAt:string};
type LiveDelivery = { id:string; status:string; channel:string; provider:string|null; externalReference:string|null; assignedDeliveryAgentAccountId:string|null; assignedDeliveryAgent:{id:string;firstName:string;lastName:string}|null; package:{id:string;trackingNumber:string|null;fulfillment:{order:{orderNumber:string;customerName:string|null;customerEmail:string|null;customerPhone:string|null;shippingAddress:unknown}}}; attempts:{id:string;status:string;attemptedAt:string;notes:string|null}[] };


const statuses: Status[] = ["Ready for dispatch","Assigned","Picked up","In transit","Out for delivery","Delivered","Failed","Cancelled","Returned"];
const statusTone: Record<Status,string> = {
  "Ready for dispatch":"bg-blue-500/10 text-blue-600", Assigned:"bg-indigo-500/10 text-indigo-600",
  "Picked up":"bg-violet-500/10 text-violet-600", "In transit":"bg-cyan-500/10 text-cyan-600",
  "Out for delivery":"bg-amber-500/10 text-amber-600", Delivered:"bg-emerald-500/10 text-emerald-600",
  Failed:"bg-rose-500/10 text-rose-600", Cancelled:"bg-muted text-muted-foreground", Returned:"bg-orange-500/10 text-orange-600",
};

function mapLiveDelivery(d:LiveDelivery):Shipment {
  const o=d.package.fulfillment.order;
  const v=o.shippingAddress;
  const address=typeof v==="string"?v:v&&typeof v==="object"?Object.values(v as Record<string,unknown>).filter(x=>typeof x==="string"||typeof x==="number").join(", "):"Address unavailable";
  const labels:Record<string,Status>={PENDING:"Ready for dispatch",ASSIGNED:"Assigned",PICKED_UP:"Picked up",IN_TRANSIT:"In transit",OUT_FOR_DELIVERY:"Out for delivery",DELIVERED:"Delivered",FAILED:"Failed",CANCELLED:"Cancelled",RETURNED:"Returned"};
  return {id:d.id,order:o.orderNumber,packageRef:d.package.id,customer:o.customerName||o.customerEmail||"Customer",phone:o.customerPhone||"",address,area:address,tracking:d.package.trackingNumber||d.externalReference||"—",channel:d.channel==="EXTERNAL"?"External":"Internal",provider:d.provider||(d.channel==="INTERNAL"?"ClickClickBuy delivery":"External courier"),agent:d.assignedDeliveryAgent?d.assignedDeliveryAgent.firstName+" "+d.assignedDeliveryAgent.lastName:"Unassigned",status:labels[d.status]||"Ready for dispatch",eta:"—",updated:"Live",attempts:d.attempts.length,timeline:d.attempts.map(a=>({title:a.status.replaceAll("_"," "),detail:a.notes||"Delivery attempt recorded",time:new Date(a.attemptedAt).toLocaleString()}))};
}

function StatusPill({ status }: { status: Status }) {
  return <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-medium ${statusTone[status]}`}>{status}</span>;
}
function SectionHeading({ title, description, action }: { title:string; description?:string; action?:React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">{title}</h2>{description&&<p className="mt-1 text-xs text-muted-foreground">{description}</p>}</div>{action}</div>;
}

export default function DispatchDeliveryPage() {
  const { request, ready } = useStaffSession();
  const [liveLoading,setLiveLoading] = useState(true);
  const [liveError,setLiveError] = useState("");
  const [rows,setRows] = useState<Shipment[]>([]);
  const [liveAgents,setLiveAgents] = useState<LiveAgent[]>([]);
  const [invitations,setInvitations] = useState<AgentInvitation[]>([]);
  const [inviteFirstName,setInviteFirstName] = useState("");
  const [inviteLastName,setInviteLastName] = useState("");
  const [inviteEmail,setInviteEmail] = useState("");
  const [inviteBusy,setInviteBusy] = useState(false);
  const [saving,setSaving] = useState(false);
  const [activeTab,setActiveTab] = useState<Tab>("overview");
  const [query,setQuery] = useState("");
  const [statusFilter,setStatusFilter] = useState("All statuses");
  const [detailId,setDetailId] = useState<string|null>(null);
  const [page,setPage] = useState(1);
  const [pageSize,setPageSize] = useState("10");
  const [actionFeedback,setActionFeedback] = useState("");
  const [trackingNote,setTrackingNote] = useState("");
  const loadLive = useCallback(async () => {
    setLiveLoading(true); setLiveError("");
    try {
      const pair=await Promise.all([request("/api/v1/deliveries/dispatch?page=1&pageSize=100"),request("/api/v1/deliveries/agents"),request("/api/v1/deliveries/agents/invitations")]);
      const data=await Promise.all(pair.map(r=>r.json()));
      if(!pair[0].ok)throw new Error(data[0].message||"Unable to load deliveries");
      if(!pair[1].ok)throw new Error(data[1].message||"Unable to load delivery agents");
      if(!pair[2].ok)throw new Error(data[2].message||"Unable to load delivery partner invitations");
      const items:LiveDelivery[]=data[0].items||[];setLiveAgents(data[1].agents||[]);setInvitations(data[2].invitations||[]);setRows(items.map(mapLiveDelivery));
    } catch(e) {setLiveError(e instanceof Error?e.message:"Unable to load dispatch data");}
    finally {setLiveLoading(false);}
  },[request]);
  useEffect(()=>{if(ready)void loadLive();},[ready,loadLive]);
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
  const assignAgent = async (id:string,agent:string)=>{
    const staff=liveAgents.find(a=>a.firstName+" "+a.lastName===agent);
    if(!staff){setActionFeedback("Choose an active delivery agent.");return;}
    setSaving(true);
    try {const response=await request("/api/v1/deliveries/"+id+"/assignment",{method:"PATCH",body:JSON.stringify({deliveryAgentAccountId:staff.id})});const payload=await response.json();if(!response.ok)throw new Error(payload.message||"Unable to assign agent");setActionFeedback("Delivery assigned to "+agent+".");await loadLive();}
    catch(e){setActionFeedback(e instanceof Error?e.message:"Unable to assign agent");}finally{setSaving(false);}
  };

  const sendAgentInvitation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(!inviteFirstName.trim()||!inviteLastName.trim()||!inviteEmail.trim())return;
    setInviteBusy(true);
    try {
      const response=await request("/api/v1/deliveries/agents/invitations",{method:"POST",body:JSON.stringify({firstName:inviteFirstName,lastName:inviteLastName,email:inviteEmail})});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.message||"Unable to invite delivery partner");
      setInviteFirstName("");setInviteLastName("");setInviteEmail("");
      setActionFeedback("Invitation sent to "+inviteEmail+".");
      await loadLive();
    } catch(error) {setActionFeedback(error instanceof Error?error.message:"Unable to invite delivery partner");}
    finally {setInviteBusy(false);}
  };
  const revokeAgentInvitation = async (id:string) => {
    setSaving(true);
    try {
      const response=await request("/api/v1/deliveries/agents/invitations/"+id,{method:"DELETE"});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.message||"Unable to revoke invitation");
      setActionFeedback("Delivery partner invitation revoked.");
      await loadLive();
    } catch(error) {setActionFeedback(error instanceof Error?error.message:"Unable to revoke invitation");}
    finally {setSaving(false);}
  };

  const addEvent = async (id:string,_title:string,_detailText:string,status?:Status)=>{
    if(!status)return;const map:Record<Status,string>={"Ready for dispatch":"PENDING",Assigned:"ASSIGNED","Picked up":"PICKED_UP","In transit":"IN_TRANSIT","Out for delivery":"OUT_FOR_DELIVERY",Delivered:"DELIVERED",Failed:"FAILED",Cancelled:"CANCELLED",Returned:"RETURNED"};setSaving(true);
    try{const response=await request("/api/v1/deliveries/"+id+"/status",{method:"PATCH",body:JSON.stringify({status:map[status]})});const payload=await response.json();if(!response.ok)throw new Error(payload.message||"Unable to update delivery");setActionFeedback("Delivery status updated.");await loadLive();}
    catch(e){setActionFeedback(e instanceof Error?e.message:"Unable to update delivery");}finally{setSaving(false);}
  };
  const openTab = (tab:Tab)=>{setActiveTab(tab);setPage(1);setStatusFilter("All statuses");setQuery("");};
  const recordTrackingUpdate = async ()=>{
    const shipment=rows.find(r=>r.id===detailId);if(!shipment||!trackingNote.trim())return;setSaving(true);
    try{const response=await request("/api/v1/deliveries/"+shipment.id+"/tracking",{method:"PATCH",body:JSON.stringify({trackingNumber:shipment.tracking!=="—"?shipment.tracking:trackingNote.trim(),provider:shipment.channel==="Internal"?"Manual courier":shipment.provider,channel:"EXTERNAL",externalReference:trackingNote.trim()})});const payload=await response.json();if(!response.ok)throw new Error(payload.message||"Unable to save tracking");setTrackingNote("");setActionFeedback("Courier tracking details saved.");await loadLive();}
    catch(e){setActionFeedback(e instanceof Error?e.message:"Unable to save tracking");}finally{setSaving(false);}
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
      <span className="rounded-full bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600">Live operational data</span>
    </div>

    {liveError&&<p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-600">{liveError}</p>}
    {liveLoading&&<p className="text-xs text-muted-foreground">Loading live delivery records…</p>}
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
          <div><div className="flex justify-between text-xs"><span className="font-medium">Internal delivery</span><span className="text-muted-foreground">{liveAgents.length} registered agents</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-cyan-500" style={{width:(liveAgents.length?Math.min(100,liveAgents.filter(a=>a._count.deliveries>0).length/liveAgents.length*100):0)+"%"}}/></div><p className="mt-1 text-[10px] text-muted-foreground">{liveAgents.filter(a=>a._count.assignedDeliveries>0).length} with active assignments · {liveAgents.filter(a=>a._count.assignedDeliveries===0).length} without active assignments</p></div>
          <div><div className="flex justify-between text-xs"><span className="font-medium">External couriers</span><span className="text-muted-foreground">2 sample partners</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full w-1/2 rounded-full bg-violet-500"/></div><p className="mt-1 text-[10px] text-muted-foreground">Partner capacity is not connected</p></div>
          <div className="rounded-xl bg-muted/40 p-3"><p className="text-xs font-medium">Channel split</p><div className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted"><div className="w-1/2 bg-cyan-500"/><div className="w-1/2 bg-violet-500"/></div><div className="mt-2 flex justify-between text-[10px] text-muted-foreground"><span>Internal {internalRows.length}</span><span>External {externalRows.length}</span></div></div>
        </div></section>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal delivery snapshot" description="External delivery partners and their workload" action={<button onClick={()=>openTab("internal")} className="text-xs font-medium text-[#0D62F1]">Open workspace <ArrowUpRight size={13} className="ml-1 inline"/></button>}/><div className="mt-4 grid grid-cols-2 gap-3">{[{label:"Agents",value:String(liveAgents.length)},{label:"Assigned tasks",value:String(internalRows.filter(r=>r.agent!=="Unassigned").length)},{label:"Unassigned",value:String(internalRows.filter(r=>r.agent==="Unassigned").length)},{label:"Completed",value:String(internalRows.filter(r=>r.status==="Delivered").length)}].map(x=><div key={x.label} className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">{x.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{x.value}</p></div>)}</div></section>
        <section className="rounded-2xl bg-card p-4"><SectionHeading title="External courier snapshot" description="Partner bookings and tracking exceptions" action={<button onClick={()=>openTab("external")} className="text-xs font-medium text-[#0D62F1]">Open workspace <ArrowUpRight size={13} className="ml-1 inline"/></button>}/><div className="mt-4 grid grid-cols-2 gap-3">{[{label:"Courier providers",value:String(new Set(externalRows.map(r=>r.provider).filter(Boolean)).size)},{label:"External shipments",value:String(externalRows.length)},{label:"Awaiting booking",value:String(externalRows.filter(r=>r.status==="Ready for dispatch").length)},{label:"Partner exceptions",value:String(externalRows.filter(r=>r.status==="Failed").length)}].map(x=><div key={x.label} className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">{x.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{x.value}</p></div>)}</div></section>
      </div>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Needs attention" description="Shipments waiting for action"/><div className="mt-3 grid gap-3 md:grid-cols-2">{rows.filter(r=>r.status==="Failed"||r.status==="Ready for dispatch").map(r=><button key={r.id} onClick={()=>{setDetailId(r.id);}} className="flex items-start gap-3 rounded-xl bg-muted/30 p-3 text-left hover:bg-muted/60"><span className={`mt-1 h-2 w-2 rounded-full ${r.status==="Failed"?"bg-rose-500":"bg-amber-500"}`}/><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{r.order} · {r.status}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.channel} · {r.status==="Failed"?r.timeline[0].detail:"Awaiting dispatch assignment"}</span></span><ArrowUpRight size={14} className="text-muted-foreground"/></button>)}</div></section>
    </>}

    {activeTab==="internal"&&<>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[{label:"Total agents",value:String(liveAgents.length),sub:"Registered delivery agents"},{label:"Available",value:String(liveAgents.filter(a=>["ACTIVE","AVAILABLE"].includes(a.status)).length),sub:"Ready for assignment"},{label:"Active tasks",value:String(internalRows.filter(r=>["Assigned","Picked up","In transit","Out for delivery"].includes(r.status)).length),sub:"Currently in progress"},{label:"Unassigned",value:String(internalRows.filter(r=>r.agent==="Unassigned").length),sub:"Awaiting an agent"}].map(k=><div key={k.label} className="rounded-xl bg-card p-4"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{k.value}</p><p className="mt-1 text-[10px] text-muted-foreground">{k.sub}</p></div>)}
      </div>
      <section className="rounded-2xl bg-card p-4">
        <SectionHeading title="Delivery partner roster" description="External delivery partners and their current assignment workload"/>
        <form onSubmit={sendAgentInvitation} className="mt-4 grid gap-2 rounded-xl bg-muted/30 p-3 sm:grid-cols-4">
          <input aria-label="Partner first name" required value={inviteFirstName} onChange={e=>setInviteFirstName(e.target.value)} placeholder="First name" className="h-9 rounded-md border border-border bg-background px-3 text-xs"/>
          <input aria-label="Partner last name" required value={inviteLastName} onChange={e=>setInviteLastName(e.target.value)} placeholder="Last name" className="h-9 rounded-md border border-border bg-background px-3 text-xs"/>
          <input aria-label="Partner email" required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="Email address" className="h-9 rounded-md border border-border bg-background px-3 text-xs"/>
          <button disabled={inviteBusy} className="h-9 rounded-md bg-[#0D62F1] px-3 text-xs font-medium text-white disabled:opacity-60">{inviteBusy?"Sending invitation…":"Invite delivery partner"}</button>
        </form>
        {invitations.length>0&&<div className="mt-4 overflow-x-auto rounded-xl border border-border/60"><table className="w-full min-w-[520px] text-left text-xs"><thead className="bg-muted/30 text-[10px] uppercase text-muted-foreground"><tr><th className="px-3 py-2">Invitee</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Expires</th><th className="px-3 py-2"></th></tr></thead><tbody className="divide-y divide-border/60">{invitations.map(invite=><tr key={invite.id}><td className="px-3 py-2"><p className="font-medium">{invite.firstName} {invite.lastName}</p><p className="text-[10px] text-muted-foreground">{invite.email}</p></td><td className="px-3 py-2">{invite.status}</td><td className="px-3 py-2">{new Date(invite.expiresAt).toLocaleString()}</td><td className="px-3 py-2 text-right">{invite.status==="PENDING"&&<button disabled={saving} onClick={()=>void revokeAgentInvitation(invite.id)} className="text-[10px] text-rose-600">Revoke</button>}</td></tr>)}</tbody></table></div>}
        <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-4">{liveAgents.map(a=>{const state=a.status;return <div key={a.id} className="rounded-xl bg-muted/30 p-4"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-500/10 text-xs font-semibold text-cyan-700">{a.firstName[0]}{a.lastName[0]}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{a.firstName} {a.lastName}</p><p className="text-[10px] text-muted-foreground">{a.email}</p></div><span className={`h-2 w-2 rounded-full ${["ACTIVE","AVAILABLE"].includes(state)?"bg-emerald-500":"bg-muted-foreground"}`}/></div><p className="mt-3 text-[10px] text-muted-foreground"><MapPin size={11} className="mr-1 inline"/>Registered delivery agent</p><div className="mt-3 flex justify-between text-[10px]"><span className="text-muted-foreground">Assigned deliveries <strong className="ml-1 text-foreground">{a._count.assignedDeliveries}</strong></span><span className="text-muted-foreground">Status <strong className="ml-1 text-foreground">{state}</strong></span></div></div>})}{liveAgents.length===0&&<p className="col-span-full py-8 text-center text-xs text-muted-foreground">No delivery agents are registered yet.</p>}</div>
      </section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal dispatch queue" description="Assign and manage ClickClickBuy delivery tasks"/><ShipmentTable availableAgents={["Unassigned",...liveAgents.filter(a=>["ACTIVE","AVAILABLE"].includes(a.status)).map(a=>a.firstName+" "+a.lastName)]} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} onAssign={assignAgent} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Internal delivery workflow" description="Operational steps represented in this preview"/><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[{n:"01",t:"Ready for dispatch",d:"Packed packages awaiting staff assignment"},{n:"02",t:"Assign agent",d:"Allocate a delivery task to an available team member"},{n:"03",t:"Pickup & handover",d:"Record package collection by the assigned agent"},{n:"04",t:"In transit",d:"Track progress and delivery updates"},{n:"05",t:"Delivery outcome",d:"Capture recipient confirmation or a failed attempt"}].map(s=><div key={s.n} className="rounded-xl bg-muted/30 p-3"><p className="text-[10px] font-semibold text-[#0D62F1]">{s.n}</p><p className="mt-2 text-xs font-semibold">{s.t}</p><p className="mt-1 text-[10px] leading-5 text-muted-foreground">{s.d}</p></div>)}</div></section>
    </>}

    {activeTab==="external"&&<>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[{label:"Courier partners",value:"2",sub:"Sample registry"},{label:"External shipments",value:String(externalRows.length),sub:"Across partner workflows"},{label:"In transit",value:String(externalRows.filter(r=>["In transit","Out for delivery"].includes(r.status)).length),sub:"Partner-reported status (sample)"},{label:"Exceptions",value:String(externalRows.filter(r=>r.status==="Failed").length),sub:"Requires follow-up"}].map(k=><div key={k.label} className="rounded-xl bg-card p-4"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{k.value}</p><p className="mt-1 text-[10px] text-muted-foreground">{k.sub}</p></div>)}</div>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Courier partner registry" description="Courier providers are listed for reference; booking automation is not configured"/>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">{Array.from(new Set(externalRows.map(r=>r.provider).filter(Boolean))).map(provider=><div key={provider} className="rounded-xl bg-muted/30 p-4"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600"><Building2 size={18}/></div><div><p className="text-xs font-semibold">{provider}</p><p className="mt-1 text-[10px] text-muted-foreground">Provider recorded on live delivery records</p></div></div><p className="mt-4 text-[10px] text-muted-foreground"><Package size={11} className="mr-1 inline"/>{externalRows.filter(r=>r.provider===provider).length} external shipments</p></div>)}{externalRows.length===0&&<p className="col-span-full rounded-xl bg-muted/30 p-5 text-center text-xs text-muted-foreground">Courier providers will appear here when an external delivery is recorded.</p>}</div>
      </section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="External shipment queue" description="Live partner shipment references, status and tracking history"/><ShipmentTable availableAgents={liveAgents.filter(a=>a.status==="ACTIVE").map(a=>a.firstName+" "+a.lastName)} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>
      <section className="rounded-2xl bg-card p-4"><SectionHeading title="Partner exceptions & reconciliation" description="Operational checks to resolve before considering an external shipment complete"/><div className="mt-4 grid gap-3 md:grid-cols-3">{[{icon:<Clock3 size={16}/>,title:"Stale tracking",detail:"Identify bookings with no recent courier update."},{icon:<AlertTriangle size={16}/>,title:"Delivery exceptions",detail:"Review failed, delayed or disputed partner events."},{icon:<ShieldCheck size={16}/>,title:"Status reconciliation",detail:"Compare partner events with our delivery record before closing."}].map(x=><div key={x.title} className="rounded-xl bg-muted/30 p-3"><div className="flex items-center gap-2 text-amber-600">{x.icon}<p className="text-xs font-semibold text-foreground">{x.title}</p></div><p className="mt-2 text-[10px] leading-5 text-muted-foreground">{x.detail}</p></div>)}</div></section>
    </>}

    {activeTab==="shipments"&&<section className="rounded-2xl bg-card p-4"><SectionHeading title="All shipments" description="Search and review every internal and external delivery"/><ShipmentTable availableAgents={["Unassigned",...liveAgents.filter(a=>a.status==="ACTIVE").map(a=>a.firstName+" "+a.lastName)]} rows={pageRows} allCount={visibleRows.length} query={query} onQuery={v=>{setQuery(v);setPage(1);}} statusFilter={statusFilter} onStatusFilter={v=>{setStatusFilter(v);setPage(1);}} onSelect={id=>{setDetailId(id);}} page={page} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={v=>{setPageSize(v);setPage(1);}}/></section>}

    {detail&&<ShipmentDetail shipment={detail} onClose={()=>setDetailId(null)} onAssign={assignAgent} availableAgents={["Unassigned",...liveAgents.filter(a=>["ACTIVE","AVAILABLE"].includes(a.status)||a.firstName+" "+a.lastName===detail.agent).map(a=>a.firstName+" "+a.lastName)]} onEvent={addEvent} note={trackingNote} onNote={setTrackingNote} onAddNote={recordTrackingUpdate} saving={saving}/>}
  </div>;
}

function ShipmentTable({rows,onSelect,onAssign,availableAgents=[],allCount,query,onQuery,statusFilter,onStatusFilter,page,pageCount,pageSize,onPage,onPageSize}:{
  rows:Shipment[];onSelect:(id:string)=>void;onAssign?:(id:string,agent:string)=>void;availableAgents?:string[];allCount?:number;query?:string;onQuery?:(v:string)=>void;statusFilter?:string;onStatusFilter?:(v:string)=>void;page?:number;pageCount?:number;pageSize?:string;onPage?:(v:number)=>void;onPageSize?:(v:string)=>void;
}) {
  return <div className="mt-4">
    {(onQuery||onStatusFilter)&&<div className="mb-4 flex flex-wrap gap-2"><div className="relative min-w-[220px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={query??""} onChange={e=>onQuery?.(e.target.value)} placeholder="Search order, customer, phone, address, tracking..." className="h-10 w-full rounded-lg border border-border/70 bg-background pl-9 pr-3 text-xs outline-none focus:border-[#0D62F1]"/></div><Select value={statusFilter??"All statuses"} onValueChange={v=>onStatusFilter?.(v)}><SelectTrigger className="h-10 w-[170px] text-xs"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="All statuses">All statuses</SelectItem>{statuses.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>}
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-muted/30 text-[10px] uppercase tracking-wide text-muted-foreground"><tr>{["Shipment","Destination","Channel / provider","Assigned to","Status","ETA",""].map(h=><th key={h} className="px-3 py-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-border/60">{rows.map(r=><tr key={r.id} className="transition hover:bg-muted/30"><td className="px-3 py-3"><p className="font-semibold">{r.order}</p><p className="mt-1 text-[10px] text-muted-foreground">{r.packageRef} · {r.tracking}</p></td><td className="px-3 py-3"><p>{r.area}</p><p className="mt-1 text-[10px] text-muted-foreground">{r.customer}</p></td><td className="px-3 py-3"><span className={`rounded-md px-2 py-1 text-[10px] ${r.channel==="Internal"?"bg-cyan-500/10 text-cyan-600":"bg-violet-500/10 text-violet-600"}`}>{r.channel}</span><p className="mt-1 text-[10px] text-muted-foreground">{r.provider}</p></td><td className="px-3 py-3">{r.channel==="Internal"&&onAssign?<Select value={r.agent} onValueChange={v=>onAssign(r.id,v)}><SelectTrigger className="h-8 w-[140px] text-[10px]"><SelectValue/></SelectTrigger><SelectContent>{Array.from(new Set([r.agent,...availableAgents])).map(a=><SelectItem key={a} value={a} disabled={a==="Unassigned"}>{a}</SelectItem>)}</SelectContent></Select>:<span className="text-muted-foreground">{r.channel==="External"?"Courier partner":"—"}</span>}</td><td className="px-3 py-3"><StatusPill status={r.status}/></td><td className="px-3 py-3 whitespace-nowrap">{r.eta}</td><td className="px-3 py-3"><button onClick={()=>onSelect(r.id)} className="rounded-md border border-border px-2.5 py-1.5 text-[10px] hover:bg-muted">Details</button></td></tr>)}</tbody></table></div>
    {rows.length===0&&<div className="py-10 text-center text-xs text-muted-foreground">No shipments match these filters.</div>}
    {page!==undefined&&<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs"><span className="text-muted-foreground">Showing {allCount?((page-1)*Number(pageSize))+1:0}–{Math.min(page*Number(pageSize??10),allCount??0)} of {allCount??0}</span><div className="flex items-center gap-2"><Select value={pageSize} onValueChange={v=>onPageSize?.(v)}><SelectTrigger className="h-8 w-[82px] text-xs"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="10">10 rows</SelectItem><SelectItem value="25">25 rows</SelectItem><SelectItem value="50">50 rows</SelectItem><SelectItem value="100">100 rows</SelectItem></SelectContent></Select><button disabled={page<=1} onClick={()=>onPage?.(page-1)} className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40">Previous</button><span>Page {page} of {pageCount}</span><button disabled={page>=Number(pageCount)} onClick={()=>onPage?.(page+1)} className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40">Next</button></div></div>}
  </div>;
}

function ShipmentDetail({shipment,onClose,onAssign,availableAgents,onEvent,note,onNote,onAddNote,saving}:{
  shipment:Shipment;onClose:()=>void;onAssign:(id:string,agent:string)=>void;availableAgents:string[];onEvent:(id:string,title:string,detail:string,status?:Status)=>void;note:string;onNote:(v:string)=>void;onAddNote:()=>void;saving:boolean;
}) {
  return <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div role="dialog" aria-modal="true" aria-labelledby="shipment-detail-title" className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
    <div className="flex items-start justify-between"><div><p className="text-xs text-muted-foreground">Shipment details · {shipment.channel} delivery</p><h2 id="shipment-detail-title" className="mt-1 text-xl font-semibold">{shipment.order}</h2><p className="mt-1 text-sm text-muted-foreground">{shipment.packageRef} · {shipment.customer} · {shipment.phone}</p></div><button onClick={onClose} aria-label="Close details" className="rounded-lg p-2 hover:bg-muted"><X size={18}/></button></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Delivery address</p><p className="mt-1 text-sm">{shipment.address}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Tracking reference</p><p className="mt-1 break-all text-sm">{shipment.tracking}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Channel / provider</p><p className="mt-1 text-sm">{shipment.channel} · {shipment.provider}</p></div><div className="rounded-xl bg-muted/40 p-3"><p className="text-[10px] text-muted-foreground">Delivery assignment</p><p className="mt-1 text-sm">{shipment.agent}</p></div></div>
    {shipment.channel==="Internal"&&<div className="mt-4 rounded-xl bg-muted/30 p-3"><label className="mb-2 block text-[10px] text-muted-foreground">Assign internal delivery agent</label><Select value={shipment.agent} onValueChange={v=>onAssign(shipment.id,v)}><SelectTrigger className="h-9 text-xs"><SelectValue/></SelectTrigger><SelectContent>{Array.from(new Set([shipment.agent,...availableAgents])).map(a=><SelectItem key={a} value={a} disabled={a==="Unassigned"}>{a}</SelectItem>)}</SelectContent></Select></div>}
    <div className="mt-5"><h3 className="text-sm font-semibold">Shipment event history</h3><div className="mt-3 space-y-3">{shipment.timeline.map((event,i)=><div key={i} className="flex gap-3"><span className="mt-1 h-2 w-2 rounded-full bg-cyan-500"/><div><p className="text-xs font-semibold">{event.title}</p><p className="mt-1 text-xs text-muted-foreground">{event.detail} · {event.time}</p></div></div>)}</div></div>
    {!["Delivered","Failed","Cancelled","Returned"].includes(shipment.status)&&<div className="mt-4 rounded-xl bg-muted/30 p-3"><label className="mb-2 block text-[10px] text-muted-foreground">{shipment.channel==="Internal"?"Hand over to external courier · tracking reference":"Save courier tracking reference"}</label><div className="flex gap-2"><input value={note} onChange={e=>onNote(e.target.value)} placeholder="Enter courier tracking or booking reference" className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-xs"/><button onClick={onAddNote} disabled={!note.trim()||saving} className="rounded-lg bg-[#0D62F1] px-3 text-xs font-medium text-white disabled:opacity-40">{shipment.channel==="Internal"?"Save & hand over":"Save reference"}</button></div></div>}
    <p className="mt-5 rounded-lg bg-muted/40 p-3 text-[11px] text-muted-foreground">Delivery records and status changes are persisted by the backend. GPS positions, ETA calculations and courier-provider automation require connected integrations.</p>
    <div className="mt-4 flex flex-wrap justify-between gap-2"><div className="flex flex-wrap gap-2">{shipment.channel==="Internal"&&shipment.status==="Assigned"&&<button disabled={saving} onClick={()=>onEvent(shipment.id,"Marked picked up","Package collected by delivery agent","Picked up")} className="rounded-lg border border-border px-3 py-2 text-[10px] disabled:opacity-40">Mark picked up</button>}{shipment.channel==="Internal"&&shipment.status==="Picked up"&&<button disabled={saving} onClick={()=>onEvent(shipment.id,"Marked in transit","Delivery agent started the route","In transit")} className="rounded-lg border border-border px-3 py-2 text-[10px] disabled:opacity-40">Mark in transit</button>}{shipment.channel==="Internal"&&shipment.status==="In transit"&&<button disabled={saving} onClick={()=>onEvent(shipment.id,"Out for delivery","Delivery is on its final route","Out for delivery")} className="rounded-lg border border-border px-3 py-2 text-[10px] disabled:opacity-40">Out for delivery</button>}{shipment.channel==="Internal"&&(shipment.status==="In transit"||shipment.status==="Out for delivery")&&<button disabled={saving} onClick={()=>onEvent(shipment.id,"Delivery failed","Delivery attempt failed","Failed")} className="rounded-lg border border-rose-500/30 px-3 py-2 text-[10px] text-rose-600 disabled:opacity-40">Record failed delivery</button>}{shipment.channel==="Internal"&&shipment.status==="Out for delivery"&&<button disabled={saving} onClick={()=>onEvent(shipment.id,"Delivered","Delivery completed","Delivered")} className="rounded-lg border border-border px-3 py-2 text-[10px] disabled:opacity-40">Mark delivered</button>}</div><button onClick={onClose} className="rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-semibold text-white">Close</button></div>
  </div></div>;
}
