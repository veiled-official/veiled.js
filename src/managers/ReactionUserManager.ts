import type { Message, PartialMessage } from '../structures/Message.js';
import type { ReactionEmoji } from '../structures/ReactionEmoji.js';
import type { User } from '../structures/User.js';
import type { Collection } from '../util/Collection.js';

export class ReactionUserManager {
  readonly #message: Message | PartialMessage;
  readonly #emoji: ReactionEmoji;

  constructor(message: Message | PartialMessage, emoji: ReactionEmoji) {
    this.#message = message;
    this.#emoji = emoji;
  }

  fetch(options: { limit?: number; after?: string } = {}): Promise<Collection<string, User>> {
    return this.#message.manager.fetchReactionUsers(this.#message.id, this.#emoji, options);
  }

  remove(user?: string | { id: string }): Promise<void> {
    return this.#message.manager.removeReaction(this.#message.id, this.#emoji, typeof user === 'object' ? user.id : user);
  }
}
