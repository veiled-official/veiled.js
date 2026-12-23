import { awaitCollected, awaitFirst, Collector, type AwaitOptions, type CollectorOptions } from '../collectors/Collector.js';
import { componentSource, messageSource, type ComponentArgs, type ComponentCollectorOptions } from '../collectors/sources.js';
import type { MessageComponentInteraction } from '../interactions/MessageComponentInteraction.js';
import { MessageManager, type BulkDeleteTarget } from '../managers/MessageManager.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import type { Collection } from '../util/Collection.js';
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

  createMessageCollector(options: CollectorOptions<[message: Message]> = {}): Collector<[message: Message]> {
    return new Collector(this.client, messageSource(this.id), options);
  }

  awaitMessages({ errors, ...options }: AwaitOptions<[message: Message]> = {}): Promise<Collection<string, Message>> {
    return awaitCollected(this.createMessageCollector(options), errors);
  }

  createMessageComponentCollector({ componentType, ...options }: ComponentCollectorOptions = {}): Collector<ComponentArgs> {
    return new Collector(this.client, componentSource({ laneId: this.id }, componentType), options);
  }

  awaitMessageComponent(options: Omit<ComponentCollectorOptions, 'max'> = {}): Promise<MessageComponentInteraction> {
    return awaitFirst(this.createMessageComponentCollector({ ...options, max: 1 }));
  }
}
