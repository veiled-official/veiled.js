import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Room } from './Room.js';

export class Role {
  readonly id: string;
  readonly room: Room;
  readonly name: string;
  readonly color: number;
  readonly position: number;
  readonly permissions: PermissionsBitField;
  readonly everyone: boolean;
  readonly managed: boolean;
  readonly mentionable: boolean;
  readonly hoist: boolean;
  readonly icon: string | null;
  readonly createdTimestamp: number;

  constructor(room: Room, data: Payload) {
    this.id = readString(data, 'id');
    this.room = room;
    this.name = readString(data, 'name');
    this.color = optionalNumber(data, 'color') ?? 0;
    this.position = optionalNumber(data, 'position') ?? 0;
    this.permissions = new PermissionsBitField(readString(data, 'permissions') as PermissionResolvable);
    this.everyone = data.isEveryone === true;
    this.managed = data.isManaged === true;
    this.mentionable = data.isMentionable === true;
    this.hoist = data.hoist === true;
    this.icon = optionalString(data, 'icon');
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }
}
