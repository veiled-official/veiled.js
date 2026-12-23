import type { Client } from '../client/Client.js';
import { optionalString, readString, type Payload } from '../util/payload.js';
import { Structure } from './Structure.js';

export class User extends Structure {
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

  override toString(): string {
    return `<@${this.id}>`;
  }
}

export class PartialUser extends Structure {
  readonly partial = true;

  async fetch(): Promise<User> {
    const data = await this.client.rest.get<Payload>(`users/${encodeURIComponent(this.id)}`);
    return new User(this.client, data);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }
}
