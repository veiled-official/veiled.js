import { MessageManager, type BulkDeleteTarget } from '../managers/MessageManager.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { Message } from './Message.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';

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

export class Lane extends Structure {
  readonly room: Room;
  readonly messages: MessageManager;
  name!: string;
  type!: LaneType;
  topic!: string | null;
  position!: number;
  parentId!: string | null;
  nsfw!: boolean;
  slowmode!: number;
  createdTimestamp!: number;

  constructor(room: Room, data: Payload) {
    super(room.client, data);
    this.room = room;
    this.messages = new MessageManager(room.client, this.id, room.id);
    this.patch(data);
  }

  patch(data: Payload): void {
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

  send(options: string | MessageCreateOptions): Promise<Message> {
    return this.messages.send(options);
  }

  bulkDelete(messages: BulkDeleteTarget): Promise<number> {
    return this.messages.bulkDelete(messages);
  }

  async sendTyping(): Promise<void> {
    await this.client.rest.post(`lanes/${encodeURIComponent(this.id)}/typing`);
  }
}
