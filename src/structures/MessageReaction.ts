import { ReactionUserManager } from '../managers/ReactionUserManager.js';
import type { Message, PartialMessage } from './Message.js';
import { ReactionEmoji } from './ReactionEmoji.js';

export class MessageReaction {
  declare readonly message: Message | PartialMessage;
  readonly emoji: ReactionEmoji;
  readonly userIds = new Set<string>();
  readonly users: ReactionUserManager;

  constructor(message: Message | PartialMessage, emoji: string) {
    Object.defineProperty(this, 'message', { value: message });
    this.emoji = new ReactionEmoji(emoji);
    this.users = new ReactionUserManager(message, this.emoji);
  }

  get count(): number | null {
    return this.message.partial ? null : this.userIds.size;
  }

  get me(): boolean | null {
    return this.message.partial ? null : this.userIds.has(this.message.client.user?.id ?? '');
  }
}
