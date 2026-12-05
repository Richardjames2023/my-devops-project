"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowRight, CalendarDays, CheckCircle2, ClipboardCheck,
  ClipboardList, Download, Eye, Filter, Package, Search, ShieldCheck,
  X, XCircle,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type InspectionStatus = "PASSED" | "FAILED" | "PARTIAL" | "PENDING";
type InspectionType = "INCOMING" | "QUALITY" | "DAMAGE";
type Inspection = {
  id: string; reference: string; receipt: string; purchaseOrder: string;
  supplier: string; item: string; sku: string; warehouse: string;
  received: number; inspected: number; accepted: number; rejected: number;
  inspector: string; date: string; time: string; type: InspectionType;
  status: InspectionStatus; reason: string;
};

const INITIAL_INSPECTIONS: Inspection[] = [
  {id:"ins-0861-1",reference:"INS-2026-0428",receipt:"GRN-2026-0861",purchaseOrder:"PO-2026-1048",supplier:"TechSource Distributors",item:"Wireless headphones",sku:"TS-WH-204",warehouse:"Lagos Main Warehouse",received:24,inspected:24,accepted:23,rejected:1,inspector:"Amina Yusuf",date:"05 Dec 2026",time:"11:16",type:"INCOMING",status:"PARTIAL",reason:"One unit has a cracked headband."},
  {id:"ins-0860-1",reference:"INS-2026-0427",receipt:"GRN-2026-0860",purchaseOrder:"PO-2026-1052",supplier:"Nova Mobile Supplies",item:"Bluetooth speakers",sku:"NM-BS-110",warehouse:"Lagos Main Warehouse",received:32,inspected:0,accepted:0,rejected:0,inspector:"—",date:"05 Dec 2026",time:"—",type:"INCOMING",status:"PENDING",reason:""},
  {id:"ins-0859-1",reference:"INS-2026-0426",receipt:"GRN-2026-0859",purchaseOrder:"PO-2026-1043",supplier:"PrimeTech Imports",item:"Wireless keyboards",sku:"PT-KB-088",warehouse:"Lagos Main Warehouse",received:32,inspected:32,accepted:32,rejected:0,inspector:"Daniel Okafor",date:"04 Dec 2026",time:"16:52",type:"QUALITY",status:"PASSED",reason:"All units passed functional and visual checks."},
  {id:"ins-0858-1",reference:"INS-2026-0425",receipt:"GRN-2026-0858",purchaseOrder:"PO-2026-1038",supplier:"TechSource Distributors",item:"USB-C charging cables",sku:"TS-CC-330",warehouse:"Abuja Distribution Centre",received:60,inspected:60,accepted:58,rejected:2,inspector:"Ibrahim Musa",date:"04 Dec 2026",time:"14:42",type:"DAMAGE",status:"PARTIAL",reason:"Two units have damaged connectors."},
  {id:"ins-0857-1",reference:"INS-2026-0424",receipt:"GRN-2026-0857",purchaseOrder:"PO-2026-1035",supplier:"Digital Depot",item:"Phone cases",sku:"DD-PC-014",warehouse:"Abuja Distribution Centre",received:18,inspected:18,accepted:0,rejected:18,inspector:"Chika Okafor",date:"04 Dec 2026",time:"12:04",type:"QUALITY",status:"FAILED",reason:"Incorrect model supplied; does not match the purchase order."},
  {id:"ins-0856-1",reference:"INS-2026-0423",receipt:"GRN-2026-0856",purchaseOrder:"PO-2026-1032",supplier:"GadgetHub Wholesale",item:"Screen protectors",sku:"GH-SP-052",warehouse:"Lagos Main Warehouse",received:27,inspected:0,accepted:0,rejected:0,inspector:"—",date:"04 Dec 2026",time:"—",type:"INCOMING",status:"PENDING",reason:""},
  {id:"ins-0855-1",reference:"INS-2026-0422",receipt:"GRN-2026-0855",purchaseOrder:"PO-2026-1029",supplier:"Nova Mobile Supplies",item:"Power banks",sku:"NM-PB-600",warehouse:"Lagos Main Warehouse",received:48,inspected:48,accepted:48,rejected:0,inspector:"Amina Yusuf",date:"03 Dec 2026",time:"15:58",type:"QUALITY",status:"PASSED",reason:"Capacity and charging tests passed."},
];

