import type { ModalInput } from '../builders/ModalBuilder.js';
import type { Client } from '../client/Client.js';
import type { Member } from '../structures/Member.js';
import type { Message } from '../structures/Message.js';
import type { User } from '../structures/User.js';
import { isPayload, readObject, readString, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { CommandOptionResolver, type CommandOption } from './CommandOptionResolver.js';
import type { ModalSubmitInteraction } from './ModalSubmitInteraction.js';
import { RepliableInteraction, type AwaitModalSubmitOptions } from './RepliableInteraction.js';
import { ResolvedData } from './ResolvedData.js';

abstract class CommandInteraction extends RepliableInteraction {
  declare protected readonly resolved: ResolvedData;
  declare readonly roomId: string;
  declare readonly member: Member;
  readonly commandId: string;
  readonly commandName: string;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const data = readObject(payload, 'data');
    this.commandId = readString(data, 'id');
    this.commandName = readString(data, 'name');
    Object.defineProperty(this, 'resolved', { value: new ResolvedData(client, this.roomId, data) });
  }

  showModal(modal: ModalInput): Promise<void> {
    return this.sendModal(modal);
  }

  awaitModalSubmit(options: AwaitModalSubmitOptions): Promise<ModalSubmitInteraction> {
    return this.awaitSubmittedModal(options);
  }
}

export class ChatInputCommandInteraction extends CommandInteraction {
  readonly options: CommandOptionResolver;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    this.options = readOptions(readObject(payload, 'data'), this.resolved);
  }
}

abstract class ContextMenuCommandInteraction extends CommandInteraction {
  readonly targetId: string;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    this.targetId = readString(readObject(payload, 'data'), 'target_id');
  }
}

export class UserContextMenuCommandInteraction extends ContextMenuCommandInteraction {
  get targetUser(): User {
    return requireTarget(this.resolved.users.get(this.targetId));
  }

  get targetMember(): Member | null {
    return this.resolved.members.get(this.targetId) ?? null;
  }
}

export class MessageContextMenuCommandInteraction extends ContextMenuCommandInteraction {
  get targetMessage(): Message {
    return requireTarget(this.resolved.messages.get(this.targetId));
  }
}

export function readOptions(data: Payload, resolved: ResolvedData): CommandOptionResolver {
  const options = Array.isArray(data.options) ? data.options.filter(isPayload) : [];
  return new CommandOptionResolver(options as CommandOption[], resolved);
}

function requireTarget<T>(target: T | undefined): T {
  if (target === undefined) throw new VeiledError('OptionUnresolved', 'Veiled did not send the target of this command.');
  return target;
}
