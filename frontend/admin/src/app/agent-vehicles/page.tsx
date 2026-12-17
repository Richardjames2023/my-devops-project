"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Check,
  Clock3, Eye, FileCheck2, FileText, Search,
  ShieldAlert, ShieldCheck, X, ChevronLeft, ChevronRight,
  ArrowUpDown, CarFront,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type ReviewStatus = "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED";
type DocumentKind = "Registration" | "Insurance" | "Roadworthiness";
type VehicleRecord = {
  id: string; agent: string; initials: string; staffId: string; hub: string;
  type: string; make: string; model: string; year: string; colour: string;
  registration: string; ownership: string; submitted: string; status: ReviewStatus;
  expiry: string; documents: Record<DocumentKind, { file: string; uploaded: string; state: "Uploaded" | "Missing" }>;
  notes?: string;
};

const seed: VehicleRecord[] = [
  { id:"VH-2048",agent:"Ada Okafor",initials:"AO",staffId:"STF-00214",hub:"Wuse Distribution Hub",type:"Motorcycle",make:"Honda",model:"CB125F",year:"2023",colour:"Black",registration:"ABC-482-KJ",ownership:"Personal",submitted:"09 Dec 2026 · 09:42",status:"PENDING",expiry:"18 Jun 2027",documents:{Registration:{file:"honda-registration.pdf",uploaded:"09 Dec 2026",state:"Uploaded"},Insurance:{file:"motor-insurance.pdf",uploaded:"09 Dec 2026",state:"Uploaded"},Roadworthiness:{file:"roadworthiness-certificate.pdf",uploaded:"09 Dec 2026",state:"Uploaded"}}},
  { id:"VH-2047",agent:"Tunde Adeyemi",initials:"TA",staffId:"STF-00187",hub:"Maitama Hub",type:"Van",make:"Toyota",model:"Hiace",year:"2021",colour:"White",registration:"ABC-913-LG",ownership:"Company",submitted:"09 Dec 2026 · 08:16",status:"PENDING",expiry:"02 Feb 2027",documents:{Registration:{file:"toyota-registration.pdf",uploaded:"09 Dec 2026",state:"Uploaded"},Insurance:{file:"",uploaded:"",state:"Missing"},Roadworthiness:{file:"roadworthiness-2026.pdf",uploaded:"09 Dec 2026",state:"Uploaded"}}},
  { id:"VH-2041",agent:"Mariam Yusuf",initials:"MY",staffId:"STF-00156",hub:"Gwarinpa Hub",type:"Car",make:"Toyota",model:"Corolla",year:"2022",colour:"Silver",registration:"ABC-221-AB",ownership:"Leased",submitted:"08 Dec 2026 · 16:30",status:"VERIFIED",expiry:"12 Aug 2027",documents:{Registration:{file:"corolla-registration.pdf",uploaded:"08 Dec 2026",state:"Uploaded"},Insurance:{file:"insurance-policy.pdf",uploaded:"08 Dec 2026",state:"Uploaded"},Roadworthiness:{file:"roadworthiness.pdf",uploaded:"08 Dec 2026",state:"Uploaded"}}},
  { id:"VH-2035",agent:"Emeka Obi",initials:"EO",staffId:"STF-00109",hub:"Jabi Hub",type:"Motorcycle",make:"Bajaj",model:"Boxer 150",year:"2020",colour:"Red",registration:"ABC-515-JB",ownership:"Personal",submitted:"07 Dec 2026 · 11:08",status:"REJECTED",expiry:"30 Nov 2026",documents:{Registration:{file:"bajaj-registration.pdf",uploaded:"07 Dec 2026",state:"Uploaded"},Insurance:{file:"insurance-expired.pdf",uploaded:"07 Dec 2026",state:"Uploaded"},Roadworthiness:{file:"inspection.pdf",uploaded:"07 Dec 2026",state:"Uploaded"}},notes:"Insurance certificate has expired. Upload a current certificate before resubmission."},
  { id:"VH-2029",agent:"Ifeoma Eze",initials:"IE",staffId:"STF-00092",hub:"Wuse Distribution Hub",type:"Bicycle",make:"Giant",model:"Escape 3",year:"2024",colour:"Blue",registration:"—",ownership:"Personal",submitted:"06 Dec 2026 · 14:22",status:"EXPIRED",expiry:"01 Dec 2026",documents:{Registration:{file:"",uploaded:"",state:"Missing"},Insurance:{file:"",uploaded:"",state:"Missing"},Roadworthiness:{file:"inspection-2026.pdf",uploaded:"06 Dec 2026",state:"Uploaded"}}},
];

