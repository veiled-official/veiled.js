import type { Client } from '../client/Client.js';
import { DmLane } from '../structures/DmLane.js';
import { PartialUser, User } from '../structures/User.js';
import { readObject, readString } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { CacheManager } from './CacheManager.js';

export class DmManager extends CacheManager<DmLane> {
  readonly #client: Client;

  constructor(client: Client) {
    super();
    this.#client = client;
  }

  add(id: string, recipient: User | PartialUser | null = null): DmLane {
    const lane = this.cache.get(id) ?? new DmLane(this.#client, id);
    if (recipient && recipient.id !== this.#client.user?.id && (!lane.recipient || !recipient.partial)) lane.recipient = recipient;
    this.cache.set(id, lane);
    return lane;
  }

  async create(user: IdResolvable): Promise<DmLane> {
    const id = resolveId(user);
    const cached = this.cache.find((lane) => lane.recipient?.id === id);
    if (cached) return cached;
    const response = await this.#client.rest.post('dms', { recipientIds: [id] });
    const channelId = readString(readObject(response, 'channel'), 'id');
    return this.add(channelId, user instanceof User ? user : new PartialUser(this.#client, { id }));
  }
}
