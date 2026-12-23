import type { Client } from '../client/Client.js';
import { resolveEditBody, type MessageEditOptions } from '../rest/messageBody.js';
import { isPayload, optionalString, readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import type { InteractionReply } from './InteractionReply.js';
import { readSourceMessage, type SourceMessage } from './MessageComponentInteraction.js';
import { RepliableInteraction } from './RepliableInteraction.js';

type ModalField = { customId: string; value: string | string[] };

export class ModalSubmitFields {
  readonly fields: ReadonlyMap<string, ModalField>;

  constructor(data: Payload) {
    const inputs = readObjects(data, 'components').flatMap((row) => {
      if (isPayload(row.component)) return [row.component];
      return Array.isArray(row.components) ? row.components.filter(isPayload) : [];
    });
    this.fields = new Map(inputs.map(readField).map((field) => [field.customId, field]));
  }

  getTextInputValue(customId: string): string {
    const { value } = this.#field(customId);
    if (typeof value !== 'string') throw typeMismatch(customId);
    return value;
  }

  getStringSelectValues(customId: string): string[] {
    const { value } = this.#field(customId);
    if (typeof value === 'string') throw typeMismatch(customId);
    return value;
  }

  #field(customId: string): ModalField {
    const field = this.fields.get(customId);
    if (!field) throw new VeiledError('OptionNotFound', `The modal has no field "${customId}".`);
    return field;
  }
}

export class ModalSubmitInteraction extends RepliableInteraction {
  readonly customId: string;
  readonly parentInteractionId: string | null;
  readonly fields: ModalSubmitFields;
  readonly message: SourceMessage | null;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const data = readObject(payload, 'data');
    this.customId = readString(data, 'custom_id');
    this.parentInteractionId = optionalString(payload, 'parent_interaction_id');
    this.fields = new ModalSubmitFields(data);
    this.message = isPayload(payload.message) ? readSourceMessage(this.messages, payload.message) : null;
  }

  isFromMessage(): boolean {
    return this.message !== null;
  }

  async update(options: string | MessageEditOptions): Promise<InteractionReply> {
    this.assertOpen();
    return this.sendUpdate('open', await resolveEditBody(this.client.rest, options));
  }

  async deferUpdate(): Promise<void> {
    this.requireSource();
    await this.defer('update', false);
  }
}

function readField(input: Payload): ModalField {
  const value = Array.isArray(input.values) ? input.values.map(String) : readString(input, 'value');
  return { customId: readString(input, 'custom_id'), value };
}

function typeMismatch(customId: string): VeiledError {
  return new VeiledError('OptionTypeMismatch', `The modal field "${customId}" has a different type.`);
}
