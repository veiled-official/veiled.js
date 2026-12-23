import type { Client } from '../client/Client.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import type { Message } from '../structures/Message.js';
import { Collection } from '../util/Collection.js';
import { assertSupported } from '../util/assertSupported.js';
import { readObjects } from '../util/payload.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { MessageManager, type BulkDeleteTarget, type FetchMessagesOptions } from './MessageManager.js';

export class ThreadMessageManager extends MessageManager {
  readonly threadId: string;

  constructor(client: Client, laneId: string, roomId: string, threadId: string) {
    super(client, laneId, roomId);
    this.threadId = threadId;
  }

  override send(options: string | MessageCreateOptions): Promise<Message> {
    const body = typeof options === 'string' ? { content: options } : options;
    return super.send({ ...body, threadId: this.threadId });
  }

  override fetch(message: string): Promise<Message>;
  override fetch(options?: FetchMessagesOptions): Promise<Collection<string, Message>>;
  override async fetch(target: string | FetchMessagesOptions = {}): Promise<Message | Collection<string, Message>> {
    if (typeof target === 'string') return super.fetch(target);
    assertSupported(target, ['limit', 'after'], 'thread message fetch');
    const { limit, after } = target;
    const path = `threads/${encodeURIComponent(this.threadId)}/messages${toQuery({ limit, cursor: after })}`;
    const messages = readObjects(await this.client.rest.get(path), 'messages').map((data) => this.add(data));
    return new Collection(messages.map((message) => [message.id, message]));
  }

  override async fetchPinned(): Promise<Collection<string, Message>> {
    return (await super.fetchPinned()).filter((message) => message.threadId === this.threadId);
  }

  override async bulkDelete(target: BulkDeleteTarget): Promise<number> {
    if (typeof target === 'number') {
      throw new VeiledError('UnsupportedOption', 'Veiled cannot list the newest messages of a thread. Pass the message IDs.');
    }
    return super.bulkDelete(target);
  }
}
