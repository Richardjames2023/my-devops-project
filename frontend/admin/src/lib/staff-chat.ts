"use client";

export type StaffChatStatus = "WAITING_FOR_AGENT" | "HUMAN_ACTIVE" | "CLOSED";
export type StaffChatPresence = "AVAILABLE" | "BUSY" | "AWAY";
export type StaffChatAssignment = "ALL" | "UNASSIGNED" | "MINE" | "OTHER";
export type StaffChatSort = "NEWEST" | "OLDEST";

export type StaffChatMessage = {
  id: string;
  senderType: "CUSTOMER" | "AGENT" | "SYSTEM" | string;
  content: string;
  createdAt: string;
  senderAgent?: { id: string; firstName: string; lastName: string } | null;
  attachments?: Array<{ id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: string }>;
};

export type StaffChatConversation = {
  id: string;
  status: StaffChatStatus;
  assignedAgentId: string | null;
  assignedAgent: { id: string; firstName: string; lastName: string } | null;
  lastMessageAt: string;
  customerLastActivityAt: string | null;
  followUpPromptedAt: string | null;
  handoverSummary: string | null;
  customerPresence: Array<{ lastSeenAt: string; lastActivityAt: string }> ;
  createdAt: string;
  updatedAt: string;
  customerIdentity: {
    type: "REGISTERED_CUSTOMER" | "GUEST";
    id: string | null;
    name: string | null;
    email: string | null;
    phone: string | null;
  };
  customer: { id: string; firstName: string; lastName: string; email: string; phone: string | null } | null;
  order: {
    orderNumber: string;
    status: string;
    totalAmount: string | number;
    currency: string;
    createdAt: string;
    customerName: string | null;
    customerEmail: string | null;
    customerPhone: string | null;
  } | null;
  messages: StaffChatMessage[];
  unreadCount: number;
};

export type StaffChatInbox = {
  items: StaffChatConversation[];
  counts: { waiting: number; active: number; closed: number };
  nextCursor: string | null;
};

export type StaffChatDetail = StaffChatConversation & {
  messages: StaffChatMessage[];
  messagePagination: { hasMore: boolean; nextCursor: string | null };
};

type Request = (path: string, init?: RequestInit) => Promise<Response>;

export class StaffChatRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "StaffChatRequestError";
  }
}

async function call<T>(request: Request, path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init);
  const payload = await response.json().catch(() => ({})) as {
    message?: string;
    data?: T;
  };
  if (!response.ok) throw new StaffChatRequestError(payload.message || `Support inbox request failed (${response.status})`, response.status);
  if (payload.data === undefined) throw new Error("The support inbox returned an invalid response.");
  return payload.data;
}

export function listStaffConversations(
  request: Request,
  input: { status: StaffChatStatus; search: string; assignment: StaffChatAssignment; unreadOnly?: boolean; sort?: StaffChatSort; cursor?: string; limit?: number },
) {
  const query = new URLSearchParams({
    status: input.status,
    limit: String(input.limit ?? 20),
    assignment: input.assignment,
    unreadOnly: String(input.unreadOnly ?? false),
    sort: input.sort ?? "NEWEST",
  });
  if (input.search.trim()) query.set("search", input.search.trim());
  if (input.cursor) query.set("cursor", input.cursor);
  return call<StaffChatInbox>(request, `/api/v1/staff/chat/conversations?${query.toString()}`);
}

export async function getStaffConversation(request: Request, id: string, messageCursor?: string | null) {
  const query = new URLSearchParams({ messageLimit: "100" });
  if (messageCursor) query.set("messageCursor", messageCursor);
  const data = await call<{ conversation: StaffChatDetail }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}?${query.toString()}`,
  );
  return data.conversation;
}

export function markStaffConversationRead(request: Request, id: string) {
  return call<{ readState: { conversationId: string; lastReadAt: string } }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/read`,
    { method: "POST" },
  );
}

export function claimStaffConversation(request: Request, id: string) {
  return call<{ conversation: StaffChatConversation }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/assign`,
    { method: "POST" },
  );
}

export function reassignStaffConversation(request: Request, id: string, targetAgentId: string) {
  return call<{ conversation: StaffChatConversation }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/reassign`,
    { method: "POST", body: JSON.stringify({ targetAgentId }) },
  );
}

export function replyToStaffConversation(request: Request, id: string, content: string, clientMessageId: string) {
  return call<{ message: StaffChatMessage }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/messages`,
    { method: "POST", body: JSON.stringify({ content, clientMessageId }) },
  );
}


export function replyToStaffConversationWithAttachments(request: Request, id: string, content: string, clientMessageId: string, files: File[]) {
  const form = new FormData();
  form.set("content", content);
  form.set("clientMessageId", clientMessageId);
  files.forEach(file => form.append("files", file));
  return call<{ message: StaffChatMessage }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/attachments`,
    { method: "POST", body: form },
  );
}

export function closeStaffConversation(request: Request, id: string) {
  return call<{ conversation: StaffChatConversation }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/close`,
    { method: "POST" },
  );
}

export function updateStaffChatPresence(request: Request, status: StaffChatPresence) {
  return call<{ presence: { status: StaffChatPresence; maxConcurrentConversations: number; lastSeenAt: string } }>(
    request,
    "/api/v1/staff/chat/presence",
    { method: "PUT", body: JSON.stringify({ status }) },
  );
}

export function heartbeatStaffChatPresence(request: Request) {
  return call<{ presence: { status: StaffChatPresence; maxConcurrentConversations: number; lastSeenAt: string } }>(
    request,
    "/api/v1/staff/chat/presence/heartbeat",
    { method: "POST" },
  );
}

export function getStaffChatEvents(request: Request, id: string, after: number) {
  return call<{
    items: Array<{ eventId: string; sequence: number; event: string; payload: unknown; createdAt: string }>;
    lastSequence: number;
    currentSequence: number;
    hasMore: boolean;
  }>(
    request,
    `/api/v1/staff/chat/conversations/${encodeURIComponent(id)}/events?after=${after}&limit=100`,
  );
}

export function getStaffChatAgents(request: Request) {
  return call<{
    agents: Array<{
      id: string;
      firstName: string;
      lastName: string;
      status: StaffChatPresence | "OFFLINE";
      isOnline: boolean;
      activeConversationCount: number;
      maxConcurrentConversations: number;
      lastSeenAt: string | null;
    }>;
  }>(request, "/api/v1/staff/chat/agents");
}
