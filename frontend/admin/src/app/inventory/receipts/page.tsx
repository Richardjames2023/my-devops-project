"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity, ArrowRight, CalendarDays, ClipboardList, Download, Filter,
  Package, Search, Truck, TriangleAlert, X,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, parseISO, isValid } from "date-fns";

type ReceiptStatus = "CONFIRMED" | "IN_PROGRESS" | "PENDING" | "EXCEPTION";
type Receipt = {
  id: string; reference: string; purchaseOrder: string; supplier: string;
  date: string; time: string; location: string; receivedBy: string;
  items: number; units: number; accepted: number; damaged: number;
  status: ReceiptStatus; note: string;
};

const RECEIPTS: Receipt[] = [
  { id:"gr-2086", reference:"GRN-2026-0861", purchaseOrder:"PO-2026-1048", supplier:"TechSource Distributors", date:"05 Dec 2026", time:"10:42", location:"Lagos Main Warehouse", receivedBy:"Amina Yusuf", items:3, units:24, accepted:23, damaged:1, status:"CONFIRMED", note:"One unit arrived with damaged outer packaging and was quarantined." },
  { id:"gr-2085", reference:"GRN-2026-0860", purchaseOrder:"PO-2026-1052", supplier:"Nova Mobile Supplies", date:"05 Dec 2026", time:"09:18", location:"Lagos Main Warehouse", receivedBy:"Daniel Okafor", items:2, units:32, accepted:32, damaged:0, status:"IN_PROGRESS", note:"Accepted goods are awaiting inspection and putaway." },
  { id:"gr-2084", reference:"GRN-2026-0859", purchaseOrder:"PO-2026-1043", supplier:"PrimeTech Imports", date:"04 Dec 2026", time:"16:30", location:"Lagos Main Warehouse", receivedBy:"Amina Yusuf", items:2, units:32, accepted:32, damaged:0, status:"CONFIRMED", note:"Delivery matched the purchase order." },
  { id:"gr-2083", reference:"GRN-2026-0858", purchaseOrder:"PO-2026-1038", supplier:"TechSource Distributors", date:"04 Dec 2026", time:"14:05", location:"Abuja Distribution Centre", receivedBy:"Ibrahim Musa", items:3, units:60, accepted:58, damaged:2, status:"EXCEPTION", note:"Two units were recorded as damaged on arrival." },
  { id:"gr-2082", reference:"GRN-2026-0857", purchaseOrder:"PO-2026-1035", supplier:"Digital Depot", date:"04 Dec 2026", time:"11:20", location:"Abuja Distribution Centre", receivedBy:"Chika Okafor", items:3, units:18, accepted:18, damaged:0, status:"CONFIRMED", note:"All delivered units were accepted." },
  { id:"gr-2081", reference:"GRN-2026-0856", purchaseOrder:"PO-2026-1032", supplier:"GadgetHub Wholesale", date:"04 Dec 2026", time:"09:10", location:"Lagos Main Warehouse", receivedBy:"Daniel Okafor", items:4, units:27, accepted:27, damaged:0, status:"PENDING", note:"Receipt recorded; final review is pending." },
  { id:"gr-2080", reference:"GRN-2026-0855", purchaseOrder:"PO-2026-1029", supplier:"Nova Mobile Supplies", date:"03 Dec 2026", time:"15:42", location:"Lagos Main Warehouse", receivedBy:"Amina Yusuf", items:2, units:48, accepted:48, damaged:0, status:"CONFIRMED", note:"Partial delivery against the open purchase order." },
];

const STATUS: Record<ReceiptStatus, {label:string;className:string}> = {
  CONFIRMED:{label:"Confirmed",className:"bg-emerald-500/10 text-emerald-400"},
  IN_PROGRESS:{label:"In progress",className:"bg-sky-500/10 text-sky-400"},
  PENDING:{label:"Pending",className:"bg-muted text-muted-foreground"},
  EXCEPTION:{label:"Exception",className:"bg-[#FD6800]/10 text-[#FD6800]"},
};

type ReportingPeriod = "7" | "30" | "month" | "lastMonth" | "90" | "year" | "custom";

