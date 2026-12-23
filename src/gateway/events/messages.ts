import { Events } from '../../client/Events.js';
import { holderOf } from '../../managers/holderOf.js';
import type { MessageManager } from '../../managers/MessageManager.js';
import { PartialMessage, type Message } from '../../structures/Message.js';
import { Collection } from '../../util/Collection.js';
import { isPayload, readString, type Payload } from '../../util/payload.js';
import type { EventHandler, EventHandlers } from './handler.js';
import { findMessages } from './messageLane.js';

function flatten(payload: Payload): Payload {
  return isPayload(payload.message) ? { ...payload, ...payload.message } : payload;
}

const onMessageCreate: EventHandler = async (context, payload) => {
  const data = flatten(payload);
  const messages = await findMessages(context, data);
  return [[Events.MessageCreate, messages.add(data)]];
};

const onMessageUpdate: EventHandler = async (context, payload) => {
  const data = flatten(payload);
  const messages = await findMessages(context, data);
  const id = readString(data, 'id');
  if (context.deletedMessages.has(id)) return [];
  const previous = messages.cache.get(id)?.clone() ?? new PartialMessage(messages, { id });
  return [[Events.MessageUpdate, previous, messages.add(data)]];
};

export function onMessageDelete(find: typeof findMessages): EventHandler {
  return async (context, payload) => {
    const messages = await find(context, payload);
    const bulk = Array.isArray(payload.messageIds);
    const ids = bulk ? (payload.messageIds as unknown[]).map(String) : [readString(payload, 'messageId')];
    const removed = ids.filter((id) => !context.deletedMessages.has(id)).map((id) => remove(holderOf(messages, id), id));
    for (const { id } of removed) context.deletedMessages.add(id);
    if (!bulk) return removed.map((message) => [Events.MessageDelete, message]);
    const { lane } = removed[0] ?? {};
    return removed.length === 0 ? [] : [[Events.MessageBulkDelete, new Collection(removed.map((message) => [message.id, message])), lane ?? null]];
  };
}

function remove(messages: MessageManager, id: string): Message | PartialMessage {
  const message = messages.cache.get(id) ?? new PartialMessage(messages, { id });
  messages.cache.delete(id);
  return message;
}

export const messageHandlers: EventHandlers = {
  MESSAGE_CREATE: onMessageCreate,
  MESSAGE_UPDATE: onMessageUpdate,
  MESSAGE_DELETE: onMessageDelete(findMessages),
};
