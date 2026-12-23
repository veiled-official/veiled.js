import { awaitFirst, Collector } from '../collectors/Collector.js';
import { componentSource, type ComponentArgs, type ComponentCollectorOptions } from '../collectors/sources.js';
import type { MessageManager } from '../managers/MessageManager.js';
import { resolveEditBody, type MessageEditOptions } from '../rest/messageBody.js';
import { EphemeralMessage } from '../structures/EphemeralMessage.js';
import type { Message } from '../structures/Message.js';
import { isPayload, readObject, type Payload } from '../util/payload.js';
import type { MessageComponentInteraction } from './MessageComponentInteraction.js';

export type ReplyTarget = { id: string; ephemeral: boolean; path: string };

export class InteractionReply {
  readonly id: string;
  readonly ephemeral: boolean;
  readonly uploadFailures: readonly string[];
  readonly #messages: MessageManager;
  readonly #target: ReplyTarget;

  constructor(messages: MessageManager, target: ReplyTarget, response: unknown) {
    this.id = target.id;
    this.ephemeral = target.ephemeral;
    this.uploadFailures = isPayload(response) && Array.isArray(response.uploadFailures) ? response.uploadFailures.map(String) : [];
    this.#messages = messages;
    this.#target = target;
  }

  async fetch(): Promise<Message | EphemeralMessage> {
    if (!this.ephemeral) return this.#messages.fetch(this.id);
    const data = await this.#messages.client.rest.get<Payload>(this.#responsePath);
    return new EphemeralMessage(this.#messages.client, { ...data, id: this.id });
  }

  async edit(options: string | MessageEditOptions): Promise<InteractionReply> {
    const { rest } = this.#messages.client;
    if (!this.ephemeral) {
      const { uploadFailures } = await this.#messages.edit(this.id, options);
      return new InteractionReply(this.#messages, this.#target, { uploadFailures });
    }
    return new InteractionReply(this.#messages, this.#target, await rest.patch(this.#responsePath, await resolveEditBody(rest, options)));
  }

  async delete(): Promise<void> {
    if (this.ephemeral) await this.#messages.client.rest.delete(this.#responsePath);
    else await this.#messages.delete(this.id);
  }

  createMessageComponentCollector({ componentType, ...options }: ComponentCollectorOptions = {}): Collector<ComponentArgs> {
    return new Collector(this.#messages.client, componentSource({ messageId: this.id }, componentType), options);
  }

  awaitMessageComponent(options: Omit<ComponentCollectorOptions, 'max'> = {}): Promise<MessageComponentInteraction> {
    return awaitFirst(this.createMessageComponentCollector({ ...options, max: 1 }));
  }

  get #responsePath(): string {
    return `${this.#target.path}${encodeURIComponent(this.id)}/response`;
  }
}

export function sentReplyId(response: unknown): string {
  if (isPayload(response) && typeof response.messageId === 'string') return response.messageId;
  return String(readObject(response, 'message').id);
}
