import type { MessageManager } from '../managers/MessageManager.js';
import type { ThreadCreateOptions } from '../managers/ThreadManager.js';
import type { ComponentData } from '../builders/components.js';
import { awaitCollected, awaitFirst, Collector, type AwaitOptions, type CollectorOptions } from '../collectors/Collector.js';
import { componentSource, reactionSource, type ComponentArgs, type ComponentCollectorOptions, type ReactionArgs } from '../collectors/sources.js';
import type { MessageComponentInteraction } from '../interactions/MessageComponentInteraction.js';
import { ReactionManager } from '../managers/ReactionManager.js';
import type { MessageCreateOptions, MessageEditOptions } from '../rest/messageBody.js';
import { Collection } from '../util/Collection.js';
import { restoreMentions } from '../util/mentionMarkup.js';
import { VeiledError } from '../util/VeiledError.js';
import { isPayload, optionalString, readObject, readObjects, readTimestamp, type Payload } from '../util/payload.js';
import { Attachment } from './Attachment.js';
import type { DmLane } from './DmLane.js';
import type { Emoji } from './Emoji.js';
import { readEmbed, type EmbedData } from './embed.js';
import type { Lane } from './Lane.js';
import type { Member } from './Member.js';
import type { MessageReaction } from './MessageReaction.js';
import type { ReactionEmoji } from './ReactionEmoji.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import type { Thread } from './Thread.js';
import { User } from './User.js';

abstract class BaseMessage extends Structure {
  declare readonly manager: MessageManager;
  readonly laneId: string;
  readonly roomId: string | null;

  constructor(manager: MessageManager, data: Payload) {
    super(manager.client, data);
    Object.defineProperty(this, 'manager', { value: manager });
    this.laneId = manager.laneId;
    this.roomId = manager.roomId;
  }

  get lane(): Lane | null {
    return this.client.lanes.cache.get(this.laneId) ?? null;
  }

  get dm(): DmLane | null {
    return this.client.dms.cache.get(this.laneId) ?? null;
  }

  get room(): Room | null {
    return this.roomId === null ? null : this.client.rooms.cache.get(this.roomId) ?? null;
  }

  fetch(): Promise<Message> {
    return this.manager.fetch(this.id);
  }

  reply(options: string | MessageCreateOptions): Promise<Message> {
    const content = typeof options === 'string' ? { content: options } : options;
    return this.manager.send({ ...content, replyToId: this.id });
  }

  edit(options: string | MessageEditOptions): Promise<Message> {
    return this.manager.edit(this.id, options);
  }

  async delete(): Promise<this> {
    await this.manager.delete(this.id);
    return this;
  }

  react(emoji: string | ReactionEmoji | Emoji): Promise<void> {
    return this.manager.react(this.id, emoji);
  }

  pin(): Promise<void> {
    return this.manager.pin(this.id);
  }

  unpin(): Promise<void> {
    return this.manager.unpin(this.id);
  }

  get thread(): Thread | null {
    return this.lane?.threads.cache.find((thread) => thread.starterMessageId === this.id) ?? null;
  }

  async startThread(options: Omit<ThreadCreateOptions, 'startMessage' | 'message'>): Promise<Thread> {
    const { lane } = this;
    if (!lane) throw new VeiledError('UnsupportedOption', 'Veiled starts threads only from messages in a cached lane.');
    return lane.threads.create({ ...options, startMessage: this.id });
  }

  async crosspost(): Promise<this> {
    await this.client.rest.post(`lanes/${encodeURIComponent(this.laneId)}/messages/${encodeURIComponent(this.id)}/crosspost`);
    return this;
  }

  createReactionCollector(options: CollectorOptions<ReactionArgs> = {}): Collector<ReactionArgs> {
    return new Collector(this.client, reactionSource(this.id), options);
  }

  awaitReactions({ errors, ...options }: AwaitOptions<ReactionArgs> = {}): Promise<Collection<string, MessageReaction>> {
    return awaitCollected(this.createReactionCollector(options), errors);
  }

  createMessageComponentCollector({ componentType, ...options }: ComponentCollectorOptions = {}): Collector<ComponentArgs> {
    return new Collector(this.client, componentSource({ messageId: this.id }, componentType), options);
  }

  awaitMessageComponent(options: Omit<ComponentCollectorOptions, 'max'> = {}): Promise<MessageComponentInteraction> {
    return awaitFirst(this.createMessageComponentCollector({ ...options, max: 1 }));
  }
}

export class PartialMessage extends BaseMessage {
  readonly partial = true;
}

export class Message extends BaseMessage {
  readonly partial = false;
  readonly reactions = new ReactionManager(this);
  readonly uploadFailures: readonly string[];
  content = '';
  author!: User;
  embeds: EmbedData[] = [];
  components: ComponentData[] = [];
  attachments = new Collection<string, Attachment>();
  pinned!: boolean;
  threadId!: string | null;
  replyToId!: string | null;
  webhookId!: string | null;
  createdTimestamp!: number;
  editedTimestamp!: number | null;

  constructor(manager: MessageManager, data: Payload, uploadFailures: readonly string[] = []) {
    super(manager, data);
    this.uploadFailures = uploadFailures;
    this.patch(data);
  }

  patch(data: Payload): void {
    this.author = new User(this.client, readObject(data, 'author'));
    this.pinned = data.isPinned === true;
    this.threadId = optionalString(data, 'threadId');
    this.replyToId = optionalString(data, 'replyToId');
    this.webhookId = optionalString(data, 'webhookId');
    this.createdTimestamp = readTimestamp(data, 'createdAt');
    this.editedTimestamp = data.isEdited === true ? readTimestamp(data, 'updatedAt') : null;
    if (typeof data.content === 'string') this.content = restoreMentions(data.content);
    if (Array.isArray(data.embeds)) this.embeds = data.embeds.filter(isPayload).map(readEmbed);
    if (Array.isArray(data.components)) this.components = data.components.filter(isPayload) as ComponentData[];
    if (Array.isArray(data.reactions)) this.reactions.replace(readObjects(data, 'reactions'));
    if (Array.isArray(data.attachments)) this.attachments = this.readAttachments(data);
  }

  get member(): Member | null {
    return this.room?.members.cache.get(this.author.id) ?? null;
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }

  get editedAt(): Date | null {
    return this.editedTimestamp === null ? null : new Date(this.editedTimestamp);
  }

  override reply(options: string | MessageCreateOptions): Promise<Message> {
    const content = typeof options === 'string' ? { content: options } : options;
    return super.reply(this.threadId === null ? content : { ...content, threadId: this.threadId });
  }

  override toString(): string {
    return this.content;
  }

  private readAttachments(data: Payload): Collection<string, Attachment> {
    const attachments = readObjects(data, 'attachments').map((attachment) => new Attachment(this.client, attachment));
    return new Collection(attachments.map((attachment) => [attachment.id, attachment]));
  }
}
