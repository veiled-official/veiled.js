import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { Room } from './Room.js';

export const LaneType = Object.freeze({
  Text: 'TEXT',
  Voice: 'VOICE',
  Stage: 'STAGE',
  Forum: 'FORUM',
  Category: 'CATEGORY',
  Link: 'LINK',
  Media: 'MEDIA',
});

export type LaneType = (typeof LaneType)[keyof typeof LaneType];

export class Lane {
  readonly id: string;
  readonly room: Room;
  readonly name: string;
  readonly type: LaneType;
  readonly topic: string | null;
  readonly position: number;
  readonly parentId: string | null;
  readonly nsfw: boolean;
  readonly slowmode: number;
  readonly createdTimestamp: number;

  constructor(room: Room, data: Payload) {
    this.id = readString(data, 'id');
    this.room = room;
    this.name = readString(data, 'name');
    this.type = readString(data, 'type') as LaneType;
    this.topic = optionalString(data, 'topic');
    this.position = optionalNumber(data, 'position') ?? 0;
    this.parentId = optionalString(data, 'parentId');
    this.nsfw = data.isNSFW === true;
    this.slowmode = optionalNumber(data, 'slowmode') ?? 0;
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get parent(): Lane | null {
    return this.parentId === null ? null : this.room.lanes.cache.get(this.parentId) ?? null;
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }
}
