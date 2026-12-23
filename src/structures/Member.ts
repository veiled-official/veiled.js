import type { Client } from '../client/Client.js';
import { optionalString, readTimestamp, type Payload } from '../util/payload.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import type { User } from './User.js';

export class Member extends Structure {
  readonly user: User;
  readonly roomId: string;
  readonly nickname: string | null;
  readonly roleIds: string[];
  readonly joinedTimestamp: number | null;

  constructor(client: Client, roomId: string, user: User, data: Payload) {
    super(client, { id: user.id });
    this.user = user;
    this.roomId = roomId;
    this.nickname = optionalString(data, 'nick');
    this.roleIds = Array.isArray(data.roles) ? data.roles.map(String) : [];
    this.joinedTimestamp = typeof data.joined_at === 'string' ? readTimestamp(data, 'joined_at') : null;
  }

  get room(): Room | null {
    return this.client.rooms.cache.get(this.roomId) ?? null;
  }

  get displayName(): string {
    return this.nickname ?? this.user.displayName ?? this.user.username;
  }

  get joinedAt(): Date | null {
    return this.joinedTimestamp === null ? null : new Date(this.joinedTimestamp);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }
}