function parseReceiptDate(value: string) {
  const [day, month, year] = value.split(" ");
  const monthIndex = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].indexOf(month);
  return new Date(Number(year), monthIndex, Number(day));
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function startOfWeek(date: Date) {
  const value = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  value.setDate(value.getDate() - ((value.getDay()+6)%7));
  return value;
}

function buildReceivingChart(receipts: Receipt[], period: ReportingPeriod, customStart: string, customEnd: string) {
  const now = new Date(2026, 11, 5);
  let start: Date;
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let mode: "day" | "week" | "month" = "day";

  if (period === "custom") {
    start = customStart ? new Date(`${customStart}T00:00:00`) : new Date(end);
    end = customEnd ? new Date(`${customEnd}T00:00:00`) : new Date(end);
    if (start > end) return [];
    const span = Math.ceil((end.getTime()-start.getTime())/86400000)+1;
    mode = span <= 14 ? "day" : span <= 100 ? "week" : "month";
  } else if (period === "7") {
    start = new Date(end); start.setDate(start.getDate()-6);
  } else if (period === "30") {
    start = new Date(end); start.setDate(start.getDate()-29); mode = "week";
  } else if (period === "month") {
    start = new Date(end.getFullYear(),end.getMonth(),1);
  } else if (period === "lastMonth") {
    start = new Date(end.getFullYear(),end.getMonth()-1,1);
    end = new Date(end.getFullYear(),end.getMonth(),0); mode = "week";
  } else if (period === "90") {
    start = new Date(end); start.setDate(start.getDate()-89); mode = "week";
  } else {
    start = new Date(end.getFullYear(),0,1); mode = "month";
  }

  const buckets = new Map<string,{label:string;received:number;accepted:number;damaged:number}>();
  const cursor = new Date(start);
  while (cursor <= end) {
    const bucketDate = mode === "day" ? new Date(cursor) : mode === "week" ? startOfWeek(cursor) : new Date(cursor.getFullYear(),cursor.getMonth(),1);
    const key = dateKey(bucketDate);
    const label = mode === "day" ? bucketDate.toLocaleDateString("en",{weekday:"short"}) : mode === "week" ? `Wk ${bucketDate.toLocaleDateString("en",{day:"numeric",month:"short"})}` : bucketDate.toLocaleDateString("en",{month:"short"});
    if (!buckets.has(key)) buckets.set(key,{label,received:0,accepted:0,damaged:0});
    cursor.setDate(cursor.getDate()+1);
  }

  for (const receipt of receipts) {
    const date = parseReceiptDate(receipt.date);
    if (date < start || date > end) continue;
    const bucketDate = mode === "day" ? date : mode === "week" ? startOfWeek(date) : new Date(date.getFullYear(),date.getMonth(),1);
    const bucket = buckets.get(dateKey(bucketDate));
    if (!bucket) continue;
    bucket.received += receipt.units;
    bucket.accepted += receipt.accepted;
    bucket.damaged += receipt.damaged;
  }
  return Array.from(buckets.values());
}

