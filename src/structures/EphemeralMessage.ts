import type { ComponentData } from '../builders/components.js';
import type { Client } from '../client/Client.js';
import { Collection } from '../util/Collection.js';
import { restoreMentions } from '../util/mentionMarkup.js';
import { isPayload, optionalString, type Payload } from '../util/payload.js';
import { Attachment } from './Attachment.js';
import { readEmbed, type EmbedData } from './embed.js';
import { Structure } from './Structure.js';

export class EphemeralMessage extends Structure {
  readonly ephemeral = true;
  readonly content: string;
  readonly embeds: EmbedData[];
  readonly components: ComponentData[];
  readonly attachments: Collection<string, Attachment>;

  constructor(client: Client, data: Payload) {
    super(client, data);
    const list = (key: string) => (Array.isArray(data[key]) ? data[key].filter(isPayload) : []);
    this.content = restoreMentions(optionalString(data, 'content') ?? '');
    this.embeds = list('embeds').map(readEmbed);
    this.components = list('components') as ComponentData[];
    this.attachments = new Collection(list('attachments').map((file) => new Attachment(client, file)).map((file) => [file.id, file]));
  }
}
