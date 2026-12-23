import { awaitFirst, Collector } from '../collectors/Collector.js';
import { componentSource, type ComponentArgs, type ComponentCollectorOptions } from '../collectors/sources.js';
import type { MessageComponentInteraction } from '../interactions/MessageComponentInteraction.js';
import { createLaneWebhook, fetchLaneWebhooks, type WebhookCreateOptions } from '../managers/fetchWebhook.js';
import { ForumTagManager } from '../managers/ForumTagManager.js';
import type { InviteCreateOptions } from '../managers/InviteManager.js';
import { MessageManager } from '../managers/MessageManager.js';
import { PermissionOverwriteManager } from '../managers/PermissionOverwriteManager.js';
import { ThreadManager } from '../managers/ThreadManager.js';
import type { LaneEditOptions } from '../rest/laneBody.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { ForumTag } from './ForumTag.js';
import type { Invite } from './Invite.js';
import type { Room } from './Room.js';
import { TextSurface } from './TextSurface.js';
import type { Webhook } from './Webhook.js';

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

export class Lane extends TextSurface {
  readonly room: Room;
  readonly messages: MessageManager;
  readonly threads: ThreadManager;
  readonly permissionOverwrites: PermissionOverwriteManager;
  readonly tags: ForumTagManager;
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
    this.threads = new ThreadManager(this);
    this.permissionOverwrites = new PermissionOverwriteManager(this);
    this.tags = new ForumTagManager(room.client, this.id);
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

  get availableTags(): ForumTag[] {
    return [...this.tags.cache.values()];
  }

  edit(options: LaneEditOptions): Promise<Lane> {
    return this.room.lanes.edit(this, options);
  }

  async delete(reason?: string): Promise<this> {
    await this.room.lanes.delete(this, reason);
    return this;
  }

  duplicate(name?: string): Promise<Lane> {
    return this.room.lanes.duplicate(this, name);
  }

  setName(name: string): Promise<Lane> {
    return this.edit({ name });
  }

  setTopic(topic: string | null): Promise<Lane> {
    return this.edit({ topic });
  }

  setNSFW(nsfw = true): Promise<Lane> {
    return this.edit({ nsfw });
  }

  setRateLimitPerUser(rateLimitPerUser: number): Promise<Lane> {
    return this.edit({ rateLimitPerUser });
  }

  setPosition(position: number): Promise<Lane> {
    return this.edit({ position });
  }

  setParent(parent: string | { id: string } | null, options: { lockPermissions?: boolean } = {}): Promise<Lane> {
    assertSupported({ lockPermissions: options.lockPermissions || undefined }, [], 'lane parent');
    return this.edit({ parent });
  }

  createInvite(options: Omit<InviteCreateOptions, 'lane'> = {}): Promise<Invite> {
    return this.room.invites.create({ ...options, lane: this.id });
  }

  createWebhook(options: WebhookCreateOptions): Promise<Webhook> {
    return createLaneWebhook(this.client, this.id, options);
  }

  async fetchWebhooks(): Promise<Collection<string, Webhook>> {
    const webhooks = await fetchLaneWebhooks(this.client, this.id);
    return new Collection(webhooks.map((webhook) => [webhook.id, webhook]));
  }

  async sendTyping(): Promise<void> {
    await this.client.rest.post(`lanes/${encodeURIComponent(this.id)}/typing`);
  }

  createMessageComponentCollector({ componentType, ...options }: ComponentCollectorOptions = {}): Collector<ComponentArgs> {
    return new Collector(this.client, componentSource({ laneId: this.id }, componentType), options);
  }

  awaitMessageComponent(options: Omit<ComponentCollectorOptions, 'max'> = {}): Promise<MessageComponentInteraction> {
    return awaitFirst(this.createMessageComponentCollector({ ...options, max: 1 }));
  }
}
