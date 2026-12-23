import type { ModalInput } from '../builders/ModalBuilder.js';
import type { Client } from '../client/Client.js';
import { holderOf } from '../managers/holderOf.js';
import type { MessageManager } from '../managers/MessageManager.js';
import { resolveEditBody, type MessageEditOptions } from '../rest/messageBody.js';
import { EphemeralMessage } from '../structures/EphemeralMessage.js';
import type { Lane } from '../structures/Lane.js';
import type { Member } from '../structures/Member.js';
import { PartialMessage, type Message } from '../structures/Message.js';
import type { Role } from '../structures/Role.js';
import type { User } from '../structures/User.js';
import type { Collection } from '../util/Collection.js';
import { readObject, readString, type Payload } from '../util/payload.js';
import { isEphemeralSource, sourceMessageId } from './interactionPayload.js';
import type { InteractionReply } from './InteractionReply.js';
import type { ModalSubmitInteraction } from './ModalSubmitInteraction.js';
import { RepliableInteraction, type AwaitModalSubmitOptions } from './RepliableInteraction.js';
import { ResolvedData } from './ResolvedData.js';

export type SourceMessage = Message | PartialMessage | EphemeralMessage;

export abstract class MessageComponentInteraction extends RepliableInteraction {
  readonly customId: string;
  readonly message: SourceMessage;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    this.customId = readString(readObject(payload, 'data'), 'custom_id');
    this.message = readSourceMessage(this.messages, readObject(payload, 'message'));
  }

  async update(options: string | MessageEditOptions): Promise<InteractionReply> {
    this.assertOpen();
    return this.sendUpdate('open', await resolveEditBody(this.client.rest, options));
  }

  deferUpdate(): Promise<void> {
    return this.defer('update', false);
  }

  showModal(modal: ModalInput): Promise<void> {
    return this.sendModal(modal);
  }

  awaitModalSubmit(options: AwaitModalSubmitOptions): Promise<ModalSubmitInteraction> {
    return this.awaitSubmittedModal(options);
  }
}

export class ButtonInteraction extends MessageComponentInteraction {}

abstract class SelectMenuInteraction extends MessageComponentInteraction {
  readonly values: string[];

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const { values } = readObject(payload, 'data');
    this.values = Array.isArray(values) ? values.map(String) : [];
  }
}

export class StringSelectMenuInteraction extends SelectMenuInteraction {}

export class UserSelectMenuInteraction extends SelectMenuInteraction {
  readonly users: Collection<string, User>;
  readonly members: Collection<string, Member>;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    ({ users: this.users, members: this.members } = new ResolvedData(client, this.roomId, readObject(payload, 'data')));
    if (this.roomId !== null) return;
    for (const user of [this.user, client.user]) if (user && this.values.includes(user.id)) this.users.set(user.id, user);
  }
}

export class RoleSelectMenuInteraction extends SelectMenuInteraction {
  readonly roles: Collection<string, Role>;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    this.roles = new ResolvedData(client, this.roomId, readObject(payload, 'data')).roles;
  }
}

export class MentionableSelectMenuInteraction extends SelectMenuInteraction {
  readonly users: Collection<string, User>;
  readonly members: Collection<string, Member>;
  readonly roles: Collection<string, Role>;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    ({ users: this.users, members: this.members, roles: this.roles } = new ResolvedData(client, this.roomId, readObject(payload, 'data')));
  }
}

export class LaneSelectMenuInteraction extends SelectMenuInteraction {
  readonly lanes: Collection<string, Lane>;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    this.lanes = new ResolvedData(client, this.roomId, readObject(payload, 'data')).lanes;
  }
}

export function readSourceMessage(messages: MessageManager, data: Payload): SourceMessage {
  const id = sourceMessageId(data);
  if (isEphemeralSource(data)) return new EphemeralMessage(messages.client, { ...data, id });
  const holder = holderOf(messages, id);
  return holder.cache.get(id) ?? new PartialMessage(holder, { id });
}
