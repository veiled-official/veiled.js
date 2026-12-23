import { optionalString, readString, type Payload } from '../util/payload.js';

export class ClientApplication {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;

  constructor(data: Payload) {
    this.id = readString(data, 'id');
    this.name = readString(data, 'name');
    this.description = optionalString(data, 'description');
  }
}
