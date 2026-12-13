export type InboxConversationMergeOptions = {
  append?: boolean;
  quiet?: boolean;
};

type ConversationMessage = { id: string };

/**
 * Merge the lightweight inbox list response into conversations already held
 * in state. The list endpoint returns only the latest message, so a refresh
 * must not replace a transcript loaded from the conversation detail endpoint.
 */
export function mergeInboxConversations<M extends ConversationMessage, T extends { id: string; messages: M[] }>(
  current: T[],
  mapped: T[],
  options: InboxConversationMergeOptions = {},
): T[] {
  const existingById = new Map(current.map(item => [item.id, item] as const));
  const refreshed = mapped.map(item => {
    const existing = existingById.get(item.id);
    if (!existing) return item;

    const existingMessageIds = new Set(existing.messages.map(message => message.id));
    const messages = [
      ...existing.messages,
      ...item.messages.filter(message => !existingMessageIds.has(message.id)),
    ];
    return { ...item, messages };
  });

  if (options.append) {
    return [
      ...current.map(item => refreshed.find(next => next.id === item.id) ?? item),
      ...refreshed.filter(item => !current.some(existing => existing.id === item.id)),
    ];
  }

  // Quiet polling refreshes only the first server page. Keep already-loaded
  // later pages, but replace each returned row with its latest server data.
  // The selected conversation's detail endpoint independently rechecks access.
  if (options.quiet) {
    const refreshedIds = new Set(refreshed.map(item => item.id));
    return [...refreshed, ...current.filter(item => !refreshedIds.has(item.id))];
  }

  // A user-initiated filter/search refresh is authoritative for list membership.
  return refreshed;
}

/** Keep the selected conversation stable while a background refresh runs. */
export function resolveInboxSelectedId(
  currentId: string | null,
  mappedIds: string[],
  options: InboxConversationMergeOptions = {},
): string | null {
  // Preserve an explicit selection, but never auto-open the first result.
  if (currentId && (options.append || options.quiet || mappedIds.includes(currentId))) {
    return currentId;
  }
  return null;
}
