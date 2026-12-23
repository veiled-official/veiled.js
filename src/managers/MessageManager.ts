import type { Client } from '../client/Client.js';
import { resolveCreateBody, resolveEditBody, type MessageCreateOptions, type MessageEditOptions } from '../rest/messageBody.js';
import { Message } from '../structures/Message.js';
import type { ReactionEmoji } from '../structures/ReactionEmoji.js';
import { Collection } from '../util/Collection.js';
import { LimitedCollection } from '../util/LimitedCollection.js';
import { isPayload, readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

const CACHED_MESSAGES = 200;

export type FetchMessagesOptions = { limit?: number; before?: string; after?: string; around?: string; authorId?: string };
export type BulkDeleteTarget = number | Collection<string, unknown> | readonly (string | { id: string })[];

export class MessageManager extends CacheManager<Message> {
  declare readonly client: Client;
  readonly laneId: string;
  readonly roomId: string | null;

  constructor(client: Client, laneId: string, roomId: string | null) {
    super(new LimitedCollection(CACHED_MESSAGES));
    Object.defineProperty(this, 'client', { value: client });
    this.laneId = laneId;
    this.roomId = roomId;
  }

  add(data: Payload): Message {
    const cached = this.cache.get(readString(data, 'id'));
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const message = new Message(this, data);
    this.cache.set(message.id, message);
    return message;
  }

  async send(options: string | MessageCreateOptions): Promise<Message> {
    const response = await this.client.rest.post(this.#lanePath, await resolveCreateBody(this.client.rest, options));
    const { message, uploadFailures } = readSent(this, response);
    if (uploadFailures) return message;
    const cached = this.cache.get(message.id);
    if (!cached) this.cache.set(message.id, message);
    return cached ?? message;
  }

  async edit(message: string, options: string | MessageEditOptions): Promise<Message> {
    const response = await this.client.rest.patch(messagePath(message), await resolveEditBody(this.client.rest, options));
    return readSent(this, response).message;
  }

  fetch(message: string): Promise<Message>;
  fetch(options?: FetchMessagesOptions): Promise<Collection<string, Message>>;
  async fetch(target: string | FetchMessagesOptions = {}): Promise<Message | Collection<string, Message>> {
    if (typeof target !== 'string') return this.#fetchPage(target);
    const message = (await this.#fetchPage({ around: target, limit: 1 })).get(target);
    if (!message) throw new VeiledError('MessageNotFound', `Veiled did not return the message ${target}.`);
    return message;
  }

  async fetchPinned(): Promise<Collection<string, Message>> {
    return this.#addAll(await this.client.rest.get(`lanes/${encodeURIComponent(this.laneId)}/pins`));
  }

  async delete(message: string): Promise<void> {
    await this.client.rest.delete(messagePath(message));
  }

  async bulkDelete(target: BulkDeleteTarget): Promise<number> {
    const messageIds = await this.#resolveIds(target);
    if (messageIds.length === 0) return 0;
    const data = await this.client.rest.delete(`${this.#lanePath}/bulk`, { messageIds });
    for (const id of messageIds) this.cache.delete(id);
    return isPayload(data) && typeof data.deletedCount === 'number' ? data.deletedCount : messageIds.length;
  }

  async react(message: string, emoji: string | ReactionEmoji): Promise<void> {
    await this.client.rest.post(`${messagePath(message)}/reactions`, { emoji: emoji.toString() });
  }

  async pin(message: string): Promise<void> {
    await this.client.rest.post(`${messagePath(message)}/pin`);
  }

  async unpin(message: string): Promise<void> {
    await this.client.rest.delete(`${messagePath(message)}/pin`);
  }

  get #lanePath(): string {
    return `lanes/${encodeURIComponent(this.laneId)}/messages`;
  }

  async #fetchPage(options: FetchMessagesOptions): Promise<Collection<string, Message>> {
    const { limit, before, after, around, authorId } = options;
    return this.#addAll(await this.client.rest.get(`${this.#lanePath}${toQuery({ limit, before, after, around, authorId })}`));
  }

  #addAll(data: unknown): Collection<string, Message> {
    return new Collection(readObjects(data, 'messages').map((item) => this.add(item)).map((message) => [message.id, message]));
  }

  async #resolveIds(target: BulkDeleteTarget): Promise<string[]> {
    if (typeof target === 'number') return [...(await this.#fetchPage({ limit: target })).keys()];
    if (target instanceof Collection) return [...target.keys()];
    return target.map((message) => (typeof message === 'string' ? message : message.id));
  }
}

function readSent(manager: MessageManager, response: unknown): { message: Message; uploadFailures: boolean } {
  const failures = isPayload(response) && Array.isArray(response.uploadFailures) ? response.uploadFailures.map(String) : [];
  return { message: new Message(manager, readObject(response, 'message'), failures), uploadFailures: failures.length > 0 };
}

function messagePath(id: string): string {
  return `messages/${encodeURIComponent(id)}`;
}
