"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft, ArrowLeft, ArrowRight, Bell, Camera, Check, CheckCircle2,
  ChevronRight, Clock3, ClipboardList, Compass, MapPin, Menu, Package,
  Phone, ShieldCheck, Truck, UserRound, X, Navigation, MessageCircle,
} from "lucide-react";

type AgentTab = "home" | "tasks" | "history" | "profile";
type AssignmentStatus = "offered" | "accepted" | "declined";
type DeliveryStatus = "accepted" | "picked-up" | "on-the-way" | "arrived" | "delivered";

type Job = {
  id: string;
  order: string;
  customer: string;
  phone: string;
  address: string;
  area: string;
  items: string;
  amount: string;
  window: string;
  distance: string;
  status: AssignmentStatus;
};

const initialJobs: Job[] = [
  { id: "job-10479", order: "CCB-10479", customer: "Zainab Bello", phone: "+234 706 111 9004", address: "18 Adetokunbo Ademola Crescent", area: "Wuse 2, Abuja", items: "2 items · 1 package", amount: "₦84,500", window: "12:00 – 15:00", distance: "3.2 km", status: "offered" },
  { id: "job-10483", order: "CCB-10483", customer: "Tunde Adeyemi", phone: "+234 803 555 0142", address: "22 Usuma Street", area: "Maitama, Abuja", items: "4 items · 1 package", amount: "₦126,000", window: "13:00 – 16:00", distance: "5.8 km", status: "offered" },
];

const history = [
  { order: "CCB-10465", customer: "Emeka Obi", area: "Gwarinpa, Abuja", date: "Yesterday · 15:42", status: "Delivered" },
  { order: "CCB-10451", customer: "Mariam Yusuf", area: "Wuse, Abuja", date: "Yesterday · 12:18", status: "Delivered" },
  { order: "CCB-10432", customer: "Ifeoma Eze", area: "Jabi, Abuja", date: "07 Dec · 16:05", status: "Delivered" },
];

const stages: { id: DeliveryStatus; label: string; helper: string }[] = [
  { id: "accepted", label: "Assignment accepted", helper: "You have confirmed this delivery." },
  { id: "picked-up", label: "Package picked up", helper: "Confirm when the parcel is with you." },
  { id: "on-the-way", label: "On the way", helper: "Let the customer know you're on your way." },
  { id: "arrived", label: "Arrived at destination", helper: "You are at the customer's delivery address." },
  { id: "delivered", label: "Delivered", helper: "Capture proof of delivery to complete the job." },
];

