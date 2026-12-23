import type { Client } from '../client/Client.js';
import type { InviteEditOptions } from '../managers/InviteManager.js';
import { isPayload, optionalNumber, optionalString, readTimestamp, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import type { Lane } from './Lane.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import { User } from './User.js';

export class Invite extends Structure {
  roomId: string | null = null;
  roomName: string | null = null;
  laneId: string | null = null;
  inviterId: string | null = null;
  inviter: User | null = null;
  maxAge: number | null = null;
  maxUses: number | null = null;
  uses: number | null = null;
  temporary = false;
  roleIds: string[] = [];
  memberCount: number | null = null;
  presenceCount: number | null = null;
  createdTimestamp: number | null = null;
  expiresTimestamp: number | null = null;

  constructor(client: Client, data: Payload) {
    super(client, { id: data.code });
    this.patch(data);
  }

  get code(): string {
    return this.id;
  }

  get room(): Room | null {
    return this.roomId === null ? null : this.client.rooms.cache.get(this.roomId) ?? null;
  }

  get lane(): Lane | null {
    return this.laneId === null ? null : this.client.lanes.cache.get(this.laneId) ?? null;
  }

  get createdAt(): Date | null {
    return this.createdTimestamp === null ? null : new Date(this.createdTimestamp);
  }

  get expiresAt(): Date | null {
    return this.expiresTimestamp === null ? null : new Date(this.expiresTimestamp);
  }

  patch(data: Payload): void {
    const room = isPayload(data.Room) ? data.Room : {};
    this.roomId = optionalString(data, 'roomId') ?? optionalString(room, 'id') ?? this.roomId;
    this.roomName = optionalString(room, 'name') ?? this.roomName;
    this.laneId = optionalString(data, 'laneId');
    this.inviterId = optionalString(data, 'inviterId') ?? this.inviterId;
    if (isPayload(data.inviter) && typeof data.inviter.id === 'string') this.inviter = new User(this.client, data.inviter);
    if ('maxAge' in data) this.maxAge = optionalNumber(data, 'maxAge');
    if ('maxUses' in data) this.maxUses = optionalNumber(data, 'maxUses');
    this.uses = optionalNumber(data, 'uses') ?? this.uses;
    if (typeof data.temporary === 'boolean') this.temporary = data.temporary;
    if (Array.isArray(data.roleIds)) this.roleIds = data.roleIds.map(String);
    if (isPayload(room._count)) this.memberCount = optionalNumber(room._count, 'RoomMember');
    this.presenceCount = optionalNumber(data, 'onlineCount') ?? this.presenceCount;
    if (typeof data.createdAt === 'string') this.createdTimestamp = readTimestamp(data, 'createdAt');
    if ('expiresAt' in data) this.expiresTimestamp = typeof data.expiresAt === 'string' ? readTimestamp(data, 'expiresAt') : null;
  }

  edit(options: InviteEditOptions): Promise<Invite> {
    return this.requireRoom().invites.edit(this, options);
  }

  async delete(): Promise<this> {
    await this.requireRoom().invites.delete(this);
    return this;
  }

  override toString(): string {
    return this.code;
  }

  private requireRoom(): Room {
    const { room } = this;
    if (!room) throw new VeiledError('RoomNotCached', `The room of the invite ${this.code} is not cached.`);
    return room;
  }
}