const STATUS: Record<InspectionStatus,{label:string;className:string}> = {
  PASSED:{label:"Passed",className:"bg-emerald-500/10 text-emerald-400"},
  FAILED:{label:"Failed",className:"bg-rose-500/10 text-rose-400"},
  PARTIAL:{label:"Partially accepted",className:"bg-amber-500/10 text-amber-400"},
  PENDING:{label:"Pending",className:"bg-sky-500/10 text-sky-400"},
};

const WAREHOUSES=["Lagos Main Warehouse","Abuja Distribution Centre"];
const parseDate=(value:string)=>{const [d,m,y]=value.split(" ");return new Date(Number(y),["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].indexOf(m),Number(d));};

function Metric({label,value,detail,icon:Icon,tone="blue"}:{label:string;value:string;detail:string;icon:typeof Package;tone?:string}){
  return <div className="rounded-xl bg-card p-4 shadow-sm"><div className="flex items-center justify-between text-muted-foreground"><span className="text-xs">{label}</span><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone==="green"?"bg-emerald-500/10 text-emerald-400":tone==="red"?"bg-rose-500/10 text-rose-400":tone==="orange"?"bg-[#FD6800]/10 text-[#FD6800]":"bg-[#0D62F1]/10 text-[#4D91FF]"}`}><Icon size={16}/></span></div><div className="mt-3 text-2xl font-semibold tracking-tight">{value}</div><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p></div>;
}

export default function GoodsInspectionPage(){
  const [records,setRecords]=useState(INITIAL_INSPECTIONS);
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("all");
  const [warehouse,setWarehouse]=useState("all");
  const [type,setType]=useState("all");
  const [period,setPeriod]=useState("all");
  const [fromDate,setFromDate]=useState<Date|undefined>();
  const [toDate,setToDate]=useState<Date|undefined>();
  const [selected,setSelected]=useState<Inspection|null>(null);
  const [inspectTarget,setInspectTarget]=useState<Inspection|null>(null);
  const [inspected,setInspected]=useState("");
  const [accepted,setAccepted]=useState("");
  const [rejected,setRejected]=useState("0");
  const [reason,setReason]=useState("");
  const [formError,setFormError]=useState("");

  const filtered=useMemo(()=>records.filter(r=>
    (status==="all"||r.status===status)&&
    (warehouse==="all"||r.warehouse===warehouse)&&
    (type==="all"||r.type===type)&&
    (!search.trim()||[r.reference,r.receipt,r.purchaseOrder,r.supplier,r.item,r.sku,r.inspector].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())))&&
    (period==="all"||(period==="pending"?r.status==="PENDING":period==="exceptions"&&(r.status==="FAILED"||r.status==="PARTIAL")))&&
    (!fromDate||parseDate(r.date)>=new Date(fromDate.getFullYear(),fromDate.getMonth(),fromDate.getDate()))&&
    (!toDate||parseDate(r.date)<=new Date(toDate.getFullYear(),toDate.getMonth(),toDate.getDate(),23,59,59))
  ),[records,status,warehouse,type,search,period,fromDate,toDate]);

  const pending=records.filter(r=>r.status==="PENDING").length;
  const passed=records.filter(r=>r.status==="PASSED").length;
  const failed=records.filter(r=>r.status==="FAILED").length;
  const totalInspected=records.reduce((n,r)=>n+r.inspected,0);
  const rejectedUnits=records.reduce((n,r)=>n+r.rejected,0);
  const statusCounts=[{label:"Passed",value:passed,color:"#269B78"},{label:"Failed",value:failed,color:"#EF6464"},{label:"Partially accepted",value:records.filter(r=>r.status==="PARTIAL").length,color:"#F59E0B"},{label:"Pending",value:pending,color:"#64748b"}];
  const statusTotal=statusCounts.reduce((n,x)=>n+x.value,0);
  let offset=0;
  const gradient=statusCounts.map(x=>{const start=offset;offset+=statusTotal?x.value/statusTotal*100:0;return `${x.color} ${start}% ${offset}%`;}).join(", ");
  const trend=["29 Nov","30 Nov","01 Dec","02 Dec","03 Dec","04 Dec","05 Dec"].map(day=>{const rows=records.filter(r=>r.date.slice(0,6)===day.slice(0,6));return {day,passed:rows.reduce((n,r)=>n+r.accepted,0),rejected:rows.reduce((n,r)=>n+r.rejected,0)};});
  const maxTrend=Math.max(1,...trend.map(x=>x.passed+x.rejected));

  const openInspection=(r:Inspection)=>{setInspectTarget(r);setInspected(String(r.received-r.inspected));setAccepted(String(r.received-r.inspected));setRejected("0");setReason("");setFormError("");};
  const submitInspection=()=>{
    if(!inspectTarget)return;
    const i=Number(inspected),a=Number(accepted),rej=Number(rejected),remaining=inspectTarget.received-inspectTarget.inspected;
    if(!Number.isInteger(i)||i<1||i>remaining){setFormError(`Enter a whole number between 1 and ${remaining} for units inspected.`);return;}
    if(!Number.isInteger(a)||!Number.isInteger(rej)||a<0||rej<0||a+rej!==i){setFormError("Accepted and rejected quantities must be whole numbers and add up to the units inspected.");return;}
    if(rej>0&&reason.trim().length<5){setFormError("Please provide a quality or damage reason (at least 5 characters).");return;}
    const nextInspected=inspectTarget.inspected+i,nextAccepted=inspectTarget.accepted+a,nextRejected=inspectTarget.rejected+rej;
    const nextStatus:InspectionStatus=nextInspected<inspectTarget.received?"PENDING":nextRejected===0?"PASSED":nextAccepted===0?"FAILED":"PARTIAL";
    setRecords(prev=>prev.map(r=>r.id===inspectTarget.id?{...r,inspected:nextInspected,accepted:nextAccepted,rejected:nextRejected,inspector:"Current staff",date:"05 Dec 2026",time:new Date().toLocaleTimeString("en",{hour:"2-digit",minute:"2-digit"}),status:nextStatus,reason:[r.reason,reason.trim()].filter(Boolean).join(" · ")}:r));
    setInspectTarget(null);setFormError("");
  };

  const exportCsv=()=>{const rows=[["Inspection","Receipt","Purchase order","Supplier","Item","Warehouse","Received","Inspected","Accepted","Rejected","Inspector","Date","Status","Reason"],...filtered.map(r=>[r.reference,r.receipt,r.purchaseOrder,r.supplier,r.item,r.warehouse,String(r.received),String(r.inspected),String(r.accepted),String(r.rejected),r.inspector,r.date,STATUS[r.status].label,r.reason])];const csv=rows.map(row=>row.map(v=>`"${v.replace(/"/g,'""')}"`).join(",")).join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="clickclickbuy-goods-inspections.csv";a.click();URL.revokeObjectURL(url);};

  return <div className="w-full min-w-0 space-y-5 pb-8">
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Inventory <span>/</span><span className="text-foreground">Goods inspection</span></div><h1 className="text-2xl font-semibold tracking-tight">Goods inspection</h1><p className="mt-1 text-sm text-muted-foreground">Inspect incoming deliveries, record quality outcomes and track rejected goods.</p></div>
      <div className="flex items-center gap-2"><button onClick={exportCsv} className="inline-flex h-10 items-center gap-2 rounded-lg bg-card px-3 text-sm transition-colors hover:bg-accent"><Download size={15}/> Export</button><button onClick={()=>{const next=records.find(r=>r.status==="PENDING");if(next)openInspection(next);}} disabled={!pending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0b55d2] disabled:cursor-not-allowed disabled:opacity-50"><ClipboardCheck size={15}/> New inspection</button></div>
    </div>

    <section className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
      <Metric label="Total inspections" value={String(records.length)} detail="Inspection records in this preview" icon={ClipboardList}/>
      <Metric label="Passed" value={String(passed)} detail="All inspected units accepted" icon={CheckCircle2} tone="green"/>
      <Metric label="Failed" value={String(failed)} detail="Requires supplier or quality follow-up" icon={XCircle} tone="red"/>
      <Metric label="Awaiting inspection" value={String(pending)} detail="Receipt lines not yet inspected" icon={Activity} tone="orange"/>
    </section>

    <section className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.85fr)]">
      <div className="min-w-0 rounded-xl bg-card p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">Inspection trend</h2><p className="mt-1 text-xs text-muted-foreground">Accepted and rejected units across recent inspections</p></div><span className="rounded-lg bg-muted px-3 py-1.5 text-[11px] text-muted-foreground">Recent activity</span></div>
        <div className="flex h-44 min-w-0 items-end gap-2 overflow-x-auto border-b border-border/40 px-1 pb-2 sm:gap-4">{trend.map(d=><div key={d.day} className="flex h-full min-w-[34px] flex-1 flex-col justify-end gap-2"><div className="flex h-[140px] items-end justify-center gap-1"><div title={`${d.passed} accepted`} className="w-3 rounded-t-sm bg-emerald-500 transition-all" style={{height:`${d.passed/maxTrend*100}%`,minHeight:d.passed?3:0}}/><div title={`${d.rejected} rejected`} className="w-3 rounded-t-sm bg-[#FD6800] transition-all" style={{height:`${d.rejected/maxTrend*100}%`,minHeight:d.rejected?3:0}}/></div><span className="text-center text-[9px] text-muted-foreground">{d.day}</span></div>)}</div>
        <div className="mt-3 flex flex-wrap gap-4 text-[10px] text-muted-foreground"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500"/>Accepted</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#FD6800]"/>Rejected</span></div>
      </div>
      <div className="min-w-0 rounded-xl bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Inspection summary</h2><p className="mt-1 text-xs text-muted-foreground">Current inspection breakdown</p></div><ShieldCheck size={17} className="text-muted-foreground"/></div>
        <div className="mt-5 flex min-w-0 flex-col items-center gap-5 sm:flex-row sm:justify-between">
          <div className="relative h-32 w-32 shrink-0 rounded-full" style={{background:statusTotal?`conic-gradient(${gradient})`:"conic-gradient(#64748b 0 100%)"}}><div className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-card"><strong className="text-2xl">{statusTotal}</strong><span className="text-[10px] text-muted-foreground">Inspections</span></div></div>
          <div className="grid w-full min-w-0 grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-1">{statusCounts.map(x=><div key={x.label} className="flex min-w-0 items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-2 text-muted-foreground"><i className="h-2 w-2 shrink-0 rounded-full" style={{background:x.color}}/><span className="truncate">{x.label}</span></span><strong>{x.value}</strong></div>)}</div>
        </div>
        <div className="mt-5 rounded-lg bg-muted/60 p-3"><div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Rejected units</span><strong className="text-[#FD6800]">{rejectedUnits.toLocaleString()} units</strong></div><p className="mt-1 text-[10px] text-muted-foreground">Kept out of available stock pending disposition.</p></div>
      </div>
    </section>

    <section className="min-w-0 rounded-xl bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="text-sm font-semibold">Inspection register</h2><p className="mt-1 text-xs text-muted-foreground">Incoming items, quality checks and inspection outcomes</p></div><span className="text-xs text-muted-foreground">{filtered.length} of {records.length} inspections · {totalInspected.toLocaleString()} units inspected</span></div>
      <div className="grid min-w-0 gap-2 border-y border-border/40 p-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-[minmax(220px,1fr)_repeat(4,minmax(130px,150px))_repeat(2,minmax(135px,150px))_auto]">
        <div className="relative min-w-0"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search inspection, receipt, PO, supplier or item..." className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-[#0D62F1]/40"/></div>
        <Select value={status} onValueChange={setStatus}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs"><Filter size={14} className="mr-1 text-muted-foreground"/><SelectValue placeholder="All statuses"/></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="PENDING">Pending</SelectItem><SelectItem value="PASSED">Passed</SelectItem><SelectItem value="PARTIAL">Partially accepted</SelectItem><SelectItem value="FAILED">Failed</SelectItem></SelectContent></Select>
        <Select value={type} onValueChange={setType}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs"><SelectValue placeholder="All inspection types"/></SelectTrigger><SelectContent><SelectItem value="all">All inspection types</SelectItem><SelectItem value="INCOMING">Incoming</SelectItem><SelectItem value="QUALITY">Quality check</SelectItem><SelectItem value="DAMAGE">Damage check</SelectItem></SelectContent></Select>
        <Select value={warehouse} onValueChange={setWarehouse}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs"><SelectValue placeholder="All warehouses"/></SelectTrigger><SelectContent><SelectItem value="all">All warehouses</SelectItem>{WAREHOUSES.map(w=><SelectItem key={w} value={w}>{w}</SelectItem>)}</SelectContent></Select>
        <Select value={period} onValueChange={setPeriod}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs"><CalendarDays size={14} className="mr-1 text-muted-foreground"/><SelectValue placeholder="All records"/></SelectTrigger><SelectContent><SelectItem value="all">All records</SelectItem><SelectItem value="pending">Awaiting inspection</SelectItem><SelectItem value="exceptions">Exceptions</SelectItem></SelectContent></Select>
        <Popover><PopoverTrigger asChild><button type="button" aria-label="From date" className="inline-flex h-10 min-w-0 items-center gap-2 rounded-lg bg-muted/60 px-3 text-left text-xs text-muted-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-[#0D62F1]/40"><CalendarDays size={14} className="shrink-0"/><span className="truncate">{fromDate?fromDate.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"From date"}</span></button></PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="single" selected={fromDate} onSelect={setFromDate} initialFocus/></PopoverContent></Popover>
        <Popover><PopoverTrigger asChild><button type="button" aria-label="To date" className="inline-flex h-10 min-w-0 items-center gap-2 rounded-lg bg-muted/60 px-3 text-left text-xs text-muted-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-[#0D62F1]/40"><CalendarDays size={14} className="shrink-0"/><span className="truncate">{toDate?toDate.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"To date"}</span></button></PopoverTrigger><PopoverContent align="end" className="w-auto p-0"><Calendar mode="single" selected={toDate} onSelect={setToDate} initialFocus/></PopoverContent></Popover>
        <button onClick={()=>{setSearch("");setStatus("all");setType("all");setWarehouse("all");setPeriod("all");setFromDate(undefined);setToDate(undefined);}} className="h-10 rounded-lg px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">Reset filters</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left"><thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground"><th className="px-4 py-3 font-medium">Inspection / date</th><th className="px-4 py-3 font-medium">Item / SKU</th><th className="px-4 py-3 font-medium">Supplier / receipt</th><th className="px-4 py-3 font-medium">Warehouse</th><th className="px-4 py-3 text-right font-medium">Received</th><th className="px-4 py-3 text-right font-medium">Accepted / rejected</th><th className="px-4 py-3 font-medium">Inspector</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3"/></tr></thead>
        <tbody>{filtered.map(r=><tr key={r.id} className="border-t border-border/30 transition-colors hover:bg-muted/30"><td className="px-4 py-3"><button onClick={()=>setSelected(r)} className="text-left"><span className="block text-xs font-semibold text-[#4D91FF] hover:underline">{r.reference}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.date}{r.time!=="—"?` · ${r.time}`:""}</span></button></td><td className="px-4 py-3"><span className="block text-xs font-medium">{r.item}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.sku}</span></td><td className="px-4 py-3"><span className="block max-w-[190px] truncate text-xs">{r.supplier}</span><Link href="/inventory/receipts" className="mt-1 inline-block text-[10px] text-muted-foreground hover:text-[#4D91FF]">{r.receipt}</Link><Link href={`/purchasing/orders/${r.purchaseOrder.replace("PO-2026-","po-")}`} className="ml-2 inline-block text-[10px] text-muted-foreground hover:text-[#4D91FF]">{r.purchaseOrder}</Link></td><td className="px-4 py-3 text-xs text-muted-foreground">{r.warehouse}</td><td className="px-4 py-3 text-right text-xs font-semibold tabular-nums">{r.received}</td><td className="px-4 py-3 text-right"><span className="text-xs font-semibold text-emerald-400">{r.accepted}</span><span className="text-xs text-muted-foreground"> / </span><span className="text-xs font-semibold text-[#FD6800]">{r.rejected}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.inspected} inspected</span></td><td className="px-4 py-3 text-xs text-muted-foreground">{r.inspector}</td><td className="px-4 py-3"><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-medium ${STATUS[r.status].className}`}>{STATUS[r.status].label}</span></td><td className="px-4 py-3 text-right"><div className="flex items-center justify-end gap-1"><button onClick={()=>setSelected(r)} aria-label={`View ${r.reference}`} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"><Eye size={15}/></button>{r.status==="PENDING"&&<button onClick={()=>openInspection(r)} className="rounded-md p-2 text-[#4D91FF] hover:bg-[#0D62F1]/10" aria-label={`Inspect ${r.item}`}><ArrowRight size={15}/></button>}</div></td></tr>)}</tbody></table>
        {filtered.length===0&&<div className="px-4 py-12 text-center"><Package size={24} className="mx-auto text-muted-foreground"/><p className="mt-3 text-sm font-medium">No inspections found</p><p className="mt-1 text-xs text-muted-foreground">Try changing your search or filters.</p></div>}</div>
      <div className="border-t border-border/40 px-4 py-3 text-[11px] text-muted-foreground">Showing {filtered.length} inspection records</div>
    </section>

    {inspectTarget&&<div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setInspectTarget(null)}}><div role="dialog" aria-modal="true" aria-labelledby="inspection-form-title" className="my-6 w-full max-w-2xl overflow-hidden rounded-2xl border border-border/50 bg-background shadow-2xl"><div className="flex items-start justify-between border-b border-border/50 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-[#4D91FF]">New quality inspection · local preview</p><h2 id="inspection-form-title" className="mt-1 text-lg font-semibold">{inspectTarget.item}</h2><p className="mt-1 text-xs text-muted-foreground">{inspectTarget.receipt} · {inspectTarget.purchaseOrder}</p></div><button onClick={()=>setInspectTarget(null)} aria-label="Close" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={17}/></button></div>
      <div className="space-y-4 p-5"><div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-3"><div><p className="text-[10px] text-muted-foreground">Delivered</p><p className="mt-1 text-lg font-semibold">{inspectTarget.received}</p></div><div><p className="text-[10px] text-muted-foreground">Previously inspected</p><p className="mt-1 text-lg font-semibold">{inspectTarget.inspected}</p></div><div><p className="text-[10px] text-muted-foreground">Remaining</p><p className="mt-1 text-lg font-semibold text-[#4D91FF]">{inspectTarget.received-inspectTarget.inspected}</p></div></div>
        <div className="grid gap-4 sm:grid-cols-3"><label className="space-y-1.5 text-xs"><span className="font-medium">Units inspected</span><input type="number" min="1" max={inspectTarget.received-inspectTarget.inspected} step="1" value={inspected} onChange={e=>{setInspected(e.target.value);const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0){setAccepted(String(n-Number(rejected)));}}} className="h-10 w-full rounded-lg border border-border bg-muted/50 px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/40"/></label><label className="space-y-1.5 text-xs"><span className="font-medium">Accepted quantity</span><input type="number" min="0" step="1" value={accepted} onChange={e=>setAccepted(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-muted/50 px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/40"/></label><label className="space-y-1.5 text-xs"><span className="font-medium">Rejected quantity</span><input type="number" min="0" step="1" value={rejected} onChange={e=>setRejected(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-muted/50 px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/40"/></label></div>
        <label className="block space-y-1.5 text-xs"><span className="font-medium">Quality / damage reason {Number(rejected)>0&&<span className="text-[#FD6800]">(required)</span>}</span><textarea value={reason} onChange={e=>setReason(e.target.value)} rows={3} placeholder="Describe the defect, damage or reason for rejection..." className="w-full resize-y rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-[#0D62F1]/40"/></label>
        {formError&&<p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{formError}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/40 pt-4"><p className="text-[10px] text-muted-foreground">Accepted + rejected must equal inspected units.</p><div className="flex gap-2"><button onClick={()=>setInspectTarget(null)} className="h-9 rounded-lg bg-muted px-4 text-xs font-medium hover:bg-accent">Cancel</button><button onClick={submitInspection} className="h-9 rounded-lg bg-[#0D62F1] px-4 text-xs font-medium text-white hover:bg-[#0b55d2]">Save inspection preview</button></div></div>
      </div></div></div>}

    {selected&&<div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}><div role="dialog" aria-modal="true" aria-labelledby="inspection-detail-title" className="my-6 w-full max-w-xl overflow-hidden rounded-2xl border border-border/50 bg-background shadow-2xl"><div className="flex items-start justify-between border-b border-border/50 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-[#4D91FF]">Inspection record</p><h2 id="inspection-detail-title" className="mt-1 text-lg font-semibold">{selected.reference}</h2><p className="mt-1 text-xs text-muted-foreground">{selected.date} · {selected.time}</p></div><button onClick={()=>setSelected(null)} aria-label="Close" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={17}/></button></div><div className="space-y-5 p-5"><div className="grid grid-cols-2 gap-4"><div><p className="text-[10px] text-muted-foreground">Item</p><p className="mt-1 text-sm font-medium">{selected.item}</p><p className="text-[10px] text-muted-foreground">{selected.sku}</p></div><div><p className="text-[10px] text-muted-foreground">Supplier</p><p className="mt-1 text-sm font-medium">{selected.supplier}</p></div><div><p className="text-[10px] text-muted-foreground">Receipt / PO</p><p className="mt-1 text-sm font-medium">{selected.receipt}</p><p className="text-[10px] text-muted-foreground">{selected.purchaseOrder}</p></div><div><p className="text-[10px] text-muted-foreground">Warehouse</p><p className="mt-1 text-sm font-medium">{selected.warehouse}</p></div><div><p className="text-[10px] text-muted-foreground">Inspector</p><p className="mt-1 text-sm font-medium">{selected.inspector}</p></div><div><p className="text-[10px] text-muted-foreground">Inspection type</p><p className="mt-1 text-sm font-medium">{selected.type==="INCOMING"?"Incoming":selected.type==="QUALITY"?"Quality check":"Damage check"}</p></div></div><div className="grid grid-cols-4 gap-2 rounded-xl bg-muted/50 p-3"><div><p className="text-[10px] text-muted-foreground">Received</p><p className="mt-1 text-lg font-semibold">{selected.received}</p></div><div><p className="text-[10px] text-muted-foreground">Inspected</p><p className="mt-1 text-lg font-semibold">{selected.inspected}</p></div><div><p className="text-[10px] text-muted-foreground">Accepted</p><p className="mt-1 text-lg font-semibold text-emerald-400">{selected.accepted}</p></div><div><p className="text-[10px] text-muted-foreground">Rejected</p><p className="mt-1 text-lg font-semibold text-[#FD6800]">{selected.rejected}</p></div></div><div><p className="text-xs font-semibold">Quality / damage reason</p><p className="mt-2 rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">{selected.reason||"No quality issue recorded."}</p></div><div className="flex items-center justify-between border-t border-border/40 pt-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${STATUS[selected.status].className}`}>{STATUS[selected.status].label}</span><button onClick={()=>setSelected(null)} className="rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b55d2]">Close details</button></div></div></div></div>}
  </div>;
}
