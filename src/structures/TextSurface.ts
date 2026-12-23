import { awaitCollected, Collector, type AwaitOptions, type CollectorOptions } from '../collectors/Collector.js';
import { messageSource } from '../collectors/sources.js';
import type { BulkDeleteTarget, MessageManager } from '../managers/MessageManager.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import type { Collection } from '../util/Collection.js';
import type { Message } from './Message.js';
import { Structure } from './Structure.js';

export abstract class TextSurface extends Structure {
  abstract readonly messages: MessageManager;

  send(options: string | MessageCreateOptions): Promise<Message> {
    return this.messages.send(options);
  }

  bulkDelete(messages: BulkDeleteTarget): Promise<number> {
    return this.messages.bulkDelete(messages);
  }

  createMessageCollector(options: CollectorOptions<[message: Message]> = {}): Collector<[message: Message]> {
    return new Collector(this.client, messageSource(this.id), options);
  }

  awaitMessages({ errors, ...options }: AwaitOptions<[message: Message]> = {}): Promise<Collection<string, Message>> {
    return awaitCollected(this.createMessageCollector(options), errors);
  }

  override toString(): string {
    return `<#${this.id}>`;
  }
}
