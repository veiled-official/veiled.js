import { ApplicationCommandType } from '../builders/commandOptions.js';
import { ComponentType } from '../builders/components.js';
import type { Client } from '../client/Client.js';
import { readObject, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { AutocompleteInteraction } from './AutocompleteInteraction.js';
import { InteractionType } from './BaseInteraction.js';
import { ChatInputCommandInteraction, MessageContextMenuCommandInteraction, UserContextMenuCommandInteraction } from './CommandInteraction.js';
import {
  ButtonInteraction,
  LaneSelectMenuInteraction,
  MentionableSelectMenuInteraction,
  RoleSelectMenuInteraction,
  StringSelectMenuInteraction,
  UserSelectMenuInteraction,
} from './MessageComponentInteraction.js';
import { ModalSubmitInteraction } from './ModalSubmitInteraction.js';

const commands = {
  [ApplicationCommandType.ChatInput]: ChatInputCommandInteraction,
  [ApplicationCommandType.User]: UserContextMenuCommandInteraction,
  [ApplicationCommandType.Message]: MessageContextMenuCommandInteraction,
};

const components = {
  [ComponentType.Button]: ButtonInteraction,
  [ComponentType.StringSelect]: StringSelectMenuInteraction,
  [ComponentType.UserSelect]: UserSelectMenuInteraction,
  [ComponentType.RoleSelect]: RoleSelectMenuInteraction,
  [ComponentType.MentionableSelect]: MentionableSelectMenuInteraction,
  [ComponentType.LaneSelect]: LaneSelectMenuInteraction,
};

type Instances<Classes extends Record<number, abstract new (...args: never[]) => unknown>> = InstanceType<Classes[keyof Classes & number]>;

export type Interaction = Instances<typeof commands> | Instances<typeof components> | AutocompleteInteraction | ModalSubmitInteraction;

export function createInteraction(client: Client, payload: Payload): Interaction {
  const Interaction = findClass(payload);
  if (!Interaction) throw new VeiledError('MalformedResponse', 'Veiled sent an interaction of an unknown type.');
  return new Interaction(client, payload);
}

function findClass(payload: Payload): (new (client: Client, payload: Payload) => Interaction) | undefined {
  const data = readObject(payload, 'data');
  if (payload.type === InteractionType.ApplicationCommand) return commands[data.type as ApplicationCommandType];
  if (payload.type === InteractionType.MessageComponent) return components[data.component_type as keyof typeof components];
  if (payload.type === InteractionType.ApplicationCommandAutocomplete) return AutocompleteInteraction;
  return payload.type === InteractionType.ModalSubmit ? ModalSubmitInteraction : undefined;
}
