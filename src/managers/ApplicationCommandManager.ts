import type { Encodable } from '../builders/Builder.js';
import type { CommandData } from '../builders/commands.js';
import type { Client } from '../client/Client.js';
import { ApplicationCommand } from '../structures/ApplicationCommand.js';
import { Collection } from '../util/Collection.js';
import { readObjects } from '../util/payload.js';
import { toQuery } from '../util/url.js';

export class ApplicationCommandManager {
  readonly #client: Client;

  constructor(client: Client) {
    this.#client = client;
  }

  async set(commands: readonly Encodable<CommandData>[], roomId?: string): Promise<Collection<string, ApplicationCommand>> {
    return this.#read(await this.#client.rest.put(commandsPath(roomId), commands));
  }

  async fetch(options: { roomId?: string } = {}): Promise<Collection<string, ApplicationCommand>> {
    return this.#read(await this.#client.rest.get(commandsPath(options.roomId)));
  }

  async delete(command: string | { id: string }): Promise<void> {
    const id = typeof command === 'string' ? command : command.id;
    await this.#client.rest.delete(`bots/@me/commands/${encodeURIComponent(id)}`);
  }

  #read(data: unknown): Collection<string, ApplicationCommand> {
    const commands = readObjects(data, 'commands').map((command) => new ApplicationCommand(this.#client, command));
    return new Collection(commands.map((command) => [command.id, command]));
  }
}

function commandsPath(roomId: string | undefined): string {
  return `bots/@me/commands${toQuery({ roomId })}`;
}
