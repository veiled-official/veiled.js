import type { MessageManager } from './MessageManager.js';

export function holderOf(messages: MessageManager, messageId: string, threadId: string | null = null): MessageManager {
  const lane = messages.client.lanes.cache.get(messages.laneId);
  if (!lane || lane.messages.cache.has(messageId)) return lane?.messages ?? messages;
  const { cache } = lane.threads;
  const thread = cache.find((candidate) => candidate.messages.cache.has(messageId)) ?? cache.get(threadId ?? '');
  return thread?.messages ?? messages;
}
