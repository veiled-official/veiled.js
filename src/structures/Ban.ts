import { optionalString, type Payload } from '../util/payload.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import type { PartialUser, User } from './User.js';

export class Ban extends Structure {
  readonly room: Room;
  readonly user: User | PartialUser;
  readonly reason: string | null;

  constructor(room: Room, user: User | PartialUser, data: Payload = {}) {
    super(room.client, { id: user.id });
    this.room = room;
    this.user = user;
    this.reason = optionalString(data, 'reason');
  }
}
