import type { Client } from '../client/Client.js';
import { Ban } from '../structures/Ban.js';
import type { Room } from '../structures/Room.js';
import { PartialUser, User } from '../structures/User.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { isPayload, readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

const SECONDS_PER_DAY = 86_400;

export type BanOptions = { reason?: string; deleteMessageSeconds?: number };
export type FetchBansOptions = { limit?: number; before?: string; after?: string };

export class BanManager extends CacheManager<Ban> {
  declare readonly client: Client;
  readonly #room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'client', { value: room.client });
    this.#room = room;
  }

  fetch(user: string): Promise<Ban>;
  fetch(options?: FetchBansOptions): Promise<Collection<string, Ban>>;
  async fetch(target: string | FetchBansOptions = {}): Promise<Ban | Collection<string, Ban>> {
    if (typeof target !== 'string') {
      assertSupported(target, ['limit', 'before', 'after'], 'ban fetch');
      return this.#list(toQuery(target));
    }
    const ban = (await this.#list('')).get(target);
    if (!ban) throw new VeiledError('BanNotFound', `The user ${target} is not banned.`);
    return ban;
  }

  async create(user: IdResolvable, options: BanOptions = {}): Promise<Ban> {
    assertSupported(options, ['reason', 'deleteMessageSeconds'], 'ban');
    const { reason, deleteMessageSeconds } = options;
    const days = deleteMessageSeconds === undefined ? undefined : deleteMessageSeconds / SECONDS_PER_DAY;
    if (days !== undefined && !Number.isInteger(days)) {
      throw new VeiledError('UnsupportedOption', 'Veiled deletes messages in whole days. Use a multiple of 86400 seconds.');
    }
    const id = resolveId(user);
    const response = await this.client.rest.put(this.#path(id), { reason, deleteMessageDays: days });
    const known = this.#room.members.cache.get(id)?.user ?? new PartialUser(this.client, { id });
    const ban = new Ban(this.#room, known, readObject(response, 'ban'));
    this.cache.set(id, ban);
    if (!this.client.intents.has(GatewayIntentBits.Moderation)) this.#room.members.cache.delete(id);
    return ban;
  }

  async remove(user: IdResolvable): Promise<void> {
    const id = resolveId(user);
    await this.client.rest.delete(this.#path(id));
    if (!this.client.intents.has(GatewayIntentBits.Moderation)) this.cache.delete(id);
  }

  async #list(query: string): Promise<Collection<string, Ban>> {
    const data = await this.client.rest.get(`rooms/${encodeURIComponent(this.#room.id)}/bans${query}`);
    const bans = readObjects(data, 'bans').map((item) => this.#read(item));
    for (const ban of bans) this.cache.set(ban.id, ban);
    return new Collection(bans.map((ban) => [ban.id, ban]));
  }

  #read(data: Payload): Ban {
    const user = isPayload(data.user) ? new User(this.client, data.user) : new PartialUser(this.client, { id: readString(data, 'userId') });
    return new Ban(this.#room, user, data);
  }

  #path(id: string): string {
    return `rooms/${encodeURIComponent(this.#room.id)}/bans/${encodeURIComponent(id)}`;
  }
}
