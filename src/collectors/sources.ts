import { Events } from '../client/Events.js';
import type { Interaction } from '../interactions/createInteraction.js';
import type { MessageComponentInteraction } from '../interactions/MessageComponentInteraction.js';
import type { ModalSubmitInteraction } from '../interactions/ModalSubmitInteraction.js';
import type { Message } from '../structures/Message.js';
import type { MessageReaction } from '../structures/MessageReaction.js';
import type { PartialUser } from '../structures/User.js';
import type { CollectorOptions, CollectorSource } from './Collector.js';

export type ReactionArgs = [reaction: MessageReaction, user: PartialUser];
export type ComponentArgs = [interaction: MessageComponentInteraction];
export type ComponentCollectorOptions = CollectorOptions<ComponentArgs> & { componentType?: number };

export function messageSource(surfaceId: string): CollectorSource<[message: Message]> {
  return { event: Events.MessageCreate, accepts: (message) => (message.threadId ?? message.laneId) === surfaceId, key: ({ id }) => id };
}

export function reactionSource(messageId: string): CollectorSource<ReactionArgs> {
  return {
    event: Events.MessageReactionAdd,
    accepts: ({ message }) => message.id === messageId,
    key: ({ emoji }) => emoji.id ?? emoji.name,
  };
}

export function componentSource(target: { messageId: string } | { laneId: string }, componentType?: number): CollectorSource<ComponentArgs> {
  return {
    event: Events.InteractionCreate,
    accepts: (interaction: Interaction) =>
      interaction.isMessageComponent() &&
      ('laneId' in target ? interaction.laneId === target.laneId : interaction.message.id === target.messageId) &&
      (componentType === undefined || interaction.componentType === componentType),
    key: ({ id }) => id,
  };
}

export function modalSource(parentId: string): CollectorSource<[interaction: ModalSubmitInteraction]> {
  return {
    event: Events.InteractionCreate,
    accepts: (interaction: Interaction) => interaction.isModalSubmit() && interaction.parentInteractionId === parentId,
    key: ({ id }) => id,
  };
}
