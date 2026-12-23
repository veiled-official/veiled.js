import type { EmojiEditOptions } from '../managers/EmojiManager.js';
import { isPayload, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';

export class Emoji extends Structure {
  readonly room: Room;
  name!: string;
  animated!: boolean;
  url!: string;
  available!: boolean;
  roleIds!: string[];
  creatorId!: string | null;
  createdTimestamp!: number;

  constructor(room: Room, data: Payload) {
    super(room.client, data);
    this.room = room;
    this.patch(data);
  }

  patch(data: Payload): void {
    this.name = readString(data, 'name');
    this.animated = data.animated === true;
    this.url = readString(data, 'url');
    this.available = data.available !== false;
    this.roleIds = Array.isArray(data.allowedRoleIds) ? data.allowedRoleIds.map(String) : [];
    this.creatorId = isPayload(data.uploader) ? readString(data.uploader, 'id') : optionalString(data, 'uploaderId');
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }

  edit(options: EmojiEditOptions): Promise<Emoji> {
    return this.room.emojis.edit(this, options);
  }

  setName(name: string, reason?: string): Promise<Emoji> {
    return this.edit(reason === undefined ? { name } : { name, reason });
  }

  async delete(reason?: string): Promise<this> {
    await this.room.emojis.delete(this, reason);
    return this;
  }

  override toString(): string {
    return `<${this.animated ? 'a' : ''}:${this.name}:${this.id}>`;
  }
}
