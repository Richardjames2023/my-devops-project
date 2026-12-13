export type InboxConversationMergeOptions = {
  append?: boolean;
  quiet?: boolean;
};

type ConversationMessage = { id: string };

/**
 * Merge the lightweight inbox list response into conversations already held
 * in state. The list endpoint returns only the latest message, so a refresh
 * must not replace a transcript that was loaded from the conversation detail
 * endpoint.
 */
export function mergeInboxConversations<M extends ConversationMessage, T extends { id: string; messages: M[] }>(
  current: T[],
  mapped: T[],
  options: InboxConversationMergeOptions = {},
): T[] {
  // Every non-paginated inbox response is authoritative for the current
  // staff member's access. Never retain a conversation omitted by the server:
  // it may have been reassigned and is no longer visible to this agent.
  if (!options.append) return mapped;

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

  // Quiet polling refreshes the first server page; retain conversations
  // from additional pages already loaded by the agent.
  const refreshedIds = new Set(refreshed.map(item => item.id));
  return [...refreshed, ...current.filter(item => !refreshedIds.has(item.id))];
}

/** Keep the selected conversation stable while a background refresh runs. */
export function resolveInboxSelectedId(
  currentId: string | null,
  mappedIds: string[],
  options: InboxConversationMergeOptions = {},
): string | null {
  // Preserve an explicit selection, but never auto-open the first result.
  if (currentId && (options.append || mappedIds.includes(currentId))) {
    return currentId;
  }
  return null;
}
