import type { Client } from '../client/Client.js';
import { resolveCreateBody, resolveEditBody, type MessageCreateOptions, type MessageEditOptions } from '../rest/messageBody.js';
import type { Emoji } from '../structures/Emoji.js';
import { Message } from '../structures/Message.js';
import type { ReactionEmoji } from '../structures/ReactionEmoji.js';
import { User } from '../structures/User.js';
import { Collection } from '../util/Collection.js';
import { LimitedCollection } from '../util/LimitedCollection.js';
import { isPayload, readObject, readObjects, readString, optionalString, type Payload } from '../util/payload.js';
import { resolveId } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';
import { holderOf } from './holderOf.js';

const CACHED_MESSAGES = 200;

export type FetchMessagesOptions = { limit?: number; before?: string; after?: string; around?: string; authorId?: string };
export type BulkDeleteTarget = number | Collection<string, unknown> | readonly (string | { id: string })[];

export type MessageRoutes = { list: string; pins: string; message: string };

export class MessageManager extends CacheManager<Message> {
  declare readonly client: Client;
  readonly laneId: string;
  readonly roomId: string | null;
  readonly #routes: MessageRoutes;

  constructor(client: Client, laneId: string, roomId: string | null, routes: MessageRoutes = laneRoutes(laneId)) {
    super(new LimitedCollection(CACHED_MESSAGES));
    Object.defineProperty(this, 'client', { value: client });
    this.laneId = laneId;
    this.roomId = roomId;
    this.#routes = routes;
  }

  add(data: Payload): Message {
    const id = readString(data, 'id');
    const holder = holderOf(this, id, optionalString(data, 'threadId'));
    if (holder !== (this as MessageManager)) return holder.add(data);
    const cached = this.cache.get(id);
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const message = new Message(this, data);
    this.cache.set(message.id, message);
    return message;
  }

  async send(options: string | MessageCreateOptions): Promise<Message> {
    const response = await this.client.rest.post(this.#routes.list, await resolveCreateBody(this.client.rest, options));
    const { message, uploadFailures } = readSent(this, response);
    if (uploadFailures) return message;
    const cached = this.cache.get(message.id);
    if (!cached) {
      this.cache.set(message.id, message);
      return message;
    }
    if (cached.editedTimestamp === null) {
      const { content, embeds, components, attachments } = message;
      Object.assign(cached, { content, embeds, components, attachments });
    }
    return cached;
  }

  async edit(message: string, options: string | MessageEditOptions): Promise<Message> {
    const response = await this.client.rest.patch(this.messagePath(message), await resolveEditBody(this.client.rest, options));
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
    return this.#addAll(await this.client.rest.get(this.#routes.pins));
  }

  async delete(message: string): Promise<void> {
    await this.client.rest.delete(this.messagePath(message));
  }

  async bulkDelete(target: BulkDeleteTarget): Promise<number> {
    const messageIds = await this.#resolveIds(target);
    if (messageIds.length === 0) return 0;
    const data = await this.client.rest.delete(`${this.#routes.list}/bulk`, { messageIds });
    for (const id of messageIds) this.cache.delete(id);
    return isPayload(data) && typeof data.deletedCount === 'number' ? data.deletedCount : messageIds.length;
  }

  async react(message: string, emoji: string | ReactionEmoji | Emoji): Promise<void> {
    await this.client.rest.post(`${this.messagePath(message)}/reactions`, { emoji: emoji.toString() });
  }

  async pin(message: string): Promise<void> {
    await this.client.rest.post(`${this.messagePath(message)}/pin`);
  }

  async unpin(message: string): Promise<void> {
    await this.client.rest.delete(`${this.messagePath(message)}/pin`);
  }

  messagePath(id: string): string {
    return `${this.#routes.message}/${encodeURIComponent(id)}`;
  }

  async fetchReactionUsers(message: string, emoji: ReactionEmoji, options: { limit?: number; after?: string } = {}): Promise<Collection<string, User>> {
    const data = await this.client.rest.get(`${this.#reactionPath(message, emoji)}${toQuery({ limit: options.limit, after: options.after })}`);
    const users = readObjects(data, 'reactions').map((reaction) => new User(this.client, readObject(reaction, 'User')));
    return new Collection(users.map((user) => [user.id, user]));
  }

  async removeReaction(message: string, emoji: ReactionEmoji, userId?: string): Promise<void> {
    const path = this.#reactionPath(message, emoji);
    const own = userId === undefined || userId === this.client.user?.id;
    await this.client.rest.delete(own ? path : `${path}/users/${encodeURIComponent(userId)}`);
  }

  #reactionPath(message: string, emoji: ReactionEmoji): string {
    return `${this.messagePath(message)}/reactions/${encodeURIComponent(emoji.toString())}`;
  }

  async #fetchPage(options: FetchMessagesOptions): Promise<Collection<string, Message>> {
    const { limit, before, after, around, authorId } = options;
    return this.#addAll(await this.client.rest.get(`${this.#routes.list}${toQuery({ limit, before, after, around, authorId })}`));
  }

  #addAll(data: unknown): Collection<string, Message> {
    return new Collection(readObjects(data, 'messages').map((item) => this.add(item)).map((message) => [message.id, message]));
  }

  async #resolveIds(target: BulkDeleteTarget): Promise<string[]> {
    if (typeof target === 'number') {
      const page = await this.#fetchPage({ limit: target });
      return [...page.filter((message) => message.threadId === null).keys()];
    }
    if (target instanceof Collection) return [...target.keys()];
    return target.map(resolveId);
  }
}

function readSent(manager: MessageManager, response: unknown): { message: Message; uploadFailures: boolean } {
  const failures = isPayload(response) && Array.isArray(response.uploadFailures) ? response.uploadFailures.map(String) : [];
  const message = withOwnAuthor(manager.client, readObject(response, 'message'));
  return { message: new Message(manager, message, failures), uploadFailures: failures.length > 0 };
}

function withOwnAuthor(client: Client, message: Payload): Payload {
  const own = message.author === undefined && message.authorId === client.user?.id;
  return own ? { ...message, author: { ...client.user, isBot: true } } : message;
}

function laneRoutes(laneId: string): MessageRoutes {
  const lane = `lanes/${encodeURIComponent(laneId)}`;
  return { list: `${lane}/messages`, pins: `${lane}/pins`, message: 'messages' };
}
