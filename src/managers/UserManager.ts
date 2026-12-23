import type { Client } from '../client/Client.js';
import { User } from '../structures/User.js';
import type { Payload } from '../util/payload.js';

export class UserManager {
  readonly #client: Client;

  constructor(client: Client) {
    this.#client = client;
  }

  async fetch(id: string): Promise<User> {
    return new User(this.#client, await this.#client.rest.get<Payload>(`users/${encodeURIComponent(id)}`));
  }
}
