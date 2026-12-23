import type { Client } from '../client/Client.js';
import { isPayload, readTimestamp, type Payload } from '../util/payload.js';
import { Structure } from './Structure.js';
import { PartialUser, User } from './User.js';

export class ThreadMember extends Structure {
  readonly threadId: string;
  readonly user: User | PartialUser;
  readonly joinedTimestamp: number | null;

  constructor(client: Client, threadId: string, data: Payload) {
    super(client, data);
    this.threadId = threadId;
    this.user = typeof data.username === 'string' ? new User(client, data) : new PartialUser(client, { id: this.id });
    this.joinedTimestamp = isPayload(data) && typeof data.joinedAt === 'string' ? readTimestamp(data, 'joinedAt') : null;
  }

  get joinedAt(): Date | null {
    return this.joinedTimestamp === null ? null : new Date(this.joinedTimestamp);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }
}
