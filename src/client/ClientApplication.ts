import { ApplicationCommandManager } from '../managers/ApplicationCommandManager.js';
import { optionalString, readString, type Payload } from '../util/payload.js';
import type { Client } from './Client.js';

export class ClientApplication {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  declare readonly commands: ApplicationCommandManager;

  constructor(client: Client, data: Payload) {
    Object.defineProperty(this, 'commands', { value: new ApplicationCommandManager(client) });
    this.id = readString(data, 'id');
    this.name = readString(data, 'name');
    this.description = optionalString(data, 'description');
  }
}
