import type { Message } from '../structures/Message.js';
import { MessageReaction } from '../structures/MessageReaction.js';
import { ReactionEmoji } from '../structures/ReactionEmoji.js';
import { readString, type Payload } from '../util/payload.js';
import { CacheManager } from './CacheManager.js';

export class ReactionManager extends CacheManager<MessageReaction> {
  readonly #message: Message;

  constructor(message: Message) {
    super();
    this.#message = message;
  }

  replace(items: Payload[]): void {
    this.cache.clear();
    for (const item of items) this.add(readString(item, 'emoji'), readString(item, 'userId'));
  }

  add(emoji: string, userId: string): MessageReaction {
    const key = reactionKey(emoji);
    const reaction = this.cache.get(key) ?? new MessageReaction(this.#message, emoji);
    reaction.userIds.add(userId);
    this.cache.set(key, reaction);
    return reaction;
  }

  remove(emoji: string, userId: string): MessageReaction {
    const key = reactionKey(emoji);
    const reaction = this.cache.get(key) ?? new MessageReaction(this.#message, emoji);
    reaction.userIds.delete(userId);
    if (reaction.userIds.size === 0) this.cache.delete(key);
    return reaction;
  }
}

function reactionKey(text: string): string {
  const emoji = new ReactionEmoji(text);
  return emoji.id ?? emoji.name;
}
