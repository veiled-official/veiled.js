import type { ModalInput } from '../builders/ModalBuilder.js';
import type { Client } from '../client/Client.js';
import { awaitFirst, Collector, type CollectorOptions } from '../collectors/Collector.js';
import { modalSource } from '../collectors/sources.js';
import { isEphemeral, resolveEditBody, resolveReplyBody, type InteractionReplyOptions, type MessageEditOptions } from '../rest/messageBody.js';
import type { EphemeralMessage } from '../structures/EphemeralMessage.js';
import type { Message } from '../structures/Message.js';
import type { MessageFlagsResolvable } from '../util/MessageFlags.js';
import { readString, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { BaseInteraction } from './BaseInteraction.js';
import { interactionPath, isEphemeralSource, sourceMessageId } from './interactionPayload.js';
import { InteractionReply, sentReplyId } from './InteractionReply.js';
import type { ModalSubmitInteraction } from './ModalSubmitInteraction.js';

type AnswerState = {
  status: 'open' | 'sending' | 'deferred' | 'answered';
  wasDeferred: boolean;
  answersWith: 'reply' | 'update';
  ephemeral: boolean | null;
  reply: InteractionReply | null;
};

export type DeferReplyOptions = { ephemeral?: boolean; flags?: MessageFlagsResolvable };
export type AwaitModalSubmitOptions = Omit<CollectorOptions<[interaction: ModalSubmitInteraction]>, 'max' | 'idle'>;

export abstract class RepliableInteraction extends BaseInteraction {
  declare protected readonly state: AnswerState;
  declare protected readonly path: string;
  declare protected readonly sourceReply: { id: string; ephemeral: boolean } | null;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const { message } = payload;
    const state: AnswerState = { status: 'open', wasDeferred: false, answersWith: 'reply', ephemeral: null, reply: null };
    Object.defineProperties(this, {
      state: { value: state },
      path: { value: interactionPath(payload) },
      sourceReply: { value: message ? { id: sourceMessageId(message), ephemeral: isEphemeralSource(message) } : null },
    });
  }

  get deferred(): boolean {
    return this.state.wasDeferred;
  }

  get replied(): boolean {
    return this.state.status === 'answered';
  }

  get ephemeral(): boolean | null {
    return this.state.ephemeral;
  }

  async reply(options: string | InteractionReplyOptions): Promise<InteractionReply> {
    this.assertOpen();
    const body = await resolveReplyBody(this.client.rest, options);
    return this.sendReply('open', body);
  }

  async deferReply(options: DeferReplyOptions = {}): Promise<void> {
    await this.defer('reply', isEphemeral(options));
  }

  async editReply(options: string | MessageEditOptions): Promise<InteractionReply> {
    const { status, answersWith, ephemeral, reply } = this.state;
    if (status !== 'deferred') {
      if (!reply) throw notReplied();
      this.state.reply = await reply.edit(options);
      return this.state.reply;
    }
    const body = await resolveEditBody(this.client.rest, options);
    if (answersWith === 'update') return this.sendUpdate('deferred', body);
    const { attachmentIds, ...content } = body;
    return this.sendReply('deferred', { ...content, ephemeral: ephemeral === true });
  }

  async fetchReply(): Promise<Message | EphemeralMessage> {
    return this.existingReply().fetch();
  }

  async deleteReply(): Promise<void> {
    await this.existingReply().delete();
  }

  async followUp(options: string | InteractionReplyOptions): Promise<InteractionReply> {
    if (['open', 'sending'].includes(this.state.status)) throw notReplied();
    const body = await resolveReplyBody(this.client.rest, options);
    const isComponentRoute = !this.path.includes('commands');
    if (isComponentRoute && this.state.status === 'deferred') return this.answerDeferredWith(body);
    if (this.roomId === null && !body.ephemeral) {
      throw new VeiledError('UnsupportedOption', 'Veiled only supports ephemeral follow-ups in direct messages. Use interaction.dm.send().');
    }
    const response = await this.client.rest.post(this.route('followups'), isComponentRoute ? body : { type: 'reply', ...body });
    return this.toReply(response, body.ephemeral, body.ephemeral ? readString(response, 'interactionId') : sentReplyId(response));
  }

  protected async defer(answersWith: AnswerState['answersWith'], ephemeral: boolean): Promise<void> {
    await this.answer('open', 'deferred', { type: 'defer', ephemeral });
    Object.assign(this.state, { wasDeferred: true, answersWith, ephemeral });
  }

  protected async sendReply(from: AnswerState['status'], body: Payload & { ephemeral: boolean }): Promise<InteractionReply> {
    const response = await this.answer(from, 'answered', { type: 'reply', ...body });
    const reply = this.toReply(response, body.ephemeral, body.ephemeral ? this.id : sentReplyId(response));
    Object.assign(this.state, { ephemeral: body.ephemeral, reply });
    return reply;
  }

  protected async sendUpdate(from: AnswerState['status'], body: Payload): Promise<InteractionReply> {
    const source = this.requireSource();
    const response = await this.answer(from, 'answered', { type: 'update', ...body });
    this.state.reply = this.toReply(response, source.ephemeral, source.id);
    return this.state.reply;
  }

  protected async sendModal(modal: ModalInput): Promise<void> {
    if (this.roomId === null) throw new VeiledError('UnsupportedOption', 'Veiled does not deliver modal submissions from direct messages.');
    await this.answer('open', 'answered', { type: 'modal', modal });
  }

  protected awaitSubmittedModal(options: AwaitModalSubmitOptions): Promise<ModalSubmitInteraction> {
    return awaitFirst(new Collector(this.client, modalSource(this.id), { ...options, max: 1 }));
  }

  protected requireSource(): { id: string; ephemeral: boolean } {
    if (!this.sourceReply) throw new VeiledError('UnsupportedOption', 'This interaction has no source message to update.');
    return this.sourceReply;
  }

  protected assertOpen(): void {
    if (this.state.status !== 'open') throw alreadyReplied();
  }

  protected async answer(from: AnswerState['status'], to: AnswerState['status'], body: Payload): Promise<unknown> {
    if (this.state.status !== from) throw alreadyReplied();
    this.state.status = 'sending';
    try {
      const response = await this.client.rest.post(this.route('callback'), body);
      this.state.status = to;
      return response;
    } catch (error) {
      this.state.status = from;
      throw error;
    }
  }

  private async answerDeferredWith(body: Payload & { ephemeral: boolean }): Promise<InteractionReply> {
    const { answersWith } = this.state;
    const reply = await this.sendReply('deferred', body);
    if (answersWith === 'update') {
      const source = this.requireSource();
      this.state.reply = this.toReply(null, source.ephemeral, source.id);
    }
    return reply;
  }

  private existingReply(): InteractionReply {
    if (!this.state.reply) throw notReplied();
    return this.state.reply;
  }

  private toReply(response: unknown, ephemeral: boolean, id: string): InteractionReply {
    return new InteractionReply(this.messages, { id, ephemeral, path: this.path }, response);
  }

  private route(action: 'callback' | 'followups'): string {
    return `${this.path}${encodeURIComponent(this.id)}/${action}`;
  }
}

function alreadyReplied(): VeiledError {
  return new VeiledError('InteractionAlreadyReplied', 'This interaction already has an answer. Use editReply() or followUp().');
}

function notReplied(): VeiledError {
  return new VeiledError('InteractionNotReplied', 'This interaction has no reply yet. Use reply() or deferReply() first.');
}
