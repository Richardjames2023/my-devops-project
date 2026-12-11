"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, CheckCheck, Clock3, Headphones, MessageCircle, Paperclip, Search, Send, ShoppingBag, UserRound, X } from "lucide-react";

type Queue = "waiting" | "active" | "closed";
type ListFilter = "all" | "unread" | "unassigned" | "mine";
type PresencePreference = "AVAILABLE" | "BUSY" | "AWAY";
type Message = { id: string; sender: "customer" | "agent" | "system"; text: string; time: string };
type Conversation = {
  id: string; customer: string; initials: string; email: string; preview: string;
  time: string; queue: Queue; assignedTo: string | null; order: { number: string; status: string; total: string; currency: string; placed: string } | null;
  messages: Message[]; unreadCount: number;
};

const initialConversations: Conversation[] = [
  { id: "chat-1042", customer: "Amara Okafor", initials: "AO", email: "amara.okafor@example.com", preview: "I wanted to know when my order will arrive.", time: "2 min ago", queue: "waiting", assignedTo: null, unreadCount: 2, order: { number: "CCB-10482", status: "PROCESSING", total: "62,500", currency: "NGN", placed: "7 Dec 2026" }, messages: [
    { id: "m1", sender: "system", text: "Conversation started · Order CCB-10482 linked", time: "10:42 AM" },
    { id: "m2", sender: "customer", text: "Hello, please can you help me with my order?", time: "10:43 AM" },
    { id: "m3", sender: "customer", text: "I wanted to know when my order will arrive.", time: "10:45 AM" },
  ]},
  { id: "chat-1041", customer: "Daniel Ibrahim", initials: "DI", email: "daniel.ibrahim@example.com", preview: "The payment went through but I can't see...", time: "18 min ago", queue: "waiting", assignedTo: null, unreadCount: 1, order: { number: "CCB-10481", status: "CONFIRMED", total: "118,000", currency: "NGN", placed: "7 Dec 2026" }, messages: [
    { id: "m4", sender: "customer", text: "The payment went through but I can't see the order in my account.", time: "10:21 AM" },
  ]},
  { id: "chat-1039", customer: "Zainab Bello", initials: "ZB", email: "zainab.bello@example.com", preview: "Thank you, that solves it.", time: "35 min ago", queue: "active", assignedTo: "You", unreadCount: 0, order: null, messages: [
    { id: "m5", sender: "customer", text: "Can I change the delivery address?", time: "9:58 AM" },
    { id: "m6", sender: "agent", text: "Absolutely. Please share the correct delivery address and I'll guide you through the next step.", time: "10:02 AM" },
    { id: "m7", sender: "customer", text: "Thank you, that solves it.", time: "10:08 AM" },
  ]},
  { id: "chat-1032", customer: "Emeka Obi", initials: "EO", email: "emeka.obi@example.com", preview: "I received the wrong item.", time: "Yesterday", queue: "closed", assignedTo: "Ada Okafor", unreadCount: 0, order: { number: "CCB-10465", status: "DELIVERED", total: "45,000", currency: "NGN", placed: "4 Dec 2026" }, messages: [
    { id: "m8", sender: "customer", text: "I received the wrong item.", time: "Yesterday · 2:12 PM" },
    { id: "m9", sender: "agent", text: "I'm sorry about that. I've shared the returns steps with you.", time: "Yesterday · 2:18 PM" },
  ]},
];
const queueLabels: Record<Queue, string> = { waiting: "Waiting", active: "Active", closed: "Closed" };

