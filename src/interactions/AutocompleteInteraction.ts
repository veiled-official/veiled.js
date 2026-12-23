import type { CommandChoice } from '../builders/commandOptions.js';
import type { Client } from '../client/Client.js';
import type { Member } from '../structures/Member.js';
import { readObject, readString, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { BaseInteraction } from './BaseInteraction.js';
import { readOptions } from './CommandInteraction.js';
import type { CommandOptionResolver } from './CommandOptionResolver.js';
import { ResolvedData } from './ResolvedData.js';

export class AutocompleteInteraction extends BaseInteraction {
  declare readonly roomId: string;
  declare readonly member: Member;
  readonly commandId: string;
  readonly commandName: string;
  readonly options: CommandOptionResolver;
  responded = false;

  constructor(client: Client, payload: Payload) {
    super(client, payload);
    const data = readObject(payload, 'data');
    this.commandId = readString(data, 'id');
    this.commandName = readString(data, 'name');
    this.options = readOptions(data, new ResolvedData(client, this.roomId, data));
  }

  async respond(choices: readonly CommandChoice[]): Promise<void> {
    if (this.responded) throw new VeiledError('InteractionAlreadyReplied', 'This autocomplete interaction already has an answer.');
    this.responded = true;
    try {
      await this.client.rest.post(`interactions/commands/${encodeURIComponent(this.id)}/callback`, { type: 'autocomplete', choices });
    } catch (error) {
      this.responded = false;
      throw error;
    }
  }
}
