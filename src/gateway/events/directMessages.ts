import { Events } from '../../client/Events.js';
import { VeiledApiError } from '../../rest/VeiledApiError.js';
import { PartialMessage } from '../../structures/Message.js';
import { User } from '../../structures/User.js';
import { isPayload, optionalString, readObject, readString, type Payload } from '../../util/payload.js';
import { VeiledError } from '../../util/VeiledError.js';
import type { EventHandler, EventHandlers, HandlerContext } from './handler.js';
import { onMessageDelete } from './messages.js';
import { onReaction } from './reactions.js';

async function findDmMessages({ client }: HandlerContext, payload: Payload) {
  return client.dms.add(optionalString(payload, 'channelId') ?? readString(payload, 'laneId')).messages;
}

const onDmCreate: EventHandler = async ({ client }, payload) => {
  const data = isPayload(payload.message) ? payload.message : payload;
  const lane = client.dms.add(readString(payload, 'channelId'), new User(client, readObject(data, 'author')));
  return [[Events.MessageCreate, lane.messages.add(data)]];
};

const onDmUpdate: EventHandler = async (context, payload) => {
  const messages = await findDmMessages(context, payload);
  const changed = isPayload(payload.message) ? payload.message : payload;
  const id = optionalString(changed, 'id') ?? readString(changed, 'messageId');
  if (context.deletedMessages.has(id)) return [];
  const previous = messages.cache.get(id)?.clone() ?? new PartialMessage(messages, { id });
  const current = await messages.fetch(id).catch(ignoreGone);
  return current ? [[Events.MessageUpdate, previous, current]] : [];
};

function ignoreGone(error: unknown): null {
  if (error instanceof VeiledApiError && error.status === 404) return null;
  if (error instanceof VeiledError && error.code === 'MessageNotFound') return null;
  throw error;
}

export const directMessageHandlers: EventHandlers = {
  DM_MESSAGE_CREATE: onDmCreate,
  DM_MESSAGE_UPDATE: onDmUpdate,
  DM_MESSAGE_DELETE: onMessageDelete(findDmMessages),
  DM_MESSAGE_REACTION_ADD: onReaction(Events.MessageReactionAdd, 'add', findDmMessages),
  DM_MESSAGE_REACTION_REMOVE: onReaction(Events.MessageReactionRemove, 'remove', findDmMessages),
};