export default function InboxPage() {
  const [conversations, setConversations] = useState(initialConversations);
  const [queue, setQueue] = useState<Queue>("waiting");
  const [selectedId, setSelectedId] = useState("chat-1042");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("Preview mode · sample conversations");
  const [showOrder, setShowOrder] = useState(true);
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [pageSize, setPageSize] = useState(20);
  const [atLatestMessage, setAtLatestMessage] = useState(true);
  const [showLatestButton, setShowLatestButton] = useState(false);
  const [presencePreference, setPresencePreference] = useState<PresencePreference>("AWAY");
  const activeAssignedCount = conversations.filter(c => c.queue === "active" && c.assignedTo === "You").length;
  const effectivePresence = presencePreference === "AVAILABLE" && activeAssignedCount >= 3 ? "BUSY" : presencePreference;
  const messageEndRef = useRef<HTMLDivElement>(null);

  const scrollToLatest = (behavior: ScrollBehavior = "smooth") => {
    messageEndRef.current?.scrollIntoView({ behavior, block: "end" });
    setAtLatestMessage(true);
    setShowLatestButton(false);
  };

  const counts = useMemo(() => ({
    waiting: conversations.filter(c => c.queue === "waiting").length,
    active: conversations.filter(c => c.queue === "active").length,
    closed: conversations.filter(c => c.queue === "closed").length,
  }), [conversations]);
  const filtered = conversations.filter(c => c.queue === queue &&
    (!search.trim() || [c.customer, c.email, c.preview, c.order?.number ?? ""].some(v => v.toLowerCase().includes(search.toLowerCase()))) &&
    (listFilter === "all" || (listFilter === "unread" && c.unreadCount > 0) ||
      (listFilter === "unassigned" && !c.assignedTo) || (listFilter === "mine" && c.assignedTo === "You")));
  const visible = filtered.slice(0, pageSize);
  const selected = conversations.find(c => c.id === selectedId && c.queue === queue) ?? visible[0] ?? null;
  const previousConversationId = useRef<string | null>(null);
  useEffect(() => {
    const switchedConversation = previousConversationId.current !== (selected?.id ?? null);
    if (switchedConversation || atLatestMessage) scrollToLatest(switchedConversation ? "auto" : "smooth");
    else setShowLatestButton(true);
    previousConversationId.current = selected?.id ?? null;
  }, [selected?.id, selected?.messages.length, atLatestMessage]);
  const updateConversation = (id: string, updater: (c: Conversation) => Conversation) =>
    setConversations(current => current.map(c => c.id === id ? updater(c) : c));

  const claim = () => {
    if (!selected) return;
    updateConversation(selected.id, c => ({ ...c, queue: "active", assignedTo: "You" }));
    setQueue("active");
    setNotice("You claimed " + selected.customer + "'s conversation. Preview only — no backend action was sent.");
  };
  const close = () => {
    if (!selected) return;
    updateConversation(selected.id, c => ({ ...c, queue: "closed" }));
    setQueue("closed");
    setNotice("Conversation closed in the local preview.");
  };
  const sendReply = () => {
    if (!selected || !draft.trim() || selected.queue !== "active") return;
    const message: Message = { id: "local-" + Date.now(), sender: "agent", text: draft.trim(), time: "Just now" };
    updateConversation(selected.id, c => ({ ...c, preview: message.text, time: "Just now", messages: [...c.messages, message] }));
    setDraft("");
    setNotice("Reply added to the local preview. It has not been sent to a customer.");
  };
  const selectQueue = (next: Queue) => {
    setQueue(next);
    setListFilter("all");
    setPageSize(20);
    const first = conversations.find(c => c.queue === next);
    if (first) setSelectedId(first.id);
  };
  const selectConversation = (conversation: Conversation) => {
    setSelectedId(conversation.id);
    updateConversation(conversation.id, c => ({ ...c, unreadCount: 0 }));
  };
  const badgeClass = (status: Queue) => status === "waiting" ? "bg-amber-500/10 text-amber-700" : status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-muted";

  return (
    <div className="mx-auto flex h-[calc(100dvh-5.5rem)] min-h-[650px] max-w-[1600px] flex-col gap-4 pb-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Headphones size={14}/> Customers <span>/</span> Support inbox</div><h1 className="text-2xl font-semibold tracking-tight">Support inbox</h1><p className="mt-1 text-sm text-muted-foreground">Customer conversations and order context in one workspace.</p></div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
            <span className={"h-2 w-2 rounded-full " + (effectivePresence === "AVAILABLE" ? "bg-emerald-500" : effectivePresence === "BUSY" ? "bg-amber-500" : "bg-muted-foreground/50")}/>
            <span className="text-xs font-medium">{effectivePresence === "AVAILABLE" ? "Available" : effectivePresence === "BUSY" ? "Busy" : "Away"}</span>
            <select aria-label="Chat availability" value={presencePreference} onChange={e=>setPresencePreference(e.target.value as PresencePreference)} className="ml-1 rounded-md bg-background px-2 py-1.5 text-xs outline-none">
              <option value="AWAY">Away</option><option value="AVAILABLE">Available</option><option value="BUSY">Busy</option>
            </select>
          </div>
          <span className="rounded-full bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">Preview mode · sample data</span>
        </div>
      </header>
      {presencePreference === "AWAY" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200" role="status"><span>You&apos;re Away and won&apos;t receive new conversations. Set yourself to Available when you&apos;re ready.</span><button onClick={()=>setPresencePreference("AVAILABLE")} className="shrink-0 rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700">Set Available</button></div>}
      {effectivePresence === "BUSY" && <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground" role="status">You&apos;re at your preview workload limit. New conversations won&apos;t be assigned until capacity is available.</div>}
      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground" role="status"><span>{notice}</span><button onClick={() => setNotice("Preview mode · sample conversations")} aria-label="Dismiss notice"><X size={14}/></button></div>

      <section className="grid min-h-0 flex-1 overflow-hidden rounded-2xl bg-card md:grid-cols-[280px_minmax(320px,1fr)] xl:grid-cols-[280px_minmax(360px,1fr)_300px]">
        <aside className="flex min-h-0 flex-col border-r border-border/70">
          <div className="p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Conversations</h2></div>
            <div className="relative mt-3"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search conversations" className="h-9 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none placeholder:text-muted-foreground focus:bg-muted"/></div>
          </div>
          <div className="grid grid-cols-3 gap-1 px-3 pb-3">
            {(["waiting","active","closed"] as Queue[]).map(item=><button key={item} onClick={()=>selectQueue(item)} className={"rounded-lg px-2 py-2 text-center text-[11px] transition " + (queue===item ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted")}><span className="block">{queueLabels[item]}</span><span className="mt-0.5 block text-sm tabular-nums">{counts[item]}</span></button>)}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto px-3 pb-3">{(["all","unread","unassigned","mine"] as ListFilter[]).map(filter=><button key={filter} onClick={()=>{setListFilter(filter);setPageSize(20);}} className={"shrink-0 rounded-full px-2.5 py-1.5 text-[10px] " + (listFilter===filter?"bg-muted font-semibold text-foreground":"text-muted-foreground hover:bg-muted/60")}>{filter==="all"?"All":filter==="unread"?"Unread":filter==="unassigned"?"Unassigned":"Assigned to me"}</button>)}</div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.map(c=><button key={c.id} onClick={()=>selectConversation(c)} className={"w-full border-t border-border/50 px-4 py-3 text-left transition hover:bg-muted/50 " + (selected?.id===c.id ? "bg-primary/5" : "")}>
              <div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{c.initials}</span><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-semibold">{c.customer}</span><span className="shrink-0 text-[10px] text-muted-foreground">{c.time}</span></span><span className="mt-1 block truncate text-[11px] text-muted-foreground">{c.preview}</span><span className="mt-2 flex items-center gap-2">{c.unreadCount>0&&<span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">{c.unreadCount}</span>}{c.order&&<span className="rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">{c.order.number}</span>}{c.assignedTo&&<span className="text-[9px] text-muted-foreground">· {c.assignedTo}</span>}</span></span></div>
            </button>)}
            {visible.length===0&&<div className="px-4 py-10 text-center text-xs text-muted-foreground">No conversations in this view.</div>}
            {filtered.length>visible.length&&<button onClick={()=>setPageSize(n=>n+20)} className="m-3 w-[calc(100%-1.5rem)] rounded-lg border border-border px-3 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted">Load 20 more · {filtered.length-visible.length} remaining</button>}
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-col">
          {selected ? <>
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{selected.initials}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold">{selected.customer}</span><span className="block truncate text-[11px] text-muted-foreground">{selected.email}</span></span></div>
              <div className="flex shrink-0 items-center gap-2">{selected.queue==="waiting"&&<button onClick={claim} className="rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90">Claim conversation</button>}{selected.queue==="active"&&<button onClick={close} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted">Close</button>}<button onClick={()=>setShowOrder(v=>!v)} className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-muted xl:hidden" aria-label="Toggle order context"><ShoppingBag size={15}/></button></div>
            </div>
            <div className="flex items-center gap-2 border-b border-border/50 px-5 py-2.5 text-[10px] text-muted-foreground"><span className={"rounded-full px-2 py-1 font-medium " + badgeClass(selected.queue)}>{queueLabels[selected.queue]}</span><span>·</span><span>{selected.assignedTo ? "Assigned to " + selected.assignedTo : "Unassigned"}</span><span className="ml-auto flex items-center gap-1"><Clock3 size={12}/> Updated {selected.time}</span></div>
            <div onScroll={e=>{const el=e.currentTarget;const nearBottom=el.scrollHeight-el.scrollTop-el.clientHeight<80;setAtLatestMessage(nearBottom);if(nearBottom)setShowLatestButton(false);}} className="relative min-h-0 flex-1 space-y-4 overflow-y-auto bg-muted/20 px-5 py-5">
              <div className="mx-auto max-w-md rounded-lg bg-background px-3 py-2 text-center text-[10px] text-muted-foreground">Preview conversation · sample content only</div>
              {selected.messages.map(m=><div key={m.id} className={"flex " + (m.sender==="customer" ? "justify-start" : m.sender==="agent" ? "justify-end" : "justify-center")}>{m.sender==="system"?<span className="rounded-full bg-muted px-3 py-1.5 text-[10px] text-muted-foreground">{m.text}</span>:<div className={"max-w-[82%] " + (m.sender==="agent" ? "items-end" : "items-start")}><div className={"rounded-2xl px-4 py-3 text-xs leading-relaxed " + (m.sender==="agent" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-card")}>{m.text}</div><span className="mt-1 flex items-center gap-1 px-1 text-[9px] text-muted-foreground">{m.time}{m.sender==="agent"&&<CheckCheck size={11}/>}</span></div>}</div>)}
              <div ref={messageEndRef}/>
              {showLatestButton&&<button onClick={()=>scrollToLatest()} className="sticky bottom-2 left-1/2 z-10 mx-auto flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-[11px] font-medium shadow-lg">↓ New messages</button>}
            </div>
            <div className="border-t border-border/70 p-4">
              {selected.queue==="active"?<div className="flex items-end gap-2"><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendReply();}}} rows={2} placeholder="Write a reply…" className="min-h-[44px] flex-1 resize-none rounded-xl bg-muted/60 px-3 py-3 text-xs outline-none focus:bg-muted"/><button disabled={!draft.trim()} onClick={sendReply} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-medium text-primary-foreground disabled:opacity-40"><Send size={14}/> Send</button></div>:<div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-3 text-xs text-muted-foreground"><span>{selected.queue==="closed"?"This conversation is closed.":"Claim this conversation to reply to the customer."}</span>{selected.queue==="waiting"&&<span className="font-medium text-primary">Awaiting agent</span>}</div>}
              <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground"><span>Enter to send · Shift + Enter for a new line</span><span className="flex items-center gap-1"><Paperclip size={11}/> Attachments not enabled in preview</span></div>
            </div>
          </> : <div className="flex flex-1 flex-col items-center justify-center text-center text-muted-foreground"><MessageCircle size={28}/><p className="mt-3 text-sm font-medium">Select a conversation</p><p className="mt-1 text-xs">Choose a customer from the inbox to view the conversation.</p></div>}
        </main>

        <aside className={"min-h-0 flex-col border-l border-border/70 xl:flex " + (showOrder ? "flex" : "hidden")}>
          {selected ? <>
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-4"><h2 className="text-sm font-semibold">Customer context</h2><button onClick={()=>setShowOrder(false)} className="text-muted-foreground hover:text-foreground xl:hidden" aria-label="Hide customer context"><X size={15}/></button></div>
            <div className="space-y-5 overflow-y-auto p-4">
              <section><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><UserRound size={14}/> Customer</div><div className="rounded-xl bg-muted/40 p-3"><p className="text-xs font-semibold">{selected.customer}</p><p className="mt-1 break-all text-[10px] text-muted-foreground">{selected.email}</p><p className="mt-3 text-[10px] text-muted-foreground">Customer identity</p><p className="mt-1 text-xs">Registered customer</p></div></section>
              <section><div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-semibold"><ShoppingBag size={14}/> Linked order</div>{selected.order&&<span className="text-[9px] text-emerald-700">Linked</span>}</div>{selected.order?<div className="rounded-xl bg-muted/40 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">{selected.order.number}</span><span className="rounded-md bg-blue-500/10 px-2 py-1 text-[9px] font-medium text-blue-700">{selected.order.status}</span></div><p className="mt-3 text-[10px] text-muted-foreground">Order total</p><p className="mt-1 text-lg font-semibold tabular-nums">{selected.order.currency==="NGN"?"₦":selected.order.currency} {selected.order.total}</p><div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground"><span>Placed</span><span>{selected.order.placed}</span></div></div>:<div className="rounded-xl bg-muted/40 p-3 text-[11px] text-muted-foreground">No order is linked to this conversation.</div>}</section>
              <section><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><Archive size={14}/> Conversation details</div><div className="space-y-3 rounded-xl bg-muted/40 p-3 text-[10px]"><div className="flex justify-between gap-2"><span className="text-muted-foreground">Conversation ID</span><span className="font-mono">{selected.id}</span></div><div className="flex justify-between gap-2"><span className="text-muted-foreground">Assigned to</span><span>{selected.assignedTo??"Unassigned"}</span></div><div className="flex justify-between gap-2"><span className="text-muted-foreground">Status</span><span>{queueLabels[selected.queue]}</span></div></div></section>
            </div>
          </> : null}
        </aside>
      </section>
    </div>
  );
}