const kinds: DocumentKind[] = ["Registration","Insurance","Roadworthiness"];
const statusCopy: Record<ReviewStatus,string> = { PENDING:"Awaiting review", VERIFIED:"Verified", REJECTED:"Rejected", EXPIRED:"Expired" };
const statusTone: Record<ReviewStatus,string> = { PENDING:"bg-amber-50 text-amber-700", VERIFIED:"bg-emerald-50 text-emerald-700", REJECTED:"bg-rose-50 text-rose-700", EXPIRED:"bg-slate-100 text-slate-600" };

export default function AgentVehicleReviewPage() {
  const [records,setRecords] = useState(seed);
  const [filter,setFilter] = useState<"ALL"|ReviewStatus>("PENDING");
  const [query,setQuery] = useState("");
  const [selectedId,setSelectedId] = useState("VH-2048");
  const [decisionOpen,setDecisionOpen] = useState<"approve"|"reject"|null>(null);
  const [reviewNote,setReviewNote] = useState(seed[0].notes ?? "");
  const [notice,setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [documentOpen,setDocumentOpen] = useState<DocumentKind|null>(null);
  const [mobileDetail,setMobileDetail] = useState(false);
  const [currentPage,setCurrentPage] = useState(1);
  const [pageSize,setPageSize] = useState("10");
  const [sortOrder,setSortOrder] = useState("newest");
  const selected = records.find(r=>r.id===selectedId) ?? records[0];
  useEffect(()=>{ if(!notice) return; const timeout=window.setTimeout(()=>setNotice(null),3600); return ()=>window.clearTimeout(timeout); },[notice]);
  const counts = useMemo(()=>({PENDING:records.filter(r=>r.status==="PENDING").length,VERIFIED:records.filter(r=>r.status==="VERIFIED").length,REJECTED:records.filter(r=>r.status==="REJECTED").length,EXPIRED:records.filter(r=>r.status==="EXPIRED").length}),[records]);
  const filtered = records
    .filter(r=>(filter==="ALL"||r.status===filter) && [r.agent,r.registration,r.make,r.model,r.id,r.hub].join(" ").toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>{
      if(sortOrder==="agent") return a.agent.localeCompare(b.agent);
      const dateA = new Date(a.submitted.replace(" · "," ")).getTime();
      const dateB = new Date(b.submitted.replace(" · "," ")).getTime();
      return sortOrder==="oldest" ? dateA-dateB : dateB-dateA;
    });
  const pageCount = Math.max(1,Math.ceil(filtered.length/Number(pageSize)));
  const safePage = Math.min(currentPage,pageCount);
  const pageRecords = filtered.slice((safePage-1)*Number(pageSize),safePage*Number(pageSize));
  const rangeStart = filtered.length ? (safePage-1)*Number(pageSize)+1 : 0;
  const rangeEnd = Math.min(safePage*Number(pageSize),filtered.length);
  const choose = (record:VehicleRecord)=>{setSelectedId(record.id);setMobileDetail(true);setReviewNote(record.notes??"");};
  const submitDecision = ()=>{
    if(!selected||!decisionOpen)return;
    if(decisionOpen==="reject"&&!reviewNote.trim()){setNotice({message:"Add a reason so the delivery partner knows what needs to be corrected.",tone:"error"});return;}
    const nextStatus: ReviewStatus = decisionOpen==="approve"?"VERIFIED":"REJECTED";
    setRecords(current=>current.map(r=>r.id===selected.id?{...r,status:nextStatus,notes:reviewNote.trim()||undefined}:r));
    setFilter("PENDING");
    setCurrentPage(1);
    setNotice({message:decisionOpen==="approve"?"Vehicle approved for ClickClickBuy deliveries.":"Vehicle declined. The delivery partner must address the review notes.",tone:"success"});
    setDecisionOpen(null);
  };
  return <main className="mx-auto w-full max-w-[1500px] space-y-5 p-3 pb-10 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-xs font-semibold text-[#0D62F1]"><ShieldCheck size={15}/> CLICKCLICKBUY · FLEET OPERATIONS</div><h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Vehicle verification</h1><p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Keep every delivery vehicle road-ready. Review agent details and compliance documents before clearing a vehicle for ClickClickBuy deliveries.</p></div>
      <div className="flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-xs text-muted-foreground"><ShieldAlert size={15} className="text-amber-600"/> ClickClickBuy Fleet · Preview</div>
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[{label:"Awaiting review",value:counts.PENDING,icon:<Clock3 size={18}/>,tone:"bg-amber-50 text-amber-700"},{label:"Approved vehicles",value:counts.VERIFIED,icon:<BadgeCheck size={18}/>,tone:"bg-emerald-50 text-emerald-700"},{label:"Rejected",value:counts.REJECTED,icon:<AlertTriangle size={18}/>,tone:"bg-rose-50 text-rose-700"},{label:"Expired documents",value:counts.EXPIRED,icon:<FileCheck2 size={18}/>,tone:"bg-slate-100 text-slate-600"}].map(item=><div key={item.label} className="rounded-2xl bg-card p-3.5 shadow-sm sm:p-4"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-muted-foreground sm:text-sm">{item.label}</p><span className={`flex h-8 w-8 items-center justify-center rounded-xl ${item.tone}`}>{item.icon}</span></div><p className="mt-2 text-2xl font-bold tabular-nums text-foreground">{item.value}</p></div>)}
    </div>
    {notice&&<div role={notice.tone==="error"?"alert":"status"} aria-live="polite" className={`fixed right-5 top-20 z-[160] flex max-w-[min(92vw,420px)] items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl ring-1 backdrop-blur transition-all duration-300 ${notice.tone==="success"?"bg-emerald-950 text-emerald-50 ring-emerald-700/40":"bg-rose-950 text-rose-50 ring-rose-700/40"}`}><span className="mt-0.5">{notice.tone==="success"?<BadgeCheck size={17}/>:<AlertTriangle size={17}/>}</span><p className="flex-1 leading-5">{notice.message}</p><button onClick={()=>setNotice(null)} aria-label="Dismiss notification" className="rounded-md p-0.5 opacity-80 transition hover:opacity-100"><X size={15}/></button></div>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(340px,.92fr)_minmax(0,1.45fr)]">
      <section className={`min-w-0 overflow-hidden rounded-2xl bg-card shadow-sm ${mobileDetail?"hidden xl:block":""}`}>
        <div className="p-4"><div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-bold">Fleet review queue</h2><p className="mt-1 text-xs text-muted-foreground">{filtered.length} vehicles match this view</p></div><div className="flex items-center gap-1.5 text-muted-foreground"><ArrowUpDown size={14}/><Select value={sortOrder} onValueChange={value=>{setSortOrder(value);setCurrentPage(1);}}><SelectTrigger aria-label="Sort vehicle queue" className="h-8 w-[118px] rounded-lg bg-background text-xs"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="oldest">Oldest first</SelectItem><SelectItem value="agent">Agent name</SelectItem></SelectContent></Select></div></div>
          <div className="relative mt-3"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={query} onChange={e=>{setQuery(e.target.value);setCurrentPage(1);}} placeholder="Find an agent, vehicle or registration" className="h-10 w-full rounded-xl bg-background pl-9 pr-3 text-xs outline-none transition focus:border-[#0D62F1] focus:ring-4 focus:ring-blue-100"/></div>
          <div className="mt-3 flex flex-wrap gap-1.5">{(["PENDING","VERIFIED","REJECTED","EXPIRED","ALL"] as const).map(value=><button key={value} onClick={()=>{setFilter(value);setCurrentPage(1);}} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition sm:text-xs ${filter===value?"bg-[#0D62F1] text-white":"bg-muted/60 text-muted-foreground hover:bg-muted"}`}>{value==="ALL"?"All":statusCopy[value]??"All"}</button>)}</div>
        </div>
        <div className="max-h-[720px] space-y-1 overflow-y-auto p-2">
          {pageRecords.map(record=><button key={record.id} onClick={()=>choose(record)} className={`w-full rounded-xl p-3 text-left transition-all duration-200 ease-out hover:translate-y-[-1px] ${selectedId===record.id?"bg-[#0D62F1]/[.08] ring-1 ring-[#0D62F1]/25":"hover:bg-muted/60"}`}><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#0D62F1]">{record.initials}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-foreground">{record.agent}</span><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${statusTone[record.status]}`}>{statusCopy[record.status]}</span></span><span className="mt-1 block truncate text-xs text-muted-foreground">{record.make} {record.model} · {record.type}</span><span className="mt-1 block font-mono text-xs font-semibold tracking-wide text-foreground">{record.registration} <span className="font-sans font-normal text-muted-foreground">· {record.hub}</span></span><span className="mt-1 block text-xs text-muted-foreground">Added {record.submitted}</span></span><ArrowRight size={15} className="mt-1 shrink-0 text-muted-foreground"/></div></button>)}
          {filtered.length===0&&<div className="px-4 py-12 text-center"><Search className="mx-auto text-muted-foreground/50"/><p className="mt-2 text-sm font-semibold">No vehicles found</p><p className="mt-1 text-xs text-muted-foreground">Try another search or status to find the vehicle.</p></div>}
        </div>
        <div className="flex flex-col gap-3 bg-muted/20 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">Showing <strong className="text-foreground">{rangeStart}–{rangeEnd}</strong> of <strong className="text-foreground">{filtered.length}</strong></span>
            <span className="text-muted-foreground/60">·</span><label htmlFor="vehicle-page-size">Rows</label>
            <Select value={pageSize} onValueChange={value=>{setPageSize(value);setCurrentPage(1);}}>
              <SelectTrigger id="vehicle-page-size" className="h-8 w-[76px] rounded-lg bg-background text-xs"><SelectValue/></SelectTrigger>
              <SelectContent><SelectItem value="10">10</SelectItem><SelectItem value="20">20</SelectItem><SelectItem value="50">50</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <span className="text-xs text-muted-foreground">Page {safePage} of {pageCount}</span>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Previous page" disabled={safePage<=1} onClick={()=>setCurrentPage(p=>Math.max(1,p-1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-background text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"><ChevronLeft size={16}/></button>
              <button type="button" aria-label="Next page" disabled={safePage>=pageCount} onClick={()=>setCurrentPage(p=>Math.min(pageCount,p+1))} className="flex h-8 w-8 items-center justify-center rounded-lg bg-background text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"><ChevronRight size={16}/></button>
            </div>
          </div>
        </div>
      </section>
      {selected&&<section key={selected.id} className={`min-w-0 rounded-2xl bg-card shadow-sm transition-all duration-300 ease-out ${mobileDetail?"":"hidden xl:block"}`}>
        <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5"><div className="flex items-center gap-3"><button onClick={()=>setMobileDetail(false)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground xl:hidden" aria-label="Back to vehicle queue"><ArrowLeft size={16}/></button><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#0D62F1]"><CarFront size={21}/></span><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-bold">{selected.make} {selected.model}</h2><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusTone[selected.status]}`}>{statusCopy[selected.status]}</span></div><p className="mt-1 text-xs text-muted-foreground">{selected.id} · {selected.type} · {selected.year}</p></div></div><span className="rounded-lg bg-muted/60 px-2.5 py-1.5 font-mono text-xs font-semibold">{selected.registration}</span></div>
        <div className="space-y-5 p-4 sm:p-5">
          <div><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-bold">Delivery partner & vehicle</h3><span className="text-xs text-muted-foreground">{selected.staffId}</span></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[{label:"Delivery partner",value:selected.agent},{label:"Delivery hub",value:selected.hub},{label:"Ownership",value:selected.ownership},{label:"Vehicle colour",value:selected.colour},{label:"Registration",value:selected.registration},{label:"Document expiry",value:selected.expiry}].map(item=><div key={item.label} className="min-w-0 rounded-xl bg-muted/45 p-3"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 truncate text-sm font-semibold text-foreground">{item.value}</p></div>)}</div></div>
          <div><div className="mb-3 flex items-center justify-between gap-2"><div><h3 className="text-xs font-bold">Required documents</h3><p className="mt-1 text-xs text-muted-foreground">Check each document before approving this vehicle for delivery work.</p></div><span className="text-xs text-muted-foreground">{kinds.filter(k=>selected.documents[k].state==="Uploaded").length}/3 submitted</span></div><div className="space-y-2">{kinds.map(kind=>{const doc=selected.documents[kind];return <div key={kind} className="flex flex-wrap items-center gap-3 rounded-xl p-3"><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${doc.state==="Uploaded"?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-600"}`}>{doc.state==="Uploaded"?<FileText size={17}/>:<AlertTriangle size={17}/>}</span><div className="min-w-0 flex-1"><p className="text-xs font-semibold">{kind} document</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{doc.file||"Document not submitted"}{doc.uploaded? ` · ${doc.uploaded}`:""}</p></div><span className={`rounded-full px-2 py-1 text-xs font-semibold ${doc.state==="Uploaded"?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-700"}`}>{doc.state}</span><button disabled={doc.state!=="Uploaded"} onClick={()=>setDocumentOpen(kind)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"><Eye size={13}/> View</button></div>})}</div></div>
          {selected.notes&&<div className={`rounded-xl p-3 ${selected.status==="REJECTED"?"bg-rose-50 text-rose-800":"bg-muted/45 text-foreground"}`}><div className={`flex items-center gap-2 ${selected.status==="REJECTED"?"text-rose-700":"text-muted-foreground"}`}>{selected.status==="REJECTED"?<AlertTriangle size={15}/>:<FileText size={15}/>}<p className="text-sm font-bold">{selected.status==="REJECTED"?"Action required":"Inspection notes"}</p></div><p className="mt-1 text-sm leading-5">{selected.notes}</p></div>}
          <div className="rounded-xl bg-muted/40 p-3 transition-colors duration-300"><div className="flex items-center gap-2"><FileCheck2 size={16} className="text-[#0D62F1]"/><p className="text-sm font-bold">Verification decision</p></div><p className="mt-1 text-sm leading-6 text-muted-foreground">Add your inspection findings, then approve the vehicle or send it back for attention.</p><div className="mt-3"><label htmlFor="inspection-notes" className="mb-1.5 block text-sm font-semibold">Inspection notes <span className="font-normal text-muted-foreground">(optional for approval · required for rejection)</span></label><textarea id="inspection-notes" value={reviewNote} onChange={e=>setReviewNote(e.target.value)} rows={3} placeholder="Note any checks completed, document issues or action the delivery partner needs to take." className="w-full resize-y rounded-xl bg-background px-3 py-2.5 text-sm leading-6 text-foreground outline-none transition-[box-shadow,background-color] duration-200 placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-[#0D62F1]/30"/></div><div className="mt-3 grid grid-cols-2 gap-2"><button disabled={selected.status!=="PENDING"} onClick={()=>setDecisionOpen("approve")} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"><Check size={15}/> Approve for deliveries</button><button disabled={selected.status!=="PENDING"} onClick={()=>setDecisionOpen("reject")} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"><X size={15}/> Reject</button></div><p className="mt-2 text-xs text-muted-foreground">Preview only · Changes on this screen are not yet saved to ClickClickBuy.</p></div>
        </div>
      </section>}
    </div>
    {decisionOpen&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setDecisionOpen(null);}}><div role="dialog" aria-modal="true" aria-labelledby="decision-title" className="w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-[#0D62F1]">Fleet verification</p><h3 id="decision-title" className="mt-1 text-lg font-bold">{decisionOpen==="approve"?"Approve for deliveries":"Decline vehicle"}</h3><p className="mt-1 text-xs text-muted-foreground">{selected.agent} · {selected.registration}</p></div><button onClick={()=>setDecisionOpen(null)} aria-label="Close decision" className="rounded-lg p-2 hover:bg-muted"><X size={16}/></button></div>{decisionOpen==="reject"?<div className="mt-4"><label className="mb-1.5 block text-xs font-semibold">Reason for declining <span className="text-rose-600">*</span></label><textarea value={reviewNote} onChange={e=>setReviewNote(e.target.value)} rows={4} placeholder="Tell the delivery partner what must be corrected before this vehicle can be approved." className="w-full resize-none rounded-xl bg-background p-3 text-xs outline-none focus:border-[#0D62F1] focus:ring-4 focus:ring-blue-100"/></div>:<div className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-800">Confirm that the vehicle details and required documents meet ClickClickBuy delivery standards.</div>}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button onClick={()=>setDecisionOpen(null)} className="h-10 rounded-xl px-4 text-xs font-semibold text-muted-foreground hover:bg-muted">Cancel</button><button onClick={submitDecision} className={`h-10 rounded-xl px-4 text-xs font-bold text-white ${decisionOpen==="approve"?"bg-emerald-600 hover:bg-emerald-700":"bg-rose-600 hover:bg-rose-700"}`}>{decisionOpen==="approve"?"Confirm approval":"Confirm rejection"}</button></div></div></div>}
    {documentOpen&&<div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setDocumentOpen(null);}}><div role="dialog" aria-modal="true" aria-labelledby="document-title" className="w-full max-w-lg overflow-hidden rounded-2xl bg-card shadow-2xl"><div className="flex items-center justify-between p-4"><div><h3 id="document-title" className="text-sm font-bold">{documentOpen} document</h3><p className="mt-1 text-xs text-muted-foreground">{selected.documents[documentOpen].file}</p></div><button onClick={()=>setDocumentOpen(null)} aria-label="Close document" className="rounded-lg p-2 hover:bg-muted"><X size={16}/></button></div><div className="p-5"><div className="flex min-h-64 flex-col items-center justify-center rounded-xl bg-muted/35 p-6 text-center"><FileText size={38} className="text-[#0D62F1]"/><p className="mt-3 text-xs font-semibold">Document preview</p><p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">Secure document viewing will be available here when this screen is connected to ClickClickBuy document services.</p><span className="mt-3 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">Preview only · No document loaded</span></div></div><div className="flex justify-end border-t p-3"><button onClick={()=>setDocumentOpen(null)} className="rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-semibold text-white">Close preview</button></div></div></div>}
  </main>;
}
