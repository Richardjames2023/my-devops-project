"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { Bot, Headphones, MessageCircle, Minimize2, Paperclip, Send, ShieldCheck, X } from "lucide-react";
import { apiRequest, getAccessToken, getApiOrigin, restoreAuthSession } from "@/lib/api/client";

type ChatStatus = "BOT_ACTIVE" | "WAITING_FOR_AGENT" | "HUMAN_ACTIVE" | "CLOSED";
type ChatMessage = {
  id: string;
  senderType: "CUSTOMER" | "BOT" | "AGENT" | "SYSTEM";
  content: string;
  createdAt: string;
  attachments?: Array<{ id: string; originalName: string; mimeType: string; sizeBytes: number }>;
};
type Conversation = { id: string; status: ChatStatus; orderId?: string | null; followUpPromptedAt?: string | null; followUpDismissedAt?: string | null; resolutionConfirmedAt?: string | null };
type ApiEnvelope<T> = { data: T };
type MessagePage = { items: ChatMessage[]; nextCursor: string | null };
type RealtimePage = {
  items: Array<{ sequence: number; event: string; payload: unknown }>;
  nextCursor: number | null;
  lastSequence: number;
  currentSequence: number;
  hasMore: boolean;
};
type ChatSocket = Socket;

const statusCopy: Record<ChatStatus, string> = {
  BOT_ACTIVE: "AI assistant",
  WAITING_FOR_AGENT: "Waiting for customer care",
  HUMAN_ACTIVE: "Connected to customer care",
  CLOSED: "Conversation closed",
};

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ChatMessage>;
  return typeof item.id === "string" &&
    typeof item.content === "string" &&
    typeof item.senderType === "string" &&
    typeof item.createdAt === "string";
}

function SelectedCustomerChatFile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <span className="ccb-chat-selected-file">{previewUrl ? <img src={previewUrl} alt=""/> : <b>{file.type === "application/pdf" ? "PDF" : "FILE"}</b>}<span>{file.name}</span><button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} title="Remove attachment"><X size={13}/></button></span>;
}

function CustomerChatAttachment({ conversationId, file, onOpen }: {
  conversationId: string;
  file: { id: string; originalName: string; mimeType: string; sizeBytes: number };
  onOpen: (attachmentId: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.mimeType.startsWith("image/")) return;
    let active = true;
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const authenticated = await restoreAuthSession();
        const token = authenticated ? getAccessToken() : null;
        const response = await fetch(`${getApiOrigin()}/api/v1/chat/conversations/${conversationId}/attachments/${file.id}`, {
          credentials: "include",
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        });
        if (!response.ok) return;
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setPreviewUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      } catch { /* Keep the accessible attachment card when preview loading fails. */ }
    })();
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [conversationId, file.id, file.mimeType]);
  if (previewUrl) return <button type="button" className="ccb-chat-image-attachment" onClick={() => onOpen(file.id)} aria-label={`Open image ${file.originalName}`}><img src={previewUrl} alt={file.originalName}/><span>{file.originalName}</span></button>;
  return <button type="button" className="ccb-chat-attachment" onClick={() => onOpen(file.id)}><span>{file.mimeType === "application/pdf" ? "PDF" : "FILE"}</span><span>{file.originalName}</span><small>{(file.sizeBytes / 1024).toFixed(0)} KB</small></button>;
}

