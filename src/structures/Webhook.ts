import type { Client } from '../client/Client.js';
import { MessageManager } from '../managers/MessageManager.js';
import { webhookRequest, type WebhookMessageOptions } from '../rest/webhookBody.js';
import { resolveApiUrl } from '../rest/route.js';
import { assertSupported } from '../util/assertSupported.js';
import { optionalString, readObject, readString, readTimestamp, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import type { Lane } from './Lane.js';
import { Message } from './Message.js';
import { Structure } from './Structure.js';

export type WebhookEditOptions = { name?: string; avatar?: string | null; lane?: IdResolvable };

const urls = new WeakMap<Webhook, string>();

export class Webhook extends Structure {
  laneId!: string;
  roomId!: string | null;
  name!: string;
  avatar!: string | null;
  creatorId!: string;
  createdTimestamp!: number;

  constructor(client: Client, data: Payload, webhookUrl: string | null = null) {
    super(client, data);
    this.patch(data);
    if (webhookUrl !== null) this.storeUrl(webhookUrl);
  }

  patch(data: Payload): void {
    this.laneId = readString(data, 'laneId');
    this.roomId = optionalString(data, 'roomId') ?? this.roomId ?? null;
    this.name = readString(data, 'name');
    this.avatar = optionalString(data, 'avatarUrl');
    this.creatorId = readString(data, 'creatorId');
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get url(): string | null {
    return urls.get(this) ?? null;
  }

  get token(): string | null {
    return this.url?.split('/').at(-1) ?? null;
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }

  get lane(): Lane | null {
    return this.client.lanes.cache.get(this.laneId) ?? null;
  }

  async send(options: string | WebhookMessageOptions): Promise<Message> {
    const response = await this.client.rest.request(`bots/webhooks/${encodeURIComponent(this.id)}/messages`, await webhookRequest(options));
    const manager = this.lane?.messages ?? new MessageManager(this.client, this.laneId, this.roomId);
    return new Message(manager, readObject(response, 'message'));
  }

  async edit(options: WebhookEditOptions): Promise<this> {
    assertSupported(options, ['name', 'avatar', 'lane'], 'webhook edit');
    const { name, avatar, lane } = options;
    const body = { name, avatarUrl: avatar, laneId: lane === undefined ? undefined : resolveId(lane) };
    this.patch(readObject(await this.client.rest.patch(this.path(), body), 'webhook'));
    return this;
  }

  async resetToken(): Promise<this> {
    const response = await this.client.rest.post(`${this.path()}/token`);
    this.patch(readObject(response, 'webhook'));
    this.storeUrl(readString(response, 'webhookUrl'));
    return this;
  }

  async delete(): Promise<void> {
    await this.client.rest.delete(this.path());
  }

  private path(): string {
    return `webhooks/${encodeURIComponent(this.id)}`;
  }

  private storeUrl(webhookUrl: string): void {
    urls.set(this, resolveApiUrl(this.client.rest.apiUrl, webhookUrl).href);
  }
}