export default function DeliveryAgentWorkspace() {
  const [tab, setTab] = useState<AgentTab>("home");
  const [jobs, setJobs] = useState(initialJobs);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>("accepted");
  const [proofSaved, setProofSaved] = useState(false);
  const [recipient, setRecipient] = useState("Zainab Bello");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [notice, setNotice] = useState("You're online and ready for deliveries.");
  const [online, setOnline] = useState(true);

  const activeJob = jobs.find((job) => job.id === activeJobId) ?? null;
  const offered = jobs.filter((job) => job.status === "offered");
  const accepted = jobs.filter((job) => job.status === "accepted");
  const currentStage = stages.findIndex((stage) => stage.id === deliveryStatus);
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  }, []);

  const updateJob = (id: string, status: AssignmentStatus) => {
    setJobs((current) => current.map((job) => job.id === id ? { ...job, status } : job));
    setNotice(status === "accepted" ? "Assignment accepted. It's now in your active deliveries." : "Assignment declined. Dispatch will be notified.");
  };

  const openJob = (job: Job) => {
    setActiveJobId(job.id);
    setDeliveryStatus("accepted");
    setProofSaved(false);
    setRecipient(job.customer);
    setDeliveryNote("");
  };

  const advanceStage = () => {
    const next = stages[Math.min(currentStage + 1, stages.length - 1)].id;
    setDeliveryStatus(next);
    if (next === "delivered") setNotice("Add delivery confirmation below to complete this preview delivery.");
  };

  const finishDelivery = () => {
    if (!recipient.trim()) {
      setNotice("Enter the recipient's name before saving proof.");
      return;
    }
    setProofSaved(true);
    setNotice("Proof of delivery saved in this preview. No backend record was created.");
  };

  const navItems: { id: AgentTab; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Home", icon: <Compass size={19} /> },
    { id: "tasks", label: "My tasks", icon: <ClipboardList size={19} /> },
    { id: "history", label: "History", icon: <Clock3 size={19} /> },
    { id: "profile", label: "Profile", icon: <UserRound size={19} /> },
  ];

  return (
    <div className="min-h-screen bg-[#f5f7fb] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0d62f1] text-white"><Truck size={21} /></div>
            <div><p className="text-[15px] font-bold tracking-tight">ClickClickBuy</p><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-slate-400">Delivery partner</p></div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`hidden rounded-full px-3 py-1.5 text-[11px] font-semibold sm:inline-flex ${online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}><span className={`mr-1.5 mt-1 h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />{online ? "Online" : "Offline"}</span>
            <button onClick={() => setShowNotifications((value) => !value)} aria-label="Notifications" className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"><Bell size={19} /><span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" /></button>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e7efff] text-xs font-bold text-[#0d62f1]">AO</div>
          </div>
        </div>
        {showNotifications && <div className="absolute right-4 top-[60px] w-[min(340px,calc(100vw-32px))] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"><div className="flex items-center justify-between"><p className="text-sm font-semibold">Notifications</p><button onClick={() => setShowNotifications(false)} aria-label="Close notifications"><X size={16} /></button></div><div className="mt-3 rounded-xl bg-blue-50 p-3"><p className="text-xs font-semibold text-blue-900">New delivery assignments</p><p className="mt-1 text-xs leading-5 text-blue-800">You have {offered.length} assignment offers waiting for your response.</p><p className="mt-2 text-[10px] text-blue-600">Preview notification · just now</p></div><p className="mt-3 text-[10px] text-slate-400">Push notifications will be connected in a later phase.</p></div>}
      </header>

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 pb-28 pt-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:pb-10">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e7efff] text-sm font-bold text-[#0d62f1]">AO</div><div className="min-w-0"><p className="truncate text-sm font-semibold">Ada Okafor</p><p className="text-[11px] text-slate-500">Delivery agent</p></div></div><button onClick={() => setOnline((value) => !value)} className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${online ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}><span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />{online ? "You're online" : "You're offline"}</button></div>
            <nav className="mt-5 space-y-1">{navItems.map((item) => <button key={item.id} onClick={() => { setTab(item.id); setActiveJobId(null); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${tab === item.id ? "bg-[#eaf1ff] text-[#0d62f1]" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}>{item.icon}{item.label}{item.id === "tasks" && <span className="ml-auto rounded-full bg-blue-100 px-2 py-0.5 text-[10px] text-blue-700">{offered.length + accepted.length}</span>}</button>)}</nav>
            <div className="mt-6 rounded-2xl bg-[#10213f] p-4 text-white"><ShieldCheck size={20} className="text-blue-300" /><p className="mt-3 text-xs font-semibold">Your safety matters</p><p className="mt-1 text-[11px] leading-5 text-blue-100/70">Need help with a delivery? Contact the dispatch team.</p><button className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-white"><MessageCircle size={14} /> Contact dispatch</button></div>
          </div>
        </aside>

        <main className="min-w-0">
          {notice && <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs text-blue-800"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={14} /></button></div>}

          {activeJob ? (
            <div className="space-y-4">
              <button onClick={() => setActiveJobId(null)} className="flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={15} /> Back to my tasks</button>
              <div className="rounded-2xl bg-[#10213f] p-5 text-white sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-blue-100">Active delivery</span><span className="text-xs text-blue-100/70">{activeJob.order}</span></div>
                <p className="mt-5 text-2xl font-bold">{activeJob.customer}</p><p className="mt-1 text-sm text-blue-100/70">{activeJob.address}, {activeJob.area}</p>
                <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-white/10 p-3"><p className="text-[10px] text-blue-100/60">Delivery window</p><p className="mt-1 text-sm font-semibold">{activeJob.window}</p></div><div className="rounded-xl bg-white/10 p-3"><p className="text-[10px] text-blue-100/60">Distance</p><p className="mt-1 text-sm font-semibold">{activeJob.distance}</p></div></div>
                <div className="mt-4 flex gap-2"><a href={`tel:${activeJob.phone.replaceAll(" ", "")}`} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-3 py-3 text-xs font-semibold text-slate-900"><Phone size={15} /> Call customer</a><button onClick={() => setNotice("Navigation is a preview. A maps provider will be connected later.")} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#286df0] px-3 py-3 text-xs font-semibold text-white"><Navigation size={15} /> Navigate</button></div>
              </div>

              <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5">
                <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold">Delivery progress</h2><p className="mt-1 text-xs text-slate-500">Update each step as you complete it.</p></div><span className="text-xs font-semibold text-[#0d62f1]">{Math.max(currentStage + 1, 1)} of 5</span></div>
                <div className="mt-5 space-y-0">{stages.map((stage, index) => <div key={stage.id} className="relative flex gap-3 pb-5 last:pb-0"><div className="flex flex-col items-center"><div className={`z-10 flex h-7 w-7 items-center justify-center rounded-full ${index < currentStage ? "bg-emerald-500 text-white" : index === currentStage ? "bg-[#0d62f1] text-white" : "bg-slate-100 text-slate-400"}`}>{index < currentStage ? <Check size={14} /> : <span className="text-[10px] font-bold">{index + 1}</span>}</div>{index < stages.length - 1 && <div className={`absolute top-7 h-[calc(100%-28px)] w-px ${index < currentStage ? "bg-emerald-300" : "bg-slate-200"}`} />}</div><div className="min-w-0 flex-1"><p className={`text-xs font-semibold ${index <= currentStage ? "text-slate-900" : "text-slate-400"}`}>{stage.label}</p><p className="mt-1 text-[11px] text-slate-500">{stage.helper}</p></div>{index === currentStage && stage.id !== "delivered" && <button onClick={advanceStage} className="self-center rounded-lg bg-[#0d62f1] px-3 py-2 text-[10px] font-semibold text-white hover:bg-blue-700">Update</button>}</div>)}</div>
              </section>

              {deliveryStatus === "delivered" && <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5"><div className="flex items-center gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={19} /></div><div><h2 className="text-sm font-bold">Proof of delivery</h2><p className="text-[11px] text-slate-500">Record who received the package.</p></div></div><label className="mt-4 block text-xs font-semibold text-slate-700">Recipient name</label><input value={recipient} onChange={(event) => setRecipient(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[#0d62f1]" /><label className="mt-4 block text-xs font-semibold text-slate-700">Delivery note (optional)</label><textarea value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} rows={2} placeholder="Add any delivery notes..." className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#0d62f1]" /><div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => setNotice("Camera capture will be connected later. This is a visual placeholder only.")} className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-semibold text-slate-600"><Camera size={16} /> Add photo</button><button onClick={() => setNotice("Signature capture will be connected later. This is a visual placeholder only.")} className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-semibold text-slate-600"><CheckCircle2 size={16} /> Capture signature</button></div><button onClick={finishDelivery} disabled={proofSaved} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0d62f1] px-4 py-3 text-xs font-semibold text-white disabled:bg-emerald-600">{proofSaved ? <><Check size={15} /> Proof saved in preview</> : "Save proof of delivery"}</button></section>}
            </div>
          ) : tab === "home" ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-medium text-slate-500">{greeting},</p><h1 className="mt-1 text-2xl font-bold tracking-tight">Ada <span className="text-[#0d62f1]">Okafor</span></h1><p className="mt-1 text-xs text-slate-500">Here's your delivery overview for today.</p></div><button onClick={() => setOnline((value) => !value)} className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${online ? "bg-emerald-50 text-emerald-700" : "bg-slate-900 text-white"}`}>{online ? "● You're online" : "Go online"}</button></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><p className="text-[11px] text-slate-500">Today's deliveries</p><p className="mt-2 text-2xl font-bold">8</p><p className="mt-1 text-[10px] text-emerald-600">+2 from yesterday</p></div><div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><p className="text-[11px] text-slate-500">Completed</p><p className="mt-2 text-2xl font-bold">6</p><p className="mt-1 text-[10px] text-slate-400">75% completion</p></div><div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><p className="text-[11px] text-slate-500">In progress</p><p className="mt-2 text-2xl font-bold">{accepted.length}</p><p className="mt-1 text-[10px] text-blue-600">Active assignments</p></div><div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><p className="text-[11px] text-slate-500">Rating</p><p className="mt-2 text-2xl font-bold">4.9<span className="text-sm text-amber-500"> ★</span></p><p className="mt-1 text-[10px] text-slate-400">Customer feedback</p></div></div>
              <section><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-bold">New assignment offers</h2><p className="mt-1 text-xs text-slate-500">Review and respond to each delivery request.</p></div><button onClick={() => setTab("tasks")} className="text-xs font-semibold text-[#0d62f1]">View all</button></div>{offered.length ? <div className="space-y-3">{offered.map((job) => <article key={job.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">New assignment</span><span className="text-[10px] text-slate-400">{job.order}</span></div><div className="mt-3 flex items-start justify-between gap-3"><div><h3 className="text-sm font-bold">{job.customer}</h3><p className="mt-1 text-xs text-slate-500">{job.address}, {job.area}</p></div><span className="shrink-0 text-xs font-semibold text-slate-700">{job.distance}</span></div><div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-500"><span className="flex items-center gap-1.5"><Package size={13} />{job.items}</span><span className="flex items-center gap-1.5"><Clock3 size={13} />{job.window}</span></div><div className="mt-4 flex gap-2"><button onClick={() => updateJob(job.id, "declined")} className="flex-1 rounded-xl border border-slate-200 px-3 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50">Decline</button><button onClick={() => { updateJob(job.id, "accepted"); openJob({ ...job, status: "accepted" }); }} className="flex-1 rounded-xl bg-[#0d62f1] px-3 py-3 text-xs font-semibold text-white hover:bg-blue-700">Accept assignment</button></div></article>)}</div> : <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200/70"><CheckCircle2 className="mx-auto text-emerald-500" /><p className="mt-2 text-sm font-semibold">You're all caught up</p><p className="mt-1 text-xs text-slate-500">New assignment offers will appear here.</p></div>}</section>
              <section className="rounded-2xl bg-[#10213f] p-5 text-white"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold text-blue-100">Need assistance?</p><p className="mt-1 text-sm font-bold">Dispatch support is here for you.</p></div><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10"><MessageCircle size={20} /></div></div><button onClick={() => setNotice("Dispatch support contact will be connected when the backend workflow is implemented.")} className="mt-4 flex items-center gap-2 text-xs font-semibold text-blue-200">Contact dispatch <ArrowRight size={14} /></button></section>
            </div>
          ) : tab === "tasks" ? (
            <div className="space-y-5"><div><h1 className="text-2xl font-bold">My tasks</h1><p className="mt-1 text-xs text-slate-500">Manage assignment offers and active deliveries.</p></div><section><h2 className="mb-3 text-sm font-bold">Waiting for your response <span className="ml-1 text-slate-400">({offered.length})</span></h2><div className="space-y-3">{offered.map((job) => <div key={job.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"><p className="text-xs font-bold">{job.order} · {job.customer}</p><p className="mt-1 text-xs text-slate-500">{job.address}, {job.area}</p><div className="mt-3 flex gap-2"><button onClick={() => updateJob(job.id, "declined")} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold">Decline</button><button onClick={() => { updateJob(job.id, "accepted"); openJob({ ...job, status: "accepted" }); }} className="flex-1 rounded-xl bg-[#0d62f1] py-2.5 text-xs font-semibold text-white">Accept</button></div></div>)}</div></section><section><h2 className="mb-3 text-sm font-bold">Accepted deliveries <span className="ml-1 text-slate-400">({accepted.length})</span></h2>{accepted.length ? accepted.map((job) => <button key={job.id} onClick={() => openJob(job)} className="mb-2 flex w-full items-center justify-between rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200/70"><div><p className="text-xs font-bold">{job.order} · {job.customer}</p><p className="mt-1 text-[11px] text-slate-500">{job.area}</p></div><ChevronRight size={17} className="text-slate-400" /></button>) : <p className="rounded-xl bg-white p-4 text-xs text-slate-500 ring-1 ring-slate-200/70">No accepted deliveries yet.</p>}</section></div>
          ) : tab === "history" ? (
            <div><h1 className="text-2xl font-bold">Delivery history</h1><p className="mt-1 text-xs text-slate-500">Your recently completed deliveries.</p><div className="mt-5 space-y-2">{history.map((item) => <div key={item.order} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"><div className="min-w-0"><p className="text-xs font-bold">{item.order} · {item.customer}</p><p className="mt-1 text-[11px] text-slate-500">{item.area} · {item.date}</p></div><span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">{item.status}</span></div>)}</div></div>
          ) : (
            <div><h1 className="text-2xl font-bold">My profile</h1><p className="mt-1 text-xs text-slate-500">Your delivery account and preferences.</p><div className="mt-5 rounded-2xl bg-white p-5 ring-1 ring-slate-200/70"><div className="flex items-center gap-4"><div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e7efff] text-lg font-bold text-[#0d62f1]">AO</div><div><p className="text-base font-bold">Ada Okafor</p><p className="mt-1 text-xs text-slate-500">Internal delivery agent · Abuja</p></div></div><div className="mt-5 divide-y divide-slate-100 text-xs"><div className="flex justify-between py-3"><span className="text-slate-500">Phone number</span><span className="font-semibold">+234 803 100 2201</span></div><div className="flex justify-between py-3"><span className="text-slate-500">Assigned hub</span><span className="font-semibold">Wuse, Abuja</span></div><div className="flex justify-between py-3"><span className="text-slate-500">Vehicle</span><span className="font-semibold">Motorcycle</span></div></div></div><button onClick={() => setOnline((value) => !value)} className="mt-4 w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold">{online ? "Set availability to offline" : "Set availability to online"}</button></div>
          )}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur lg:hidden"><div className="mx-auto flex max-w-lg items-center justify-around">{navItems.map((item) => <button key={item.id} onClick={() => { setTab(item.id); setActiveJobId(null); }} className={`flex min-w-[64px] flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[10px] font-semibold ${tab === item.id ? "text-[#0d62f1]" : "text-slate-400"}`}>{item.icon}{item.label}{item.id === "tasks" && <span className="absolute ml-7 -mt-1 rounded-full bg-rose-500 px-1.5 text-[9px] text-white">{offered.length + accepted.length}</span>}</button>)}</div></nav>
      <div className="mx-auto hidden max-w-6xl px-6 pb-5 text-center text-[10px] text-slate-400 lg:block">Agent workspace preview · Sample data only · Not connected to live dispatch services</div>
    </div>
  );
}
