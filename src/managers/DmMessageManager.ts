import type { Client } from '../client/Client.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import type { Message } from '../structures/Message.js';
import type { ReactionEmoji } from '../structures/ReactionEmoji.js';
import { User } from '../structures/User.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { readObject, readObjects, readString } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { MessageManager, type BulkDeleteTarget, type FetchMessagesOptions } from './MessageManager.js';

const SEND_OPTIONS = ['content', 'embeds', 'components', 'flags', 'files', 'replyToId'];

export class DmMessageManager extends MessageManager {
  constructor(client: Client, channelId: string) {
    const channel = `dms/${encodeURIComponent(channelId)}`;
    super(client, channelId, null, { list: `${channel}/messages`, pins: `${channel}/pins`, message: 'dms/messages' });
  }

  override async send(options: string | MessageCreateOptions): Promise<Message> {
    if (typeof options !== 'string') assertSupported(options, SEND_OPTIONS, 'direct message');
    return super.send(options);
  }

  override fetch(message: string): Promise<Message>;
  override fetch(options?: FetchMessagesOptions): Promise<Collection<string, Message>>;
  override async fetch(target: string | FetchMessagesOptions = {}): Promise<Message | Collection<string, Message>> {
    if (typeof target === 'string') return super.fetch(target);
    assertSupported(target, ['limit', 'before', 'after', 'around'], 'direct message fetch');
    return super.fetch(target);
  }

  override async bulkDelete(_target: BulkDeleteTarget): Promise<number> {
    throw new VeiledError('UnsupportedOption', 'Veiled cannot bulk delete direct messages.');
  }

  override async fetchReactionUsers(message: string, emoji: ReactionEmoji, options: { limit?: number; after?: string } = {}): Promise<Collection<string, User>> {
    assertSupported(options, [], 'direct message reaction fetch');
    const data = await this.client.rest.get(`${this.messagePath(message)}/reactions`);
    const reactions = readObjects(data, 'reactions').filter((reaction) => readString(reaction, 'emoji') === emoji.toString());
    const users = reactions.map((reaction) => new User(this.client, readObject(reaction, 'User')));
    return new Collection(users.map((user) => [user.id, user]));
  }

  override async removeReaction(message: string, emoji: ReactionEmoji, userId?: string): Promise<void> {
    if (userId !== undefined && userId !== this.client.user?.id) {
      throw new VeiledError('UnsupportedOption', 'Veiled cannot remove the reaction of another user in a direct message.');
    }
    await super.removeReaction(message, emoji);
  }
}
