import { Events } from '../../client/Events.js';
import { PartialMessage } from '../../structures/Message.js';
import { MessageReaction } from '../../structures/MessageReaction.js';
import { PartialUser } from '../../structures/User.js';
import { readString } from '../../util/payload.js';
import type { EventHandler, EventHandlers } from './handler.js';
import { findMessages } from './messageLane.js';

export function onReaction(name: 'messageReactionAdd' | 'messageReactionRemove', change: 'add' | 'remove', find = findMessages): EventHandler {
  return async (context, payload) => {
    const messages = await find(context, payload);
    const [id, userId, emoji] = [readString(payload, 'messageId'), readString(payload, 'userId'), readString(payload, 'emoji')];
    const message = messages.cache.get(id);
    const reaction = message ? message.reactions[change](emoji, userId) : new MessageReaction(new PartialMessage(messages, { id }), emoji);
    return [[name, reaction, new PartialUser(context.client, { id: userId })]];
  };
}

export const reactionHandlers: EventHandlers = {
  MESSAGE_REACTION_ADD: onReaction(Events.MessageReactionAdd, 'add'),
  MESSAGE_REACTION_REMOVE: onReaction(Events.MessageReactionRemove, 'remove'),
};
