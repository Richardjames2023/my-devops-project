"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Archive, CheckCheck, Clock3, Headphones, MessageCircle, Paperclip, Search, Send, ShoppingBag, UserRound, X } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import { createStaffChatRealtimeSocket, joinStaffChatRealtimeConversation, leaveStaffChatRealtimeConversation } from "@/lib/staff-chat-realtime";
import { mergeInboxConversations, resolveInboxSelectedId } from "@/lib/inbox-conversation-state";
import { claimStaffConversation, closeStaffConversation, reassignStaffConversation, getStaffChatAgents, getStaffChatEvents, getStaffConversation, heartbeatStaffChatPresence, listStaffConversations, markStaffConversationRead, replyToStaffConversation, replyToStaffConversationWithAttachments, updateStaffChatPresence, StaffChatRequestError, type StaffChatConversation, type StaffChatStatus } from "@/lib/staff-chat";

type Queue = "waiting" | "active" | "closed";
type ListFilter = "all" | "unread" | "unassigned" | "mine";
type PresencePreference = "AVAILABLE" | "BUSY" | "AWAY";
type Message = { id: string; sender: "customer" | "agent" | "system"; text: string; time: string; attachments?: Array<{ id: string; originalName: string; mimeType: string; sizeBytes: number }> };
type Conversation = {
  id: string; customer: string; initials: string; email: string; preview: string;
  time: string; lastMessageAt: string; customerLastActivityAt: string | null; customerLastSeenAt: string | null; customerConnected: boolean; handoverSummary: string | null; queue: Queue; assignedTo: string | null; order: { number: string; status: string; total: string; currency: string; placed: string } | null;
  messages: Message[]; unreadCount: number; assignedAgentId: string | null; customerType: "REGISTERED_CUSTOMER" | "GUEST"; phone: string | null;
};

const queueLabels: Record<Queue, string> = { waiting: "Waiting", active: "Active", closed: "Closed" };

const toQueue = (status: StaffChatStatus): Queue =>
  status === "WAITING_FOR_AGENT" ? "waiting" : status === "HUMAN_ACTIVE" ? "active" : "closed";
const toStatus = (status: Queue): StaffChatStatus =>
  status === "waiting" ? "WAITING_FOR_AGENT" : status === "active" ? "HUMAN_ACTIVE" : "CLOSED";
const formatTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const age = Date.now() - date.getTime();
  if (age < 60_000) return "Just now";
  if (age < 3_600_000) return Math.floor(age / 60_000) + " min ago";
  if (age < 86_400_000) return Math.floor(age / 3_600_000) + " hr ago";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const formatClock = (value: string) => new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const mapConversation = (item: StaffChatConversation): Conversation => {
  const name = item.customerIdentity?.name?.trim() || "Guest customer";
  const parts = name.split(/\s+/).filter(Boolean);
  const order = item.order ? {
    number: item.order.orderNumber,
    status: item.order.status,
    total: Number(item.order.totalAmount).toLocaleString(),
    currency: item.order.currency,
    placed: new Date(item.order.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }),
  } : null;
  const latest = item.messages?.[0];
  const customerLastSeenAt = item.customerPresence?.[0]?.lastSeenAt ?? null;
  return {
    id: item.id,
    customer: name,
    initials: parts.slice(0, 2).map(part => part[0]).join("").toUpperCase() || "GC",
    email: item.customerIdentity?.email || "No email provided",
    preview: latest?.content || "No messages yet",
    time: formatTime(item.lastMessageAt),
    lastMessageAt: item.lastMessageAt,
    customerLastActivityAt: item.customerLastActivityAt ?? null,
    customerLastSeenAt,
    customerConnected: Boolean(customerLastSeenAt && Date.now() - new Date(customerLastSeenAt).getTime() < 60_000),
    handoverSummary: item.handoverSummary ?? null,
    queue: toQueue(item.status),
    assignedTo: item.assignedAgent ? [item.assignedAgent.firstName, item.assignedAgent.lastName].filter(Boolean).join(" ") : null,
    assignedAgentId: item.assignedAgentId,
    customerType: item.customerIdentity?.type || "GUEST",
    phone: item.customerIdentity?.phone || null,
    order,
    messages: latest ? [{ id: latest.id, sender: latest.senderType === "AGENT" ? "agent" : latest.senderType === "SYSTEM" ? "system" : "customer", text: latest.content, time: formatClock(latest.createdAt), attachments: latest.attachments ?? [] }] : [],
    unreadCount: item.unreadCount || 0,
  };
};