export default function CustomerSupportChat({ orderId, guestOrderAccessToken }: { orderId?: string; guestOrderAccessToken?: string }) {
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [connection, setConnection] = useState<"connecting" | "connected" | "offline">("offline");
  const [assistantTyping, setAssistantTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState("");
  const [followUpDismissed, setFollowUpDismissed] = useState(false);
  const [contextOrderId, setContextOrderId] = useState(orderId);
  const [contextGuestOrderToken, setContextGuestOrderToken] = useState(guestOrderAccessToken);
  const socketRef = useRef<ChatSocket | null>(null);
  const sequenceRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const addMessage = useCallback((message: ChatMessage) => {
    setMessages((current) => current.some((item) => item.id === message.id)
      ? current
      : [...current, message].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
  }, []);

  const syncEvents = useCallback(async (conversationId: string) => {
    const authenticated = await restoreAuthSession();
    const requestOptions = { credentials: "include" as const, ...(authenticated ? { authenticated: true } : {}) };
    let cursor = sequenceRef.current;
    let hasMore = true;
    while (hasMore) {
      const response = await apiRequest<ApiEnvelope<RealtimePage>>(
        `/chat/conversations/${conversationId}/events?after=${cursor}&limit=100`,
        requestOptions,
      );
      const page = response.data;
      for (const event of page.items) {
        if (event.sequence <= sequenceRef.current) continue;
        const payload = event.payload as Record<string, unknown> | null;
        if (event.event === "chat:message:new" && payload && isChatMessage(payload)) {
          addMessage(payload);
        } else if (event.event === "chat:conversation:status" && payload &&
          typeof payload.status === "string" &&
          ["BOT_ACTIVE", "WAITING_FOR_AGENT", "HUMAN_ACTIVE", "CLOSED"].includes(payload.status)) {
          setConversation((current) => current
            ? { ...current, status: payload.status as ChatStatus }
            : current);
        }
        sequenceRef.current = event.sequence;
      }
      cursor = page.lastSequence;
      hasMore = page.hasMore;
      if (!page.items.length) hasMore = false;
    }
  }, [addMessage]);

  const loadConversation = useCallback(async () => {
    setStarting(true);
    setError("");
    try {
      const authenticated = await restoreAuthSession();
      if (!authenticated) {
        const session = await apiRequest<{ guestSession?: { expiresAt: string } | null }>(
          "/guest-session/status",
          { credentials: "include" },
        );
        if (!session.guestSession) {
          await apiRequest("/guest-session", { method: "POST", credentials: "include" });
        }
      }
      const requestOptions = { credentials: "include" as const, ...(authenticated ? { authenticated: true } : {}) };
      const list = await apiRequest<ApiEnvelope<{ items: Conversation[] }>>(
        "/chat/conversations?limit=20",
        requestOptions,
      );
      let active = list.data.items.find((item) =>
        item.status !== "CLOSED" && (!contextOrderId || item.orderId === contextOrderId),
      ) ?? null;
      if (!active) {
        const created = await apiRequest<ApiEnvelope<{ conversation: Conversation }>>(
          "/chat/conversations",
          {
            method: "POST",
            credentials: "include",
            ...(authenticated ? { authenticated: true } : {}),
            ...(contextOrderId ? { body: { orderId: contextOrderId } } : {}),
            ...(contextGuestOrderToken ? { headers: { "x-guest-order-token": contextGuestOrderToken } } : {}),
          },
        );
        active = created.data.conversation;
      }
      setConversation(active);
      setFollowUpDismissed(false);
      const history = await apiRequest<ApiEnvelope<MessagePage>>(
        `/chat/conversations/${active.id}/messages?limit=50`,
        requestOptions,
      );
      setMessages(history.data.items);
      sequenceRef.current = 0;
      await syncEvents(active.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't start support chat. Please try again.");
    } finally {
      setStarting(false);
    }
  }, [syncEvents, contextOrderId, contextGuestOrderToken]);

  useEffect(() => {
    const handleOpenSupport = (event: Event) => {
      const detail = (event as CustomEvent<{ orderId?: string; guestOrderAccessToken?: string }>).detail;
      if (!detail?.orderId) return;
      setContextOrderId(detail.orderId);
      setContextGuestOrderToken(detail.guestOrderAccessToken);
      setConversation(null);
      setMessages([]);
      setOpen(true);
    };
    window.addEventListener("ccb:open-support-chat", handleOpenSupport);
    return () => window.removeEventListener("ccb:open-support-chat", handleOpenSupport);
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadConversation();
  }, [open, loadConversation]);

  useEffect(() => {
    if (!open || !conversation) return;
    let cancelled = false;
    const accessToken = getAccessToken();
    const socket = io(getApiOrigin(), {
      withCredentials: true,
      ...(accessToken ? { auth: { accessToken } } : {}),
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;
    setConnection("connecting");
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let lastActivityReport = 0;
    const reportActivity = () => {
      if (!socket.connected || Date.now() - lastActivityReport < 10_000) return;
      lastActivityReport = Date.now();
      socket.emit("chat:customer:activity", { conversationId: conversation.id });
    };
    const reportHeartbeat = () => {
      if (socket.connected) socket.emit("chat:customer:heartbeat", { conversationId: conversation.id });
    };
    socket.on("connect", () => {
      if (cancelled) return;
      setConnection("connected");
      socket.emit("chat:conversation:join", { conversationId: conversation.id }, (ack: { ok?: boolean; error?: string }) => {
        if (!ack?.ok) {
          setError(ack?.error ?? "Unable to join the support conversation.");
          return;
        }
        reportHeartbeat();
        heartbeatTimer = setInterval(reportHeartbeat, 20_000);
        void syncEvents(conversation.id).catch(() => setError("Some recent chat updates could not be loaded."));
      });
    });
    socket.on("disconnect", () => {
      setConnection("offline");
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    });
    window.addEventListener("pointerdown", reportActivity, { passive: true });
    window.addEventListener("keydown", reportActivity);
    window.addEventListener("scroll", reportActivity, { passive: true });
    socket.on("connect_error", () => setConnection("offline"));
    socket.on("chat:message:new", (message: unknown) => {
      if (isChatMessage(message)) addMessage(message);
    });
    socket.on("chat:typing", (payload: { conversationId?: string; actorType?: string; isTyping?: boolean }) => {
      if (payload?.conversationId !== conversation.id || (payload.actorType !== "AGENT" && payload.actorType !== "BOT")) return;
      setAssistantTyping(Boolean(payload.isTyping));
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      // Agent typing can be refreshed by periodic typing events. A bot's
      // generation can legitimately take longer than four seconds; its
      // state is cleared by the matching server completion event.
      if (payload.actorType === "AGENT" && payload.isTyping) {
        typingTimerRef.current = setTimeout(() => setAssistantTyping(false), 4_000);
      }
    });
    socket.on("chat:conversation:status", (payload: { status?: string }) => {
      if (payload?.status && ["BOT_ACTIVE", "WAITING_FOR_AGENT", "HUMAN_ACTIVE", "CLOSED"].includes(payload.status)) {
        setConversation((current) => current ? { ...current, status: payload.status as ChatStatus } : current);
      }
    });
    return () => {
      cancelled = true;
      socket.removeAllListeners();
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
      socket.emit("chat:typing", { conversationId: conversation.id, isTyping: false });
      window.removeEventListener("pointerdown", reportActivity);
      window.removeEventListener("keydown", reportActivity);
      window.removeEventListener("scroll", reportActivity);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [open, conversation, addMessage, syncEvents]);

  // Socket.IO provides immediate delivery; this REST fallback recovers replies
  // if the customer temporarily loses the socket or misses a broadcast.
  useEffect(() => {
    if (!open || !conversation) return;
    let active = true;
    const refreshMessages = async () => {
      try {
        const authenticated = await restoreAuthSession();
        const history = await apiRequest<ApiEnvelope<MessagePage>>(
          `/chat/conversations/${conversation.id}/messages?limit=50`,
          { credentials: "include", ...(authenticated ? { authenticated: true } : {}) },
        );
        if (!active) return;
        history.data.items.forEach(addMessage);
      } catch {
        // Keep the live transcript visible; the next poll or socket reconnect retries.
      }
    };
    void refreshMessages();
    const timer = setInterval(() => { void refreshMessages(); }, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, conversation?.id, addMessage]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const socket = socketRef.current;
    if (!conversation || !socket?.connected || conversation.status === "CLOSED") return;
    socket.emit("chat:typing", { conversationId: conversation.id, isTyping: value.trim().length > 0 });
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    if (value.trim()) typingStopTimerRef.current = setTimeout(() => {
      socket.emit("chat:typing", { conversationId: conversation.id, isTyping: false });
    }, 1_500);
  };

  const send = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if ((!content && selectedFiles.length === 0) || !conversation || busy || conversation.status === "CLOSED") return;
    setBusy(true);
    setError("");
    setDraft("");
    socketRef.current?.emit("chat:typing", { conversationId: conversation.id, isTyping: false });
    // The message endpoint waits for AI generation before returning. Show the
    // assistant's thinking state locally as soon as the request is submitted,
    // rather than relying on a realtime event arriving first.
    const waitingForBot = conversation.status === "BOT_ACTIVE";
    if (waitingForBot) setAssistantTyping(true);
    let accepted = false;
    try {
      const authenticated = await restoreAuthSession();
      const requestOptions = {
        credentials: "include" as const,
        ...(authenticated ? { authenticated: true } : {}),
      };
      const hasFiles = selectedFiles.length > 0;
      const form = new FormData();
      form.set("content", content);
      form.set("clientMessageId", crypto.randomUUID());
      selectedFiles.forEach(file => form.append("files", file));
      const response = await apiRequest<ApiEnvelope<{ message: ChatMessage; automation?: { status: string; botMessage?: ChatMessage } }>>(
        hasFiles ? `/chat/conversations/${conversation.id}/attachments` : `/chat/conversations/${conversation.id}/messages`,
        {
          method: "POST",
          ...requestOptions,
          body: hasFiles ? form : { content, clientMessageId: form.get("clientMessageId") },
        },
      );
      accepted = true;
      setSelectedFiles([]);
      addMessage(response.data.message);

      if (response.data.automation?.botMessage) {
        addMessage(response.data.automation.botMessage);
        const latest = await apiRequest<ApiEnvelope<{ conversation: Conversation }>>(
          `/chat/conversations/${conversation.id}`,
          requestOptions,
        );
        setConversation(latest.data.conversation);
      }
      if (response.data.automation?.status === "HANDOFF_RECOMMENDED") {
        setConversation((current) => current ? { ...current, status: "WAITING_FOR_AGENT" } : current);
      }
      if (socketRef.current?.connected) {
        try {
          await syncEvents(conversation.id);
        } catch {
          setError("Your message was sent, but some live updates could not be refreshed.");
        }
      }
    } catch (cause) {
      if (!accepted) setDraft(content);
      setError(cause instanceof Error
        ? (accepted ? `Your message was sent, but the chat could not refresh: ${cause.message}` : cause.message)
        : accepted
          ? "Your message was sent, but the chat could not refresh."
          : "Your message could not be sent.");
    } finally {
      if (waitingForBot) setAssistantTyping(false);
      setBusy(false);
    }
  };

  const openCustomerAttachment = async (attachmentId: string) => {
    try {
      const authenticated = await restoreAuthSession();
      const token = authenticated ? getAccessToken() : null;
      const response = await fetch(`${getApiOrigin()}/api/v1/chat/conversations/${conversation?.id}/attachments/${attachmentId}`, {
        credentials: "include", ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      });
      if (!response.ok) throw new Error("Unable to open attachment.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.target = "_blank"; link.rel = "noreferrer"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to open attachment."); }
  };

  const dismissFollowUp = async () => {
    if (!conversation || busy) return;
    setBusy(true);
    try {
      const authenticated = await restoreAuthSession();
      const response = await apiRequest<ApiEnvelope<{ conversation: Conversation }>>(
        `/chat/conversations/${conversation.id}/dismiss-follow-up`,
        { method: "POST", credentials: "include", ...(authenticated ? { authenticated: true } : {}) },
      );
      setConversation(response.data.conversation);
      setFollowUpDismissed(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't dismiss the follow-up.");
    } finally {
      setBusy(false);
    }
  };

  const confirmResolution = async () => {
    if (!conversation || conversation.status !== "BOT_ACTIVE" || busy) return;
    setBusy(true);
    setError("");
    try {
      const authenticated = await restoreAuthSession();
      const response = await apiRequest<ApiEnvelope<{ conversation: Conversation }>>(
        `/chat/conversations/${conversation.id}/confirm-resolution`,
        { method: "POST", credentials: "include", ...(authenticated ? { authenticated: true } : {}) },
      );
      setConversation(response.data.conversation);
      await syncEvents(conversation.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't confirm the resolution.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ccb-support-chat">
      {open && (
        <section className="ccb-chat-panel" aria-label="ClickClickBuy customer support" aria-live="polite">
          <header className="ccb-chat-header">
            <div className="ccb-chat-avatar"><Bot size={20}/></div>
            <div className="ccb-chat-heading"><strong>ClickClickBuy Support</strong><span>{conversation ? statusCopy[conversation.status] : "Here to help you"}</span></div>
            <span className={`ccb-chat-connection ccb-chat-connection--${connection}`} title={connection}/>
            <button type="button" onClick={() => setOpen(false)} aria-label="Minimise chat"><Minimize2 size={18}/></button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat"><X size={18}/></button>
          </header>
          {!conversation ? (
            <div className="ccb-chat-start">
              <div className="ccb-chat-welcome-icon"><Headphones size={26}/></div>
              <h3>How can we help?</h3>
              <p>Ask our AI assistant about products, orders, delivery, returns or store policies. You can request a human agent at any time.</p>
              {error && <p className="ccb-chat-error" role="alert">{error}</p>}
              <button type="button" disabled={starting} onClick={() => void loadConversation()}>{starting ? "Connecting…" : "Start a conversation"}</button>
              <small><ShieldCheck size={13}/> Your conversation is securely linked to this browser session.</small>
            </div>
          ) : (
            <>
              <div className="ccb-chat-transcript" ref={listRef}>
                <div className="ccb-chat-intro-note">Welcome to ClickClickBuy. Tell us what you need help with.</div>
                {messages.map((message) => (
                  <div key={message.id} className={`ccb-chat-message ccb-chat-message--${message.senderType.toLowerCase()}`}>
                    {message.senderType === "AGENT" && <span className="ccb-chat-sender">Customer care</span>}
                    <p>{message.content}</p>
                    {message.attachments?.map(file => <CustomerChatAttachment key={file.id} conversationId={conversation.id} file={file} onOpen={id => void openCustomerAttachment(id)}/>)}
                    <time>{new Intl.DateTimeFormat("en-NG", { hour: "2-digit", minute: "2-digit" }).format(new Date(message.createdAt))}</time>
                  </div>
                ))}
                {conversation.status === "BOT_ACTIVE" && conversation.followUpPromptedAt && !conversation.followUpDismissedAt && !followUpDismissed && (
                <div className="ccb-chat-queue-note ccb-chat-resolution-check">
                  <p>Did that answer resolve your issue?</p>
                  <div className="ccb-chat-resolution-actions">
                    <button type="button" onClick={() => void confirmResolution()} disabled={busy}>Yes, that solved it</button>
                    <button type="button" onClick={() => void dismissFollowUp()} disabled={busy}>I still need help</button>
                  </div>
                </div>
              )}
              {assistantTyping && <div className="ccb-chat-typing" aria-live="polite"><span/><span/><span/> {conversation.status === "HUMAN_ACTIVE" ? "Customer care is typing…" : "ClickClickBuy is typing…"}</div>}
              {conversation.status === "WAITING_FOR_AGENT" && <div className="ccb-chat-queue-note">Your request is in the customer-care queue. An agent will join as soon as one is available.</div>}
                {conversation.status === "HUMAN_ACTIVE" && <div className="ccb-chat-queue-note">A customer-care agent has joined the conversation.</div>}
                {conversation.status === "CLOSED" && <div className="ccb-chat-queue-note">This conversation has been closed. Start a new conversation to contact us again.</div>}
              </div>
              {error && <p className="ccb-chat-error ccb-chat-inline-error" role="alert">{error}</p>}
              <form className="ccb-chat-compose" onSubmit={send}>
                <label aria-label="Attach files" title="Attach up to 5 files"><Paperclip size={17}/><input ref={attachmentInputRef} className="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy || conversation.status === "CLOSED"} onChange={event => { const next = Array.from(event.target.files ?? []); if (next.length > 5 || next.some(file => file.size >= 10 * 1024 * 1024)) { setError("Choose up to 5 files, each smaller than 10 MB."); event.target.value = ""; return; } setSelectedFiles(next); setError(""); event.target.value = ""; }} /></label>
                <input value={draft} onChange={(event) => handleDraftChange(event.target.value)} maxLength={4000} placeholder={conversation.status === "CLOSED" ? "Conversation closed" : "Type your message…"} disabled={busy || conversation.status === "CLOSED"} aria-label="Your message"/>
                <button type="submit" disabled={busy || (!draft.trim() && selectedFiles.length === 0) || conversation.status === "CLOSED"} aria-label="Send message"><Send size={17}/></button>
              </form>
              {selectedFiles.length > 0 && <div className="ccb-chat-selected-files">{selectedFiles.map(file => <SelectedCustomerChatFile key={`${file.name}-${file.lastModified}`} file={file} onRemove={() => { setSelectedFiles(current => current.filter(item => item !== file)); if (attachmentInputRef.current) attachmentInputRef.current.value = ""; }}/>) }</div>}
              <div className="ccb-chat-footer">
                {conversation.status === "CLOSED" ? <button type="button" onClick={() => void loadConversation()} disabled={starting}>{starting ? "Starting a new conversation…" : "Start a new conversation"}</button> : conversation.status === "WAITING_FOR_AGENT" ? <span>An agent will be with you shortly</span> : conversation.status === "HUMAN_ACTIVE" ? <span>You are speaking with customer care</span> : null}
                <small>AI support may make mistakes. Please do not share passwords or payment details.</small>
              </div>
            </>
          )}
        </section>
      )}
      <button type="button" className="ccb-chat-launcher" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close customer support chat" : "Open customer support chat"}>
        {open ? <X size={22}/> : <><MessageCircle size={21}/><span>Need help?</span></>}
      </button>
    </div>
  );
}
