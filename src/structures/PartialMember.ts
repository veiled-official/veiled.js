import type { Member } from './Member.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import { PartialUser } from './User.js';
import { VeiledError } from '../util/VeiledError.js';

export class PartialMember extends Structure {
  readonly partial = true;
  readonly roomId: string;
  readonly user: PartialUser;

  constructor(room: Room, userId: string) {
    super(room.client, { id: userId });
    this.roomId = room.id;
    this.user = new PartialUser(room.client, { id: userId });
  }

  get room(): Room | null {
    return this.client.rooms.cache.get(this.roomId) ?? null;
  }

  async fetch(): Promise<Member> {
    const { room } = this;
    if (!room) throw new VeiledError('RoomNotCached', `The room ${this.roomId} is not cached.`);
    return room.members.fetch(this.id);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }
}
