import { optionalString, readString, type Payload } from '../util/payload.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';

export class Sticker extends Structure {
  readonly room: Room;
  readonly name: string;
  readonly description: string | null;
  readonly url: string;
  readonly format: string | null;

  constructor(room: Room, data: Payload) {
    super(room.client, data);
    this.room = room;
    this.name = readString(data, 'name');
    this.description = optionalString(data, 'description');
    this.url = readString(data, 'url');
    this.format = optionalString(data, 'format');
  }
}