function Metric({label,value,detail,icon:Icon,tone="blue"}:{label:string;value:string;detail:string;icon:typeof Package;tone?:string}) {
  return <div className="min-w-0 rounded-xl bg-card p-4 shadow-sm">
    <div className="flex items-center justify-between text-muted-foreground"><span className="text-xs">{label}</span><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone==="orange"?"bg-[#FD6800]/10 text-[#FD6800]":tone==="green"?"bg-emerald-500/10 text-emerald-400":"bg-[#0D62F1]/10 text-[#4D91FF]"}`}><Icon size={16}/></span></div>
    <div className="mt-3 text-2xl font-semibold tracking-tight">{value}</div><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p>
  </div>;
}

export default function GoodsReceiptHistoryPage() {
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("all");
  const [location,setLocation]=useState("all");
  const [selected,setSelected]=useState<Receipt|null>(null);
  const [page,setPage]=useState(1);
  const [period,setPeriod]=useState<ReportingPeriod>("7");
  const [customStart,setCustomStart]=useState("2026-11-29");
  const [customEnd,setCustomEnd]=useState("2026-12-05");
  const pageSize=6;
  const chart=useMemo(()=>buildReceivingChart(RECEIPTS,period,customStart,customEnd),[period,customStart,customEnd]);
  const reportStart=period==="custom"&&customStart?new Date(`${customStart}T00:00:00`):period==="7"?new Date(2026,11, -1):period==="30"?new Date(2026,10,6):period==="month"?new Date(2026,11,1):period==="lastMonth"?new Date(2026,10,1):period==="90"?new Date(2026,8,7):new Date(2026,0,1);
  const reportEnd=period==="custom"&&customEnd?new Date(`${customEnd}T23:59:59`):period==="lastMonth"?new Date(2026,10,30,23,59,59):new Date(2026,11,5,23,59,59);
  const reportReceipts=RECEIPTS.filter(r=>{const d=parseReceiptDate(r.date);return d>=reportStart&&d<=reportEnd;});
  const totalUnits=reportReceipts.reduce((n,r)=>n+r.units,0);
  const damaged=reportReceipts.reduce((n,r)=>n+r.damaged,0);
  const stagingUnits=reportReceipts.filter(r=>r.status==="IN_PROGRESS"||r.status==="PENDING").reduce((n,r)=>n+r.accepted,0);
  const exceptionCount=reportReceipts.filter(r=>r.status==="EXCEPTION").length;
  const statusCounts=[
    {c:"#269B78",l:"Confirmed",v:reportReceipts.filter(r=>r.status==="CONFIRMED").length},
    {c:"#0D62F1",l:"In progress",v:reportReceipts.filter(r=>r.status==="IN_PROGRESS").length},
    {c:"#FD6800",l:"Exceptions",v:reportReceipts.filter(r=>r.status==="EXCEPTION").length},
    {c:"#64748b",l:"Pending",v:reportReceipts.filter(r=>r.status==="PENDING").length},
  ];
  const statusTotal=statusCounts.reduce((n,item)=>n+item.v,0);
  let statusOffset=0;
  const statusGradient=statusCounts.map(item=>{const from=statusOffset;statusOffset+=statusTotal?item.v/statusTotal*100:0;return `${item.c} ${from}% ${statusOffset}%`;}).join(", ");
  const filtered=useMemo(()=>RECEIPTS.filter(r=>(status==="all"||r.status===status)&&(location==="all"||r.location===location)&&(!search.trim()||[r.reference,r.purchaseOrder,r.supplier,r.receivedBy].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())))),[search,status,location]);
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice((page-1)*pageSize,page*pageSize);
  const exportCsv=()=>{
    const rows=[["Receipt reference","Purchase order","Supplier","Date","Location","Received by","Items","Delivered units","Accepted units","Damaged units","Status"],...filtered.map(r=>[r.reference,r.purchaseOrder,r.supplier,r.date,r.location,r.receivedBy,String(r.items),String(r.units),String(r.accepted),String(r.damaged),STATUS[r.status].label])];
    const csv=rows.map(row=>row.map(v=>`"${v.replace(/"/g,'""')}"`).join(",")).join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="clickclickbuy-goods-receipts.csv";a.click();URL.revokeObjectURL(url);
  };
  return <div className="w-full space-y-5 pb-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Inventory <span>/</span><span className="text-foreground">Goods receipt history</span></div><h1 className="text-2xl font-semibold tracking-tight">Goods receipt history</h1><p className="mt-1 text-sm text-muted-foreground">Track supplier deliveries, receipt records and warehouse exceptions.</p></div>
      <div className="flex items-center gap-2"><button onClick={exportCsv} className="inline-flex h-10 items-center gap-2 rounded-lg bg-card px-3 text-sm transition-colors hover:bg-accent"><Download size={15}/> Export</button><Link href="/scan-and-receive" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0b55d2]"><ClipboardList size={15}/> New receipt</Link></div>
    </div>

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Receipts in period" value={String(reportReceipts.length)} detail="Based on selected reporting dates" icon={ClipboardList}/>
      <Metric label="Units received" value={totalUnits.toLocaleString()} detail="Delivered during selected period" icon={Package}/>
      <Metric label="Awaiting putaway" value={stagingUnits.toLocaleString()} detail="Accepted units in staging" icon={Truck} tone="green"/>
      <Metric label="Exceptions" value={String(exceptionCount)} detail={`${damaged} damaged units recorded`} icon={TriangleAlert} tone="orange"/>
    </section>

    <section className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
      <div className="rounded-xl bg-card p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-sm font-semibold">Receiving volume</h2><p className="mt-1 text-xs text-muted-foreground">Delivered, accepted and damaged units for the selected period</p></div>
          <Select value={period} onValueChange={v=>setPeriod(v as ReportingPeriod)}>
            <SelectTrigger className="h-9 w-40 border-0 bg-muted text-xs"><SelectValue/></SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem><SelectItem value="30">Last 30 days</SelectItem><SelectItem value="month">This month</SelectItem><SelectItem value="lastMonth">Last month</SelectItem><SelectItem value="90">Last 3 months</SelectItem><SelectItem value="year">This year</SelectItem><SelectItem value="custom">Custom range</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {period==="custom"&&<div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3">
          <span className="text-xs text-muted-foreground">Date range</span>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Choose report start date" className="inline-flex h-9 min-w-[154px] items-center justify-between gap-3 rounded-lg bg-background px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40">
                <span className="flex items-center gap-2"><CalendarDays size={14} className="text-[#0D62F1]"/>{customStart&&isValid(parseISO(customStart))?format(parseISO(customStart),"dd MMM yyyy"):"Start date"}</span>
                <span className="text-muted-foreground">From</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto rounded-xl border-0 bg-card p-2 shadow-xl">
              <Calendar mode="single" selected={customStart?parseISO(customStart):undefined} onSelect={date=>{if(date)setCustomStart(format(date,"yyyy-MM-dd"));}} disabled={date=>!!customEnd&&date>parseISO(customEnd)} initialFocus/>
            </PopoverContent>
          </Popover>
          <span className="text-xs text-muted-foreground">to</span>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Choose report end date" className="inline-flex h-9 min-w-[154px] items-center justify-between gap-3 rounded-lg bg-background px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40">
                <span className="flex items-center gap-2"><CalendarDays size={14} className="text-[#FD6800]"/>{customEnd&&isValid(parseISO(customEnd))?format(parseISO(customEnd),"dd MMM yyyy"):"End date"}</span>
                <span className="text-muted-foreground">To</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto rounded-xl border-0 bg-card p-2 shadow-xl">
              <Calendar mode="single" selected={customEnd?parseISO(customEnd):undefined} onSelect={date=>{if(date)setCustomEnd(format(date,"yyyy-MM-dd"));}} disabled={date=>!!customStart&&date<parseISO(customStart)} initialFocus/>
            </PopoverContent>
          </Popover>
        </div>}
        <div className="overflow-x-auto border-b border-border/40 px-1 pb-2"><div className="flex h-44 min-w-[420px] items-end gap-2 sm:gap-3">
          {chart.map((d,i)=>{const max=Math.max(1,...chart.flatMap(x=>[x.received,x.accepted,x.damaged]))*1.15;return <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2"><div className="flex h-[145px] items-end justify-center gap-[3px]">{[["#0D62F1",d.received],["#269B78",d.accepted],["#FD6800",d.damaged]].map(([color,val],j)=><div key={j} title={String(val)} className="w-full max-w-5 rounded-t-sm transition-all duration-500" style={{height:`${Number(val)/max*100}%`,minHeight:Number(val)>0?2:0,backgroundColor:String(color)}}/>)}</div><span className="truncate text-center text-[9px] text-muted-foreground">{d.label}</span></div>})}
          {chart.length===0&&<p className="w-full py-12 text-center text-xs text-muted-foreground">Choose a valid date range to view receiving activity.</p>}
        </div></div>
        <div className="mt-3 flex flex-wrap gap-4 text-[10px] text-muted-foreground"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#0D62F1]"/>Received</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#269B78]"/>Accepted</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#FD6800]"/>Damaged</span></div>
      </div>
      <div className="rounded-xl bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Receipt status</h2><p className="mt-1 text-xs text-muted-foreground">Receipt status within selected period</p></div><Activity size={16} className="text-muted-foreground"/></div>
        <div className="mt-5 flex flex-col items-stretch gap-5">
          <div className="relative h-28 w-28 shrink-0 rounded-full sm:h-32 sm:w-32" style={{background:statusTotal?`conic-gradient(${statusGradient})`:"conic-gradient(#64748b 0 100%)"}}><div className="absolute inset-[13px] flex flex-col items-center justify-center rounded-full bg-card"><strong className="text-2xl">{statusTotal}</strong><span className="text-[10px] text-muted-foreground">Receipts</span></div></div>
          <div className="grid w-full min-w-0 grid-cols-2 gap-x-4 gap-y-3 xl:grid-cols-2">{statusCounts.map(x=><div key={x.l} className="flex items-center justify-between gap-2 text-xs"><span className="flex items-center gap-2 text-muted-foreground"><i className="h-2 w-2 rounded-full" style={{background:x.c}}/>{x.l}</span><strong>{x.v}</strong></div>)}</div>
        </div>
        <div className="mt-5 rounded-lg bg-muted/60 p-3"><div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Damaged on arrival</span><strong className="text-[#FD6800]">{damaged} units</strong></div><p className="mt-1 text-[10px] text-muted-foreground">Kept separate from available stock.</p></div>
      </div>
    </section>

    <section className="rounded-xl bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><h2 className="text-sm font-semibold">Goods receipt log</h2><p className="mt-1 text-xs text-muted-foreground">A record of deliveries checked into your warehouses</p></div>
        <span className="text-xs text-muted-foreground">{filtered.length} of {RECEIPTS.length} receipts</span>
      </div>
      <div className="flex flex-col gap-2 border-y border-border/40 p-3 md:flex-row">
        <div className="relative min-w-0 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="Search receipt, PO, supplier or receiver..." className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-[#0D62F1]/40"/></div>
        <Select value={status} onValueChange={v=>{setStatus(v);setPage(1)}}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs md:w-44"><Filter size={14} className="mr-1 text-muted-foreground"/><SelectValue placeholder="All statuses"/></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="CONFIRMED">Confirmed</SelectItem><SelectItem value="IN_PROGRESS">In progress</SelectItem><SelectItem value="PENDING">Pending</SelectItem><SelectItem value="EXCEPTION">Exception</SelectItem></SelectContent></Select>
        <Select value={location} onValueChange={v=>{setLocation(v);setPage(1)}}><SelectTrigger className="h-10 w-full border-0 bg-muted/60 text-xs md:w-52"><SelectValue placeholder="All locations"/></SelectTrigger><SelectContent><SelectItem value="all">All locations</SelectItem><SelectItem value="Lagos Main Warehouse">Lagos Main Warehouse</SelectItem><SelectItem value="Abuja Distribution Centre">Abuja Distribution Centre</SelectItem></SelectContent></Select>
        <button onClick={()=>{setSearch("");setStatus("all");setLocation("all");setPage(1)}} className="h-10 rounded-lg px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">Reset filters</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[940px] text-left">
          <thead><tr className="text-[10px] uppercase tracking-wide text-muted-foreground"><th className="px-4 py-3 font-medium">Receipt / date</th><th className="px-4 py-3 font-medium">Supplier / PO</th><th className="px-4 py-3 font-medium">Warehouse</th><th className="px-4 py-3 text-right font-medium">Units</th><th className="px-4 py-3 font-medium">Received by</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3"/></tr></thead>
          <tbody>{visible.map(r=><tr key={r.id} className="border-t border-border/30 transition-colors hover:bg-muted/30">
            <td className="px-4 py-3"><button onClick={()=>setSelected(r)} className="text-left"><span className="block text-xs font-semibold text-[#4D91FF] hover:underline">{r.reference}</span><span className="mt-1 block text-[10px] text-muted-foreground">{r.date} · {r.time}</span></button></td>
            <td className="px-4 py-3"><span className="block max-w-[220px] truncate text-xs font-medium">{r.supplier}</span><Link href={`/purchasing/orders/${r.purchaseOrder.replace("PO-2026-","po-")}`} className="mt-1 inline-block text-[10px] text-muted-foreground hover:text-[#4D91FF]">{r.purchaseOrder}</Link></td>
            <td className="px-4 py-3 text-xs text-muted-foreground">{r.location}</td>
            <td className="px-4 py-3 text-right"><span className="text-xs font-semibold tabular-nums">{r.units}</span>{r.damaged>0&&<span className="mt-1 block text-[10px] text-[#FD6800]">{r.damaged} damaged</span>}</td>
            <td className="px-4 py-3 text-xs text-muted-foreground">{r.receivedBy}</td>
            <td className="px-4 py-3"><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-medium ${STATUS[r.status].className}`}>{STATUS[r.status].label}</span></td>
            <td className="px-4 py-3 text-right"><button onClick={()=>setSelected(r)} aria-label={`View ${r.reference}`} className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><ArrowRight size={15}/></button></td>
          </tr>)}</tbody>
        </table>
        {visible.length===0&&<div className="px-4 py-12 text-center"><Package size={24} className="mx-auto text-muted-foreground"/><p className="mt-3 text-sm font-medium">No receipts found</p><p className="mt-1 text-xs text-muted-foreground">Try changing your search or filters.</p></div>}
      </div>
      <div className="flex items-center justify-between border-t border-border/40 px-4 py-3"><span className="text-[11px] text-muted-foreground">Showing {filtered.length?((page-1)*pageSize)+1:0}–{Math.min(page*pageSize,filtered.length)} of {filtered.length}</span><div className="flex items-center gap-2"><button disabled={page===1} onClick={()=>setPage(p=>Math.max(1,p-1))} className="rounded-md bg-muted px-3 py-1.5 text-xs disabled:opacity-40">Previous</button><span className="text-xs text-muted-foreground">{page} / {pages}</span><button disabled={page>=pages} onClick={()=>setPage(p=>Math.min(pages,p+1))} className="rounded-md bg-muted px-3 py-1.5 text-xs disabled:opacity-40">Next</button></div></div>
    </section>

    {selected&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}><div role="dialog" aria-modal="true" aria-labelledby="receipt-detail-title" className="w-full max-w-xl overflow-hidden rounded-2xl bg-background shadow-2xl">
      <div className="flex items-start justify-between border-b border-border/50 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-[#4D91FF]">Goods receipt</p><h2 id="receipt-detail-title" className="mt-1 text-lg font-semibold">{selected.reference}</h2><p className="mt-1 text-xs text-muted-foreground">{selected.date} · {selected.time}</p></div><button onClick={()=>setSelected(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Close details"><X size={17}/></button></div>
      <div className="space-y-5 p-5"><div className="grid grid-cols-2 gap-4"><div><p className="text-[10px] text-muted-foreground">Supplier</p><p className="mt-1 text-sm font-medium">{selected.supplier}</p></div><div><p className="text-[10px] text-muted-foreground">Purchase order</p><p className="mt-1 text-sm font-medium">{selected.purchaseOrder}</p></div><div><p className="text-[10px] text-muted-foreground">Receiving location</p><p className="mt-1 text-sm font-medium">{selected.location}</p></div><div><p className="text-[10px] text-muted-foreground">Received by</p><p className="mt-1 text-sm font-medium">{selected.receivedBy}</p></div></div>
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/60 p-3"><div><p className="text-[10px] text-muted-foreground">Delivered</p><p className="mt-1 text-xl font-semibold">{selected.units}</p></div><div><p className="text-[10px] text-muted-foreground">Accepted</p><p className="mt-1 text-xl font-semibold text-emerald-400">{selected.accepted}</p></div><div><p className="text-[10px] text-muted-foreground">Damaged</p><p className="mt-1 text-xl font-semibold text-[#FD6800]">{selected.damaged}</p></div></div>
        <div><p className="text-xs font-semibold">Receipt note</p><p className="mt-2 rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">{selected.note}</p></div>
        <div><p className="text-xs font-semibold">Activity history</p><div className="mt-3 space-y-3 border-l border-border/60 pl-4"><div className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#0D62F1] ring-4 ring-background"/><p className="text-xs font-medium">Goods receipt recorded</p><p className="mt-1 text-[10px] text-muted-foreground">{selected.date} at {selected.time} · {selected.receivedBy}</p></div><div className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-muted-foreground ring-4 ring-background"/><p className="text-xs font-medium">Receipt status: {STATUS[selected.status].label}</p><p className="mt-1 text-[10px] text-muted-foreground">Latest recorded status</p></div></div></div>
        <div className="flex items-center justify-between border-t border-border/40 pt-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${STATUS[selected.status].className}`}>{STATUS[selected.status].label}</span><button onClick={()=>setSelected(null)} className="rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#0b55d2]">Close details</button></div>
      </div>
    </div></div>}
  </div>;
}
