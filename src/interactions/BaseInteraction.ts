import { ApplicationCommandType } from '../builders/commandOptions.js';
import { ComponentType } from '../builders/components.js';
import type { Client } from '../client/Client.js';
import { MessageManager } from '../managers/MessageManager.js';
import type { DmLane } from '../structures/DmLane.js';
import type { Lane } from '../structures/Lane.js';
import { Member } from '../structures/Member.js';
import { readMemberData } from '../structures/memberData.js';
import type { Room } from '../structures/Room.js';
import { Structure } from '../structures/Structure.js';
import { User } from '../structures/User.js';
import { optionalNumber, readObject, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { AutocompleteInteraction } from './AutocompleteInteraction.js';
import type { ChatInputCommandInteraction, MessageContextMenuCommandInteraction, UserContextMenuCommandInteraction } from './CommandInteraction.js';
import { toUserData } from './interactionPayload.js';
import type {
  ButtonInteraction,
  LaneSelectMenuInteraction,
  MentionableSelectMenuInteraction,
  MessageComponentInteraction,
  RoleSelectMenuInteraction,
  StringSelectMenuInteraction,
  UserSelectMenuInteraction,
} from './MessageComponentInteraction.js';
import type { ModalSubmitInteraction } from './ModalSubmitInteraction.js';
import type { RepliableInteraction } from './RepliableInteraction.js';

export const InteractionType = Object.freeze({ ApplicationCommand: 2, MessageComponent: 3, ApplicationCommandAutocomplete: 4, ModalSubmit: 5 });
export type InteractionType = (typeof InteractionType)[keyof typeof InteractionType];

export abstract class BaseInteraction extends Structure {
  declare protected readonly messages: MessageManager;
  readonly type: InteractionType;
  readonly applicationId: string;
  readonly laneId: string;
  readonly roomId: string | null;
  readonly user: User;
  readonly member: Member | null;
  readonly createdTimestamp: number;
  readonly commandType: number | null;
  readonly componentType: number | null;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const data = readObject(payload, 'data');
    this.type = payload.type as InteractionType;
    this.applicationId = readString(payload, 'application_id');
    this.laneId = readString(payload, 'channel_id');
    const direct = payload.callback_route === 'dm_component';
    this.roomId = direct ? null : readString(payload, 'guild_id');
    this.user = new User(client, toUserData(readObject(payload, 'user')));
    this.member = this.roomId === null ? null : readMember(client, this.roomId, this.user, readObject(payload, 'member'));
    this.createdTimestamp = readTimestamp(payload, 'issued_at');
    this.commandType = this.type === InteractionType.ApplicationCommand ? optionalNumber(data, 'type') : null;
    this.componentType = optionalNumber(data, 'component_type');
    const messages = direct
      ? client.dms.add(this.laneId, this.user).messages
      : client.lanes.cache.get(this.laneId)?.messages ?? new MessageManager(client, this.laneId, this.roomId);
    Object.defineProperty(this, 'messages', { value: messages });
  }

  get lane(): Lane | null {
    return this.client.lanes.cache.get(this.laneId) ?? null;
  }

  get dm(): DmLane | null {
    return this.client.dms.cache.get(this.laneId) ?? null;
  }

  get room(): Room | null {
    return this.roomId === null ? null : this.client.rooms.cache.get(this.roomId) ?? null;
  }

  inRoom(): this is this & { readonly roomId: string; readonly member: Member } {
    return this.roomId !== null;
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }

  isCommand(): this is ChatInputCommandInteraction | UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction {
    return this.type === InteractionType.ApplicationCommand;
  }

  isChatInputCommand(): this is ChatInputCommandInteraction {
    return this.commandType === ApplicationCommandType.ChatInput;
  }

  isContextMenuCommand(): this is UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction {
    return this.isUserContextMenuCommand() || this.isMessageContextMenuCommand();
  }

  isUserContextMenuCommand(): this is UserContextMenuCommandInteraction {
    return this.commandType === ApplicationCommandType.User;
  }

  isMessageContextMenuCommand(): this is MessageContextMenuCommandInteraction {
    return this.commandType === ApplicationCommandType.Message;
  }

  isAutocomplete(): this is AutocompleteInteraction {
    return this.type === InteractionType.ApplicationCommandAutocomplete;
  }

  isModalSubmit(): this is ModalSubmitInteraction {
    return this.type === InteractionType.ModalSubmit;
  }

  isMessageComponent(): this is MessageComponentInteraction {
    return this.type === InteractionType.MessageComponent;
  }

  isButton(): this is ButtonInteraction {
    return this.componentType === ComponentType.Button;
  }

  isAnySelectMenu(): this is
    | StringSelectMenuInteraction
    | UserSelectMenuInteraction
    | RoleSelectMenuInteraction
    | MentionableSelectMenuInteraction
    | LaneSelectMenuInteraction {
    return this.isMessageComponent() && !this.isButton();
  }

  isStringSelectMenu(): this is StringSelectMenuInteraction {
    return this.componentType === ComponentType.StringSelect;
  }

  isUserSelectMenu(): this is UserSelectMenuInteraction {
    return this.componentType === ComponentType.UserSelect;
  }

  isRoleSelectMenu(): this is RoleSelectMenuInteraction {
    return this.componentType === ComponentType.RoleSelect;
  }

  isMentionableSelectMenu(): this is MentionableSelectMenuInteraction {
    return this.componentType === ComponentType.MentionableSelect;
  }

  isLaneSelectMenu(): this is LaneSelectMenuInteraction {
    return this.componentType === ComponentType.LaneSelect;
  }

  isRepliable(): this is RepliableInteraction {
    return !this.isAutocomplete();
  }
}

function readMember(client: Client, roomId: string, user: User, data: Payload): Member {
  const member = readMemberData(data);
  return client.rooms.cache.get(roomId)?.members.add(user, member) ?? new Member(client, roomId, user, member);
}
