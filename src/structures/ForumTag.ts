import type { Client } from '../client/Client.js';
import { optionalString, readString, type Payload } from '../util/payload.js';
import { Structure } from './Structure.js';

export class ForumTag extends Structure {
  readonly laneId: string;
  name!: string;
  moderated!: boolean;
  emojiId!: string | null;
  emojiName!: string | null;

  constructor(client: Client, data: Payload) {
    super(client, data);
    this.laneId = readString(data, 'laneId');
    this.patch(data);
  }

  patch(data: Payload): void {
    this.name = readString(data, 'name');
    this.moderated = data.moderated === true;
    this.emojiId = optionalString(data, 'emojiId');
    this.emojiName = optionalString(data, 'emojiName');
  }
}
