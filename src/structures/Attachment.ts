import type { Client } from '../client/Client.js';
import { optionalNumber, optionalString, readString, type Payload } from '../util/payload.js';
import { Structure } from './Structure.js';

export class Attachment extends Structure {
  readonly name: string;
  readonly url: string;
  readonly size: number;
  readonly contentType: string | null;
  readonly description: string | null;
  readonly width: number | null;
  readonly height: number | null;

  constructor(client: Client, data: Payload) {
    super(client, data);
    this.name = readString(data, 'filename');
    this.url = new URL(readString(data, 'url'), client.rest.apiUrl).href;
    this.size = optionalNumber(data, 'size') ?? 0;
    this.contentType = optionalString(data, 'mimeType');
    this.description = optionalString(data, 'description');
    this.width = optionalNumber(data, 'width');
    this.height = optionalNumber(data, 'height');
  }
}
