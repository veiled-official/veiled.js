import type { Client } from '../client/Client.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import { optionalString, readString, type Payload } from '../util/payload.js';
import type { DmLane } from './DmLane.js';
import type { Message } from './Message.js';
import { Structure } from './Structure.js';

abstract class BaseUser extends Structure {
  createDM(): Promise<DmLane> {
    return this.client.dms.create(this);
  }

  async send(options: string | MessageCreateOptions): Promise<Message> {
    return (await this.createDM()).send(options);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }
}

export class User extends BaseUser {
  readonly partial = false;
  readonly username: string;
  readonly displayName: string | null;
  readonly avatar: string | null;
  readonly bot: boolean;

  constructor(client: Client, data: Payload) {
    super(client, data);
    this.username = readString(data, 'username');
    this.displayName = optionalString(data, 'displayName');
    this.avatar = optionalString(data, 'avatar');
    this.bot = data.isBot === true;
  }
}

export class PartialUser extends BaseUser {
  readonly partial = true;

  fetch(): Promise<User> {
    return this.client.users.fetch(this.id);
  }
}
