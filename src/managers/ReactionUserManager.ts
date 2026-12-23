import type { Message, PartialMessage } from '../structures/Message.js';
import type { ReactionEmoji } from '../structures/ReactionEmoji.js';
import { User } from '../structures/User.js';
import { Collection } from '../util/Collection.js';
import { readObject, readObjects } from '../util/payload.js';
import { toQuery } from '../util/url.js';

export class ReactionUserManager {
  readonly #message: Message | PartialMessage;
  readonly #emoji: ReactionEmoji;

  constructor(message: Message | PartialMessage, emoji: ReactionEmoji) {
    this.#message = message;
    this.#emoji = emoji;
  }

  async fetch(options: { limit?: number; after?: string } = {}): Promise<Collection<string, User>> {
    const { client } = this.#message;
    const data = await client.rest.get(`${this.#path}${toQuery({ limit: options.limit, after: options.after })}`);
    const users = readObjects(data, 'reactions').map((reaction) => new User(client, readObject(reaction, 'User')));
    return new Collection(users.map((user) => [user.id, user]));
  }

  async remove(user?: string | { id: string }): Promise<void> {
    const id = typeof user === 'object' ? user.id : user;
    const own = id === undefined || id === this.#message.client.user?.id;
    await this.#message.client.rest.delete(own ? this.#path : `${this.#path}/users/${encodeURIComponent(id)}`);
  }

  get #path(): string {
    return `messages/${encodeURIComponent(this.#message.id)}/reactions/${encodeURIComponent(this.#emoji.toString())}`;
  }
}