function InboxAttachment({ conversationId, file, load, onOpen }: {
  conversationId: string;
  file: { id: string; originalName: string; mimeType: string; sizeBytes: number };
  load: (url: string) => Promise<Response>;
  onOpen: (conversationId: string, attachmentId: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.mimeType.startsWith("image/")) return;
    let active = true;
    let objectUrl: string | null = null;
    void load(`/api/v1/staff/chat/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(file.id)}`)
      .then(async response => {
        if (!response.ok) return;
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setPreviewUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => undefined);
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [conversationId, file.id, file.mimeType, load]);
  return previewUrl
    ? <button type="button" onClick={() => onOpen(conversationId, file.id)} className="mt-2 block max-w-[280px] overflow-hidden rounded-xl border border-border bg-background text-left"><img src={previewUrl} alt={file.originalName} className="block max-h-52 w-full object-cover"/><span className="block truncate px-3 py-2 text-[10px] text-muted-foreground">{file.originalName}</span></button>
    : <button type="button" onClick={() => onOpen(conversationId, file.id)} className="mt-2 flex max-w-[280px] items-center gap-3 rounded-xl border border-border bg-background/80 px-3 py-2 text-left"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-muted text-[9px] font-bold">{file.mimeType === "application/pdf" ? "PDF" : "FILE"}</span><span className="min-w-0"><span className="block truncate text-[11px] font-medium">{file.originalName}</span><span className="text-[9px] text-muted-foreground">{(file.sizeBytes / 1024).toFixed(0)} KB</span></span></button>;
}

export default function InboxPage() {
  const { staff, request, ready, accessToken } = useStaffSession();
  const staffId = staff?.id ?? null;
  const isBusinessOwner = Boolean(staff?.roles?.some(role => role.name === "BUSINESS_OWNER"));
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [customerTyping, setCustomerTyping] = useState(false);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingIndicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const socketRef = useRef<ReturnType<typeof createStaffChatRealtimeSocket> | null>(null);
  const [counts, setCounts] = useState({ waiting: 0, active: 0, closed: 0 });
  const [queue, setQueue] = useState<Queue>("waiting");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState("Connecting to the support inbox…");
  const [showOrder, setShowOrder] = useState(true);
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [sort, setSort] = useState<"NEWEST" | "OLDEST">("NEWEST");
  const [pageSize, setPageSize] = useState(20);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const nextCursorRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [presencePreference, setPresencePreference] = useState<PresencePreference>("AWAY");
  const [presenceReady, setPresenceReady] = useState(false);
  const [agentLimit, setAgentLimit] = useState(3);
  const [agentActiveCount, setAgentActiveCount] = useState(0);
  const [chatAgents, setChatAgents] = useState<Array<{ id: string; firstName: string; lastName: string; status: string; isOnline: boolean; activeConversationCount: number; maxConcurrentConversations: number }>>([]);
  const [reassignMenuOpen, setReassignMenuOpen] = useState(false);
  const reassignMenuRef = useRef<HTMLDivElement>(null);
  const [atLatestMessage, setAtLatestMessage] = useState(true);
  const [showLatestButton, setShowLatestButton] = useState(false);
  const messageEndRef = useRef<HTMLDivElement>(null);
  const messageContainerRef = useRef<HTMLDivElement>(null);
  const pendingScrollRestoreRef = useRef<{ conversationId: string; scrollHeight: number; scrollTop: number } | null>(null);
  const eventSequenceRef = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  const inboxActivityRef = useRef<{ scope: string; conversations: Map<string, { unreadCount: number; customer: string }> } | null>(null);

  const assignment = listFilter === "unassigned" ? "UNASSIGNED" : listFilter === "mine" ? "MINE" : "ALL";
  const scrollToLatest = useCallback((behavior: ScrollBehavior = "smooth") => {
    messageEndRef.current?.scrollIntoView({ behavior, block: "end" });
    setAtLatestMessage(true);
    setShowLatestButton(false);
  }, []);

  const loadInbox = useCallback(async (options: { append?: boolean; quiet?: boolean; clearSelection?: boolean } = {}) => {
    if (!ready || !staff?.id) return;
    if (!options.quiet) setLoading(true);
    try {
      const result = await listStaffConversations(request, {
        status: toStatus(queue),
        search,
        assignment,
        unreadOnly: listFilter === "unread",
        sort,
        ...(options.append && nextCursorRef.current ? { cursor: nextCursorRef.current } : {}),
      });
      const mapped = result.items.map(mapConversation);
      const scope = JSON.stringify({ queue, search, assignment, listFilter, sort });
      const previousActivity = inboxActivityRef.current;
      if (options.quiet && previousActivity?.scope === scope) {
        // Only alert for unread messages authored by the customer, and only
        // when the staff member is not already viewing that conversation.
        const customerMessage = mapped.find(item => {
          const previous = previousActivity.conversations.get(item.id);
          const latestMessage = item.messages[0];
          const isCustomerMessage = latestMessage?.sender === "customer";
          const hasNewUnreadActivity = item.unreadCount > (previous?.unreadCount ?? 0);
          return item.id !== selectedIdRef.current && isCustomerMessage &&
            (previous ? hasNewUnreadActivity : item.unreadCount > 0);
        });
        if (customerMessage) {
          setNotice(`New customer message from ${customerMessage.customer}`);
        }
      }
      const nextActivity = new Map(previousActivity?.scope === scope ? previousActivity.conversations : []);
      for (const item of mapped) {
        nextActivity.set(item.id, { unreadCount: item.unreadCount, customer: item.customer });
      }
      inboxActivityRef.current = { scope, conversations: nextActivity };
      setConversations(current => mergeInboxConversations(current, mapped, options));
      setCounts(result.counts);
      nextCursorRef.current = result.nextCursor;
      setNextCursor(result.nextCursor);
      setSelectedId(current => options.clearSelection ? null : resolveInboxSelectedId(current, mapped.map(item => item.id), options));
      if (!options.quiet) setNotice("Connected · live support inbox");
    } catch (error) {
      if (!options.quiet) setNotice(error instanceof Error ? error.message : "Unable to load support conversations.");
    } finally {
      if (!options.quiet) setLoading(false);
    }
  }, [ready, staff?.id, request, queue, search, assignment, listFilter, sort]);

  const revokeConversationAccess = useCallback((conversationId: string) => {
    setConversations(current => current.filter(item => item.id !== conversationId));
    setSelectedId(current => current === conversationId ? null : current);
    setDraft("");
    setReplyFiles([]);
    setMessageCursor(null);
    setHasOlderMessages(false);
    setReassignMenuOpen(false);
    setNotice("This conversation is no longer assigned to you, so its customer details are no longer available.");
  }, []);

  useEffect(() => {
    if (!notice || notice === "Connecting to the support inbox…" || notice === "Connected · live support inbox") return;
    const timer = window.setTimeout(() => setNotice(""), 4_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!reassignMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !reassignMenuRef.current?.contains(event.target)) setReassignMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReassignMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [reassignMenuOpen]);

  useEffect(() => {
    if (!ready || !staffId) return;
    // Search is sent to the backend; the debounce avoids a request per keystroke.
    const timer = window.setTimeout(() => { void loadInbox(); }, 250);
    return () => window.clearTimeout(timer);
  }, [ready, staffId, loadInbox]);

  const refreshChatAgents = useCallback(async () => {
    const { agents } = await getStaffChatAgents(request);
    setChatAgents(agents);
    const mine = agents.find(agent => agent.id === staffId);
    if (mine) {
      setAgentLimit(mine.maxConcurrentConversations);
      setAgentActiveCount(mine.activeConversationCount);
    }
    return agents;
  }, [request, staffId]);

  useEffect(() => {
    if (!ready || !staffId) return;
    let active = true;
    if (!isBusinessOwner) {
      void heartbeatStaffChatPresence(request).then(({ presence }) => {
        if (!active) return;
        setPresencePreference(presence.status);
        setPresenceReady(true);
        setAgentLimit(presence.maxConcurrentConversations);
      }).catch(() => {
        if (active) setPresenceReady(true);
      });
      void refreshChatAgents().catch(() => undefined);
      const timer = window.setInterval(() => {
        void refreshChatAgents().catch(() => undefined);
      }, 8_000);
      return () => {
        active = false;
        window.clearInterval(timer);
      };
    }
    const refresh = async () => {
      try {
        const agents = await refreshChatAgents();
        if (!active) return;
        const mine = agents.find(agent => agent.id === staffId);
        if (mine) setPresencePreference(mine.status === "OFFLINE" ? "AWAY" : mine.status);
        setPresenceReady(true);
      } catch (error) {
        if (active) setNotice(error instanceof Error ? error.message : "Unable to load agent availability.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      void refreshChatAgents().catch(error => {
        if (active) setNotice(error instanceof Error ? error.message : "Unable to refresh agent availability.");
      });
    }, 8_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ready, staffId, isBusinessOwner, request, refreshChatAgents]);

  useEffect(() => {
    if (!ready || !staffId) return;
    const heartbeat = () => { void heartbeatStaffChatPresence(request).catch(() => undefined); };
    heartbeat();
    const timer = window.setInterval(heartbeat, 25_000);
    return () => window.clearInterval(timer);
  }, [ready, staffId, request]);

  useEffect(() => {
    if (!ready || !staffId) return;
    const timer = window.setInterval(() => { void loadInbox({ quiet: true }); }, 8_000);
    return () => window.clearInterval(timer);
  }, [ready, staffId, loadInbox]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    setCustomerTyping(false);
    eventSequenceRef.current = 0;
    setMessageCursor(null);
    setHasOlderMessages(false);
    setLoadingOlderMessages(false);
    if (!selectedId || !ready || !staffId) return;
    let active = true;
    const loadDetail = async () => {
      try {
        const detail = await getStaffConversation(request, selectedId);
        if (!active || selectedIdRef.current !== selectedId) return;
        setMessageCursor(detail.messagePagination.nextCursor);
        setHasOlderMessages(detail.messagePagination.hasMore);
        const messages: Message[] = detail.messages.map(message => ({
          id: message.id,
          sender: message.senderType === "AGENT" ? "agent" : message.senderType === "SYSTEM" ? "system" : "customer",
          text: message.content,
          time: formatClock(message.createdAt),
          attachments: message.attachments ?? [],
        }));
        const name = detail.customerIdentity?.name?.trim() || "Guest customer";
        const parts = name.split(/\s+/).filter(Boolean);
        const order = detail.order ? {
          number: detail.order.orderNumber,
          status: detail.order.status,
          total: Number(detail.order.totalAmount).toLocaleString(),
          currency: detail.order.currency,
          placed: new Date(detail.order.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }),
        } : null;
        setConversations(current => current.map(item => item.id === selectedId ? {
          ...item,
          customer: name,
          initials: parts.slice(0, 2).map(part => part[0]).join("").toUpperCase() || "GC",
          email: detail.customerIdentity?.email || "No email provided",
          phone: detail.customerIdentity?.phone || null,
          customerType: detail.customerIdentity?.type || "GUEST",
          assignedAgentId: detail.assignedAgentId,
          assignedTo: detail.assignedAgent ? [detail.assignedAgent.firstName, detail.assignedAgent.lastName].filter(Boolean).join(" ") : null,
          queue: toQueue(detail.status),
          order,
          messages,
          preview: messages[messages.length - 1]?.text || "No messages yet",
          time: formatTime(detail.lastMessageAt),
          lastMessageAt: detail.lastMessageAt,
        } : item));
        await markStaffConversationRead(request, selectedId);
        if (active) {
          setConversations(current => current.map(item => item.id === selectedId ? { ...item, unreadCount: 0 } : item));
          if (listFilter === "unread") void loadInbox({ clearSelection: true });
        }
      } catch (error) {
        if (!active) return;
        if (error instanceof StaffChatRequestError && (error.status === 403 || error.status === 404)) {
          revokeConversationAccess(selectedId);
          return;
        }
        setNotice(error instanceof Error ? error.message : "Unable to load this conversation.");
      }
    };
    void loadDetail();
    return () => { active = false; };
  }, [selectedId, ready, staffId, request, listFilter, loadInbox, revokeConversationAccess]);

  useEffect(() => {
    if (!ready || !staffId || !accessToken) {
      setSocketConnected(false);
      return;
    }

    const socket = createStaffChatRealtimeSocket(accessToken);
    socketRef.current = socket;
    const handleConnect = () => setSocketConnected(true);
    const handleDisconnect = () => setSocketConnected(false);

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleDisconnect);
    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleDisconnect);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      setSocketConnected(false);
    };
  }, [ready, staffId, accessToken]);

  useEffect(() => {
    if (!selectedId || !ready || !staffId) return;
    let active = true;
    let joined = false;
    let syncing = false;
    const socket = socketRef.current;

    const refreshSelectedConversation = async () => {
      let detail;
      try {
        detail = await getStaffConversation(request, selectedId);
      } catch (error) {
        if (error instanceof StaffChatRequestError && (error.status === 403 || error.status === 404)) {
          revokeConversationAccess(selectedId);
        }
        throw error;
      }
      if (!active || selectedIdRef.current !== selectedId) return;

      const messages: Message[] = detail.messages.map(message => ({
        id: message.id,
        sender: message.senderType === "AGENT" ? "agent" : message.senderType === "SYSTEM" ? "system" : "customer",
        text: message.content,
        time: formatClock(message.createdAt),
        attachments: message.attachments ?? [],
      }));

      setConversations(current => current.map(item => {
        if (item.id !== selectedId) return item;
        const existingIds = new Set(item.messages.map(message => message.id));
        const mergedMessages = [...item.messages, ...messages.filter(message => !existingIds.has(message.id))];
        return {
          ...item,
          messages: mergedMessages,
          preview: mergedMessages[mergedMessages.length - 1]?.text || item.preview,
          queue: toQueue(detail.status),
          assignedAgentId: detail.assignedAgentId,
          assignedTo: detail.assignedAgent
            ? [detail.assignedAgent.firstName, detail.assignedAgent.lastName].filter(Boolean).join(" ")
            : null,
          time: formatTime(detail.lastMessageAt),
          lastMessageAt: detail.lastMessageAt,
        };
      }));
      void loadInbox({ quiet: true });
    };

    const syncFromRest = async () => {
      if (!active || syncing) return;
      syncing = true;
      try {
        const events = await getStaffChatEvents(request, selectedId, eventSequenceRef.current);
        if (!active) return;
        if (events.items.length) {
          eventSequenceRef.current = Math.max(eventSequenceRef.current, events.lastSequence);
          await refreshSelectedConversation();
        }
      } catch {
        // REST polling remains the recovery path while the socket is unavailable.
      } finally {
        syncing = false;
      }
    };

    const handleRealtimeEvent = (payload: { conversationId?: string }) => {
      if (!active || payload?.conversationId !== selectedId) return;
      void refreshSelectedConversation().catch(() => undefined);
      void getStaffChatEvents(request, selectedId, eventSequenceRef.current)
        .then(events => { if (active) eventSequenceRef.current = Math.max(eventSequenceRef.current, events.lastSequence); })
        .catch(() => undefined);
    };

    if (socket && socketConnected && socket.connected) {
      socket.on("chat:message:new", handleRealtimeEvent);
      socket.on("chat:conversation:status", handleRealtimeEvent);
      socket.on("chat:conversation:assigned", handleRealtimeEvent);
      const handleTyping = (payload: { conversationId?: string; actorType?: string; isTyping?: boolean }) => {
        if (payload?.conversationId !== selectedId || payload.actorType !== "CUSTOMER") return;
        setCustomerTyping(Boolean(payload.isTyping));
        if (typingIndicatorTimerRef.current) clearTimeout(typingIndicatorTimerRef.current);
        if (payload.isTyping) typingIndicatorTimerRef.current = setTimeout(() => setCustomerTyping(false), 4_000);
      };
      socket.on("chat:typing", handleTyping);

      void joinStaffChatRealtimeConversation(socket, selectedId).then(acknowledgement => {
        if (!active) {
          if (acknowledgement.ok) leaveStaffChatRealtimeConversation(socket, selectedId);
          return;
        }
        joined = acknowledgement.ok;
        if (joined) void syncFromRest();
      });
    }

    void syncFromRest();
    const timer = window.setInterval(() => {
      if (!joined) void syncFromRest();
    }, 3_000);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (socket) {
        socket.emit("chat:typing", { conversationId: selectedId, isTyping: false });
        socket.off("chat:message:new", handleRealtimeEvent);
        socket.off("chat:conversation:status", handleRealtimeEvent);
        socket.off("chat:conversation:assigned", handleRealtimeEvent);
        socket.off("chat:typing");
        if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
        if (typingIndicatorTimerRef.current) clearTimeout(typingIndicatorTimerRef.current);
        if (joined) leaveStaffChatRealtimeConversation(socket, selectedId);
      }
    };
  }, [selectedId, ready, staffId, request, loadInbox, socketConnected, revokeConversationAccess]);

  useEffect(() => { setReplyFiles([]); }, [selectedId]);

  const selected = conversations.find(c => c.id === selectedId) ?? null;
  const aiFollowUpSuggestion = selected?.handoverSummary?.match(/Suggested follow-up message:\s*([\\s\\S]*?)(?:\\n[A-Z][^\\n]*:|$)/i)?.[1]?.trim();
  const effectivePresence = presencePreference === "AVAILABLE" && agentActiveCount >= agentLimit ? "BUSY" : presencePreference;
  const visible = conversations.slice(0, pageSize);
  const previousLatestMessageRef = useRef<{ conversationId: string | null; messageId: string | null }>({ conversationId: null, messageId: null });
  const latestMessageId = selected?.messages[selected.messages.length - 1]?.id ?? null;

  useLayoutEffect(() => {
    const pending = pendingScrollRestoreRef.current;
    const container = messageContainerRef.current;
    if (!pending || !container || pending.conversationId !== selected?.id) return;
    container.scrollTop = pending.scrollTop + (container.scrollHeight - pending.scrollHeight);
    pendingScrollRestoreRef.current = null;
  }, [selected?.id, selected?.messages.length]);

  useEffect(() => {
    const conversationId = selected?.id ?? null;
    const previous = previousLatestMessageRef.current;
    const switchedConversation = previous.conversationId !== conversationId;
    const receivedNewMessage = !switchedConversation && latestMessageId !== null && latestMessageId !== previous.messageId;

    if (switchedConversation) {
      if (conversationId) scrollToLatest("auto");
      else setShowLatestButton(false);
    } else if (receivedNewMessage) {
      if (atLatestMessage) scrollToLatest("smooth");
      else setShowLatestButton(true);
    }

    previousLatestMessageRef.current = { conversationId, messageId: latestMessageId };
  }, [selected?.id, latestMessageId, atLatestMessage, scrollToLatest]);

  const runAction = async (action: () => Promise<unknown>, success: string) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await action();
      setNotice(success);
      await Promise.all([
        loadInbox({ quiet: true }),
        refreshChatAgents().catch(() => undefined),
      ]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The action could not be completed.");
    } finally {
      setActionBusy(false);
    }
  };
  const claim = () => {
    if (!selected) return;
    void runAction(async () => {
      await claimStaffConversation(request, selected.id);
      setQueue("active");
      setListFilter("mine");
      setDraft("");
      setSelectedId(selected.id);
      await getStaffConversation(request, selected.id);
    }, "Conversation claimed successfully.");
  };
  const reassign = (targetAgentId: string) => {
    if (!selected || selected.queue !== "active" || !targetAgentId) return;
    setReassignMenuOpen(false);
    void runAction(async () => {
      await reassignStaffConversation(request, selected.id, targetAgentId);
      const detail = await getStaffConversation(request, selected.id);
      setConversations(current => current.map(item => item.id === selected.id ? {
        ...item,
        assignedAgentId: detail.assignedAgentId,
        assignedTo: detail.assignedAgent ? [detail.assignedAgent.firstName, detail.assignedAgent.lastName].filter(Boolean).join(" ") : null,
      } : item));
      await loadInbox({ quiet: true });
    }, "Conversation reassigned successfully.");
  };
  const close = () => {
    if (!selected) return;
    void runAction(async () => {
      await closeStaffConversation(request, selected.id);
      setQueue("closed");
      setListFilter("all");
    }, "Conversation closed.");
  };
  const sendReply = () => {
    if (!selected || (!draft.trim() && replyFiles.length === 0) || selected.queue !== "active") return;
    const content = draft.trim();
    void runAction(async () => {
      if (replyFiles.length) await replyToStaffConversationWithAttachments(request, selected.id, content, crypto.randomUUID(), replyFiles);
      else await replyToStaffConversation(request, selected.id, content, crypto.randomUUID());
      setDraft("");
      socketRef.current?.emit("chat:typing", { conversationId: selected.id, isTyping: false });
      setReplyFiles([]);
      const detail = await getStaffConversation(request, selected.id);
      const messages: Message[] = detail.messages.map(message => ({
        id: message.id,
        sender: message.senderType === "AGENT" ? "agent" : message.senderType === "SYSTEM" ? "system" : "customer",
        text: message.content,
        time: formatClock(message.createdAt),
          attachments: message.attachments ?? [],
      }));
      setConversations(current => current.map(item => {
        if (item.id !== selected.id) return item;
        const existingIds = new Set(item.messages.map(message => message.id));
        const mergedMessages = [...item.messages, ...messages.filter(message => !existingIds.has(message.id))];
        return { ...item, messages: mergedMessages, preview: content };
      }));
    }, "Reply sent to the customer.");
  };
  const openAttachment = async (conversationId: string, attachmentId: string) => {
    try {
      const response = await request(`/api/v1/staff/chat/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}`);
      if (!response.ok) throw new Error("Unable to open attachment.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.target = "_blank"; link.rel = "noreferrer"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to open attachment."); }
  };
  const selectQueue = (next: Queue) => {
    setQueue(next);
    setListFilter("all");
    setPageSize(20);
    nextCursorRef.current = null;
    setNextCursor(null);
    setSelectedId(null);
  };
  const selectConversation = (conversation: Conversation) => {
    setSelectedId(conversation.id);
    setConversations(current => current.map(item => item.id === conversation.id ? { ...item, unreadCount: 0 } : item));
  };
  const loadOlderMessages = async () => {
    if (!selectedId || !messageCursor || loadingOlderMessages) return;
    const conversationId = selectedId;
    setAtLatestMessage(false);
    setLoadingOlderMessages(true);
    try {
      const detail = await getStaffConversation(request, conversationId, messageCursor);
      if (selectedIdRef.current !== conversationId) return;
      const olderMessages: Message[] = detail.messages.map(message => ({
        id: message.id,
        sender: message.senderType === "AGENT" ? "agent" : message.senderType === "SYSTEM" ? "system" : "customer",
        text: message.content,
        time: formatClock(message.createdAt),
          attachments: message.attachments ?? [],
      }));
      const messageContainer = messageContainerRef.current;
      if (messageContainer) {
        pendingScrollRestoreRef.current = {
          conversationId,
          scrollHeight: messageContainer.scrollHeight,
          scrollTop: messageContainer.scrollTop,
        };
      }
      setConversations(current => current.map(item => {
        if (item.id !== conversationId) return item;
        const existingIds = new Set(item.messages.map(message => message.id));
        return { ...item, messages: [...olderMessages.filter(message => !existingIds.has(message.id)), ...item.messages] };
      }));
      setMessageCursor(detail.messagePagination.nextCursor);
      setHasOlderMessages(detail.messagePagination.hasMore);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to load earlier messages.");
    } finally {
      setLoadingOlderMessages(false);
    }
  };
  const changePresence = async (status: PresencePreference) => {
    try {
      const { presence } = await updateStaffChatPresence(request, status);
      setPresencePreference(presence.status);
      if (isBusinessOwner) await refreshChatAgents();
      setNotice("Availability updated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to update availability.");
    }
  };
  const badgeClass = (status: Queue) => status === "waiting" ? "bg-amber-500/10 text-amber-700" : status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-muted";

  return (
    <div className="mx-auto flex h-[calc(100dvh-5.5rem)] min-h-[650px] max-w-[1600px] flex-col gap-4 pb-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Headphones size={14}/> Customers <span>/</span> Support inbox</div><h1 className="text-2xl font-semibold tracking-tight">Support inbox</h1><p className="mt-1 text-sm text-muted-foreground">Customer conversations and order context in one workspace.</p></div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className={"h-2 w-2 rounded-full " + (effectivePresence === "AVAILABLE" ? "bg-emerald-500" : effectivePresence === "BUSY" ? "bg-amber-500" : "bg-muted-foreground/50")}/>
              <span className="text-xs font-medium">{effectivePresence === "AVAILABLE" ? "Available" : effectivePresence === "BUSY" ? "Busy" : "Away"}</span>
            </div>
            <span className="border-l border-border/70 pl-3 text-xs tabular-nums text-muted-foreground" aria-label={"Workload: " + agentActiveCount + " of " + agentLimit + " conversations"}>
              <span className="font-semibold text-foreground">{agentActiveCount} / {agentLimit}</span> <span className="hidden sm:inline">conversations</span>
            </span>
            <select aria-label="Chat availability" value={presencePreference} onChange={e=>void changePresence(e.target.value as PresencePreference)} className="ml-1 cursor-pointer rounded-md bg-background px-2 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <option value="AWAY">Away</option><option value="AVAILABLE">Available</option><option value="BUSY">Busy</option>
            </select>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Live support inbox</span>
        </div>
      </header>
      {presenceReady && presencePreference === "AWAY" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200" role="status"><span>You&apos;re Away and won&apos;t receive new conversations. Set yourself to Available when you&apos;re ready.</span><button onClick={()=>void changePresence("AVAILABLE")} className="shrink-0 rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700">Set Available</button></div>}
      {effectivePresence === "BUSY" && <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground" role="status">You&apos;re at your current workload limit. New conversations won&apos;t be assigned until capacity is available.</div>}
      {notice && notice !== "Connecting to the support inbox…" && notice !== "Connected · live support inbox" && <div className="pointer-events-none fixed right-6 top-20 z-[100] flex max-w-[min(420px,calc(100vw-3rem))] items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950 shadow-xl dark:border-blue-400/30 dark:bg-blue-950 dark:text-blue-50" role="status" aria-live="polite"><span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-blue-500"/><span className="min-w-0 flex-1">{notice}</span><button className="pointer-events-auto -mr-1 -mt-1 rounded-md p-1 text-blue-700 hover:bg-blue-100 hover:text-blue-950 dark:text-blue-200 dark:hover:bg-blue-900" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={13}/></button></div>}

      <section className="grid min-h-0 flex-1 overflow-hidden rounded-2xl bg-card md:grid-cols-[280px_minmax(320px,1fr)] xl:grid-cols-[280px_minmax(360px,1fr)_300px]">
        <aside className="flex min-h-0 flex-col border-r border-border/70">
          <div className="p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Conversations</h2></div>
            <div className="relative mt-3"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search conversations" className="h-9 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none placeholder:text-muted-foreground focus:bg-muted"/></div>
          </div>
          <div className="grid grid-cols-3 gap-1 px-3 pb-3">
            {(["waiting","active","closed"] as Queue[]).map(item=><button key={item} onClick={()=>selectQueue(item)} className={"rounded-lg px-2 py-2 text-center text-[11px] transition " + (queue===item ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted")}><span className="block">{queueLabels[item]}</span><span className="mt-0.5 block text-sm tabular-nums">{counts[item]}</span></button>)}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto px-3 pb-2">{(["all","unread","unassigned","mine"] as ListFilter[]).map(filter=><button key={filter} onClick={()=>{setListFilter(filter);setPageSize(20);nextCursorRef.current=null;setNextCursor(null);}} className={"shrink-0 rounded-full px-2.5 py-1.5 text-[10px] " + (listFilter===filter?"bg-muted font-semibold text-foreground":"text-muted-foreground hover:bg-muted/60")}>{filter==="all"?"All":filter==="unread"?"Unread":filter==="unassigned"?"Unassigned":"Assigned to me"}</button>)}</div>
          <div className="flex items-center justify-between gap-2 px-3 pb-3"><span className="text-[10px] text-muted-foreground">Sort by activity</span><select aria-label="Sort conversations" value={sort} onChange={e=>{setSort(e.target.value as "NEWEST" | "OLDEST");setPageSize(20);nextCursorRef.current=null;setNextCursor(null);}} className="max-w-[150px] rounded-lg bg-muted/60 px-2 py-1.5 text-[10px] outline-none"><option value="NEWEST">Newest first</option><option value="OLDEST">Oldest first</option></select></div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.map(c=><button key={c.id} onClick={()=>selectConversation(c)} className={"w-full border-t border-border/50 px-4 py-3 text-left transition hover:bg-muted/50 " + (selected?.id===c.id ? "bg-primary/5" : c.unreadCount>0 ? "bg-primary/[0.035]" : "")}>
              <div className="flex items-start gap-3"><span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{c.initials}{c.unreadCount>0&&<span aria-label="Unread messages" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-card"/>}</span><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className={"truncate text-xs " + (c.unreadCount>0 ? "font-bold text-foreground" : "font-semibold")}>{c.customer}</span><span className="shrink-0 text-[10px] text-muted-foreground">{c.time}</span></span><span className={"mt-1 block truncate text-[11px] " + (c.unreadCount>0 ? "font-medium text-foreground" : "text-muted-foreground")}>{c.preview}</span><span className="mt-2 flex items-center gap-2">{c.unreadCount>0&&<span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">{c.unreadCount}</span>}{c.order&&<span className="rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">{c.order.number}</span>}{c.assignedTo&&<span className="text-[9px] text-muted-foreground">· {c.assignedTo}</span>}</span></span></div>
            </button>)}
            {visible.length===0&&<div className="px-4 py-10 text-center text-xs text-muted-foreground">{loading ? "Loading conversations…" : "No conversations in this view."}</div>}
            {nextCursor&&<button onClick={()=>{setPageSize(n=>n+20);void loadInbox({append:true});}} disabled={loading} className="m-3 w-[calc(100%-1.5rem)] rounded-lg border border-border px-3 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted disabled:opacity-50">Load 20 more conversations</button>}
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-col">
          {selected ? <>
            {selected.queue === "active" && Date.now() - new Date(selected.customerLastActivityAt ?? selected.lastMessageAt).getTime() >= 5 * 60_000 && (
              <div className="border-b border-sky-200/70 bg-sky-500/[0.06] px-5 py-3 dark:border-sky-900/70">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">Agent follow-up suggested</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">No customer activity for {Math.floor((Date.now() - new Date(selected.customerLastActivityAt ?? selected.lastMessageAt).getTime()) / 60_000)} minutes. The customer is {selected.customerConnected ? "still connected" : "offline"}. Check whether they still need help before closing.</p>
                    <p className="mt-2 text-xs text-foreground">“Hi {selected.customer.split(" ")[0]}, I’m checking in to see whether you still need any help. I’m here if there’s anything else I can assist with.”</p>
                  </div>
                  <button type="button" onClick={() => setDraft(aiFollowUpSuggestion || `Hi ${selected.customer.split(" ")[0]}, I’m checking in to see whether you still need any help. I’m here if there’s anything else I can assist with.`)} className="shrink-0 rounded-lg border border-sky-300/70 px-3 py-2 text-[11px] font-medium text-sky-800 transition hover:bg-sky-500/10 dark:border-sky-800 dark:text-sky-300">Use suggestion</button>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{selected.initials}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold">{selected.customer}</span><span className="block truncate text-[11px] text-muted-foreground">{selected.email}</span><span className="mt-1 block text-[10px] text-muted-foreground">{selected.customerConnected ? "Customer online" : selected.customerLastSeenAt ? "Customer disconnected" : "Presence unavailable"}{selected.customerLastActivityAt ? " · Active " + formatTime(selected.customerLastActivityAt) : ""}</span></span></div>
              <div className="flex shrink-0 items-center gap-2">{isBusinessOwner&&selected.queue==="waiting"&&<button onClick={claim} disabled={actionBusy || effectivePresence !== "AVAILABLE"} className="rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40">Claim conversation</button>}{selected.queue==="active"&&(isBusinessOwner||selected.assignedAgentId===staffId)&&<><div className="relative" ref={reassignMenuRef}>
                  <button type="button" aria-label="Reassign conversation" aria-haspopup="menu" aria-expanded={reassignMenuOpen} onClick={()=>setReassignMenuOpen(open=>!open)} disabled={actionBusy} className="flex max-w-[190px] items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"><span>Reassign to…</span><span className={"text-[10px] text-muted-foreground transition-transform " + (reassignMenuOpen?"rotate-180":"")}>▾</span></button>
                  {reassignMenuOpen && <div role="menu" aria-label="Available support agents" className="absolute right-0 top-[calc(100%+8px)] z-50 max-h-72 w-64 overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl">
                    {chatAgents.filter(agent=>agent.id!==selected.assignedAgentId).length===0 ? <p className="px-3 py-3 text-xs text-muted-foreground">No other agents found.</p> : chatAgents.filter(agent=>agent.id!==selected.assignedAgentId).map(agent=>{const atCapacity=agent.activeConversationCount>=agent.maxConcurrentConversations;const eligible=agent.status==="AVAILABLE"&&agent.isOnline&&!atCapacity;const reason=!agent.isOnline?"Offline":agent.status!=="AVAILABLE"?(agent.status==="BUSY"?"Busy":"Away"):atCapacity?"At capacity":"Available";return <button type="button" role="menuitem" aria-disabled={!eligible} key={agent.id} disabled={!eligible} onClick={()=>reassign(agent.id)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-xs transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"><span className="min-w-0"><span className="block truncate font-medium text-foreground">{agent.firstName} {agent.lastName}</span><span className="mt-0.5 block text-[10px] text-muted-foreground">{reason}</span></span><span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[10px] tabular-nums text-muted-foreground">{agent.activeConversationCount} / {agent.maxConcurrentConversations}</span></button>;})}
                  </div>}
                </div>{selected.assignedAgentId===staffId&&<button onClick={close} disabled={actionBusy} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-40">Close</button>}</>}<button onClick={()=>setShowOrder(v=>!v)} className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-muted xl:hidden" aria-label="Toggle order context"><ShoppingBag size={15}/></button></div>
            </div>
            <div className="flex items-center gap-2 border-b border-border/50 px-5 py-2.5 text-[10px] text-muted-foreground"><span className={"rounded-full px-2 py-1 font-medium " + badgeClass(selected.queue)}>{queueLabels[selected.queue]}</span><span>·</span><span>{selected.assignedTo ? "Assigned to " + selected.assignedTo : "Unassigned"}</span><span className="ml-auto flex items-center gap-1"><Clock3 size={12}/> Updated {selected.time}</span></div>
            <div ref={messageContainerRef} onScroll={e=>{const el=e.currentTarget;const nearBottom=el.scrollHeight-el.scrollTop-el.clientHeight<80;setAtLatestMessage(nearBottom);if(nearBottom)setShowLatestButton(false);}} className="relative min-h-0 flex-1 space-y-4 overflow-y-auto bg-muted/20 px-5 py-5">
              {hasOlderMessages && <div className="flex justify-center"><button type="button" onClick={() => void loadOlderMessages()} disabled={loadingOlderMessages} className="rounded-full bg-card px-3 py-2 text-[11px] font-medium text-muted-foreground shadow-sm hover:bg-muted disabled:opacity-50">{loadingOlderMessages ? "Loading earlier messages…" : "Load earlier messages"}</button></div>}
              {selected.messages.map(m=><div key={m.id} className={"flex " + (m.sender==="customer" ? "justify-start" : m.sender==="agent" ? "justify-end" : "justify-center")}>{m.sender==="system"?<span className="rounded-full bg-muted px-3 py-1.5 text-[10px] text-muted-foreground">{m.text}</span>:<div className={"max-w-[82%] " + (m.sender==="agent" ? "items-end" : "items-start")}><div className={"rounded-2xl px-4 py-3 text-xs leading-relaxed " + (m.sender==="agent" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-card")}>{m.text}</div>{m.attachments?.map(file=><InboxAttachment key={file.id} conversationId={selected.id} file={file} load={request} onOpen={openAttachment}/>)}<span className="mt-1 flex items-center gap-1 px-1 text-[9px] text-muted-foreground">{m.time}{m.sender==="agent"&&<CheckCheck size={11}/>}</span></div>}</div>)}
              {customerTyping && <div className="flex justify-start" aria-live="polite"><span className="rounded-2xl rounded-bl-sm bg-card px-4 py-3 text-[11px] text-muted-foreground shadow-sm"><span className="mr-2 inline-flex gap-1 align-middle"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:120ms]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:240ms]"/></span>Customer is typing…</span></div>}
              <div ref={messageEndRef}/>
              {showLatestButton&&<button onClick={()=>scrollToLatest()} className="sticky bottom-2 left-1/2 z-10 mx-auto flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-[11px] font-medium shadow-lg">↓ New messages</button>}
            </div>
            <div className="border-t border-border/70 p-4">
              {selected.queue==="active"?<div className="flex items-center gap-2"><label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted" title="Attach up to 5 files"><Paperclip size={15}/><input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={e=>{const files=Array.from(e.target.files??[]);if(files.length>5||files.some(file=>file.size>=10*1024*1024)){setNotice("Choose up to 5 files, each smaller than 10 MB.");e.target.value="";return;}setReplyFiles(files);}} /></label><textarea value={draft} onChange={e=>{setDraft(e.target.value);const socket=socketRef.current;if(socket?.connected&&selected){socket.emit("chat:typing",{conversationId:selected.id,isTyping:e.target.value.trim().length>0});if(typingStopTimerRef.current)clearTimeout(typingStopTimerRef.current);if(e.target.value.trim())typingStopTimerRef.current=setTimeout(()=>socket.emit("chat:typing",{conversationId:selected.id,isTyping:false}),1500);}}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendReply();}}} rows={1} placeholder="Write a reply…" className="support-inbox-reply flex-1 resize-none rounded-xl bg-muted/60 text-xs outline-none focus:bg-muted"/><button disabled={(!draft.trim() && replyFiles.length===0) || actionBusy} onClick={sendReply} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-medium text-primary-foreground disabled:opacity-40"><Send size={14}/> Send</button></div>:<div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-3 text-xs text-muted-foreground"><span>{selected.queue==="closed"?"This conversation is closed.":"Claim this conversation to reply to the customer."}</span>{selected.queue==="waiting"&&<span className="font-medium text-primary">Awaiting agent</span>}</div>}
              <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground"><span>Enter to send · Shift + Enter for a new line</span><span>{replyFiles.length ? `${replyFiles.length} file(s) selected` : "Up to 5 files · less than 10 MB each"}</span></div>
            </div>
          </> : <div className="flex flex-1 flex-col items-center justify-center text-center text-muted-foreground"><MessageCircle size={28}/><p className="mt-3 text-sm font-medium">Select a conversation</p><p className="mt-1 text-xs">Choose a customer from the inbox to view the conversation.</p></div>}
        </main>

        <aside className={"min-h-0 flex-col border-l border-border/70 xl:flex " + (showOrder ? "flex" : "hidden")}>
          {selected ? <>
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-4"><h2 className="text-sm font-semibold">Customer context</h2><button onClick={()=>setShowOrder(false)} className="text-muted-foreground hover:text-foreground xl:hidden" aria-label="Hide customer context"><X size={15}/></button></div>
            <div className="space-y-5 overflow-y-auto p-4">
              <section><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><UserRound size={14}/> Customer</div><div className="rounded-xl bg-muted/40 p-3"><p className="text-xs font-semibold">{selected.customer}</p><p className="mt-1 break-all text-[10px] text-muted-foreground">{selected.email}</p><p className="mt-3 text-[10px] text-muted-foreground">Customer identity</p><p className="mt-1 text-xs">{selected.customerType === "REGISTERED_CUSTOMER" ? "Registered customer" : "Guest customer"}</p>{selected.phone && <p className="mt-2 text-[10px] text-muted-foreground">{selected.phone}</p>}</div></section>
              <section><div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-semibold"><ShoppingBag size={14}/> Linked order</div>{selected.order&&<span className="text-[9px] text-emerald-700">Linked</span>}</div>{selected.order?<div className="rounded-xl bg-muted/40 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">{selected.order.number}</span><span className="rounded-md bg-blue-500/10 px-2 py-1 text-[9px] font-medium text-blue-700">{selected.order.status}</span></div><p className="mt-3 text-[10px] text-muted-foreground">Order total</p><p className="mt-1 text-lg font-semibold tabular-nums">{selected.order.currency==="NGN"?"₦":selected.order.currency} {selected.order.total}</p><div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground"><span>Placed</span><span>{selected.order.placed}</span></div></div>:<div className="rounded-xl bg-muted/40 p-3 text-[11px] text-muted-foreground">No order is linked to this conversation.</div>}</section>
              {selected.handoverSummary && <section><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><MessageCircle size={14}/> AI handover summary</div><div className="rounded-xl bg-primary/[0.05] p-3 text-[11px] leading-relaxed text-foreground whitespace-pre-wrap">{selected.handoverSummary}</div></section>}
              <section><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><Archive size={14}/> Conversation details</div><div className="space-y-3 rounded-xl bg-muted/40 p-3 text-[10px]"><div className="flex justify-between gap-2"><span className="text-muted-foreground">Conversation ID</span><span className="font-mono">{selected.id}</span></div><div className="flex justify-between gap-2"><span className="text-muted-foreground">Assigned to</span><span>{selected.assignedTo??"Unassigned"}</span></div><div className="flex justify-between gap-2"><span className="text-muted-foreground">Status</span><span>{queueLabels[selected.queue]}</span></div></div></section>
            </div>
          </> : null}
        </aside>
      </section>
    </div>
  );
}
