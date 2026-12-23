import type { Client } from '../client/Client.js';
import { toImageData } from '../rest/imageData.js';
import type { FileInput } from '../rest/messageBody.js';
import { Emoji } from '../structures/Emoji.js';
import type { Room } from '../structures/Room.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { isPayload, readString, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { VeiledError } from '../util/VeiledError.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';
import { syncCache, type Changes } from './syncCache.js';

export type EmojiCreateOptions = { attachment: FileInput; name: string; roles?: readonly IdResolvable[]; reason?: string };
export type EmojiEditOptions = { name?: string; roles?: readonly IdResolvable[]; available?: boolean; reason?: string };

export class EmojiManager extends CacheManager<Emoji> {
  declare readonly client: Client;
  readonly #room: Room;
  #loaded = false;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'client', { value: room.client });
    this.#room = room;
  }

  fetch(emoji: string): Promise<Emoji>;
  fetch(): Promise<Collection<string, Emoji>>;
  async fetch(emoji?: string): Promise<Emoji | Collection<string, Emoji>> {
    const emojis = this.#loaded && this.client.intents.has(GatewayIntentBits.Rooms) ? await this.#list() : await this.#prime();
    if (emoji === undefined) return emojis;
    const found = emojis.get(emoji);
    if (!found) throw new VeiledError('EmojiNotFound', `Veiled did not return the emoji ${emoji}.`);
    return found;
  }

  async create(options: EmojiCreateOptions): Promise<Emoji> {
    assertSupported(options, ['attachment', 'name', 'roles', 'reason'], 'emoji');
    const imageData = await toImageData(options.attachment);
    const body = { name: options.name, imageData, animated: imageData.startsWith('data:image/gif'), allowedRoleIds: options.roles?.map(resolveId) };
    const response = await this.client.rest.post(this.#path(), body, audit(options.reason));
    const emoji = new Emoji(this.#room, response as Payload);
    if (!this.client.intents.has(GatewayIntentBits.Rooms)) this.cache.set(emoji.id, emoji);
    return emoji;
  }

  async edit(emoji: IdResolvable, options: EmojiEditOptions): Promise<Emoji> {
    assertSupported(options, ['name', 'roles', 'available', 'reason'], 'emoji edit');
    const id = resolveId(emoji);
    const body = { name: options.name, available: options.available, allowedRoleIds: options.roles?.map(resolveId) };
    const data = await this.client.rest.patch(this.#path(id), body, audit(options.reason));
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the emoji.');
    return this.#read(data);
  }

  async delete(emoji: IdResolvable, reason?: string): Promise<void> {
    const id = resolveId(emoji);
    await this.client.rest.delete(this.#path(id), undefined, audit(reason));
    if (!this.client.intents.has(GatewayIntentBits.Rooms)) this.cache.delete(id);
  }

  async refresh(): Promise<Changes<Emoji> | null> {
    return this.#loaded ? this.#sync() : null;
  }

  async #list(): Promise<Collection<string, Emoji>> {
    const emojis = (await this.#load()).map((item) => this.#read(item));
    return new Collection(emojis.map((emoji) => [emoji.id, emoji]));
  }

  async #prime(): Promise<Collection<string, Emoji>> {
    await this.#sync();
    return new Collection(this.cache);
  }

  #sync(): Promise<Changes<Emoji>> {
    const run = this.#tail.then(async () => {
      const items = await this.#load();
      this.#loaded = true;
      return syncCache(this.cache, items, (item) => new Emoji(this.#room, item));
    });
    this.#tail = run.catch(() => undefined);
    return run;
  }

  #read(data: Payload): Emoji {
    const cached = this.cache.get(readString(data, 'id'));
    return cached ? applyChange(this.client, GatewayIntentBits.Rooms, cached, data) : new Emoji(this.#room, data);
  }

  async #load(): Promise<Payload[]> {
    const data = await this.client.rest.get(this.#path());
    if (!Array.isArray(data) || !data.every(isPayload)) throw new VeiledError('MalformedResponse', 'Veiled did not return an emoji list.');
    return data;
  }

  #path(emojiId?: string): string {
    const path = `rooms/${encodeURIComponent(this.#room.id)}/emojis`;
    return emojiId === undefined ? path : `${path}/${encodeURIComponent(emojiId)}`;
  }
}

function audit(reason: string | undefined): RequestInit {
  return reason === undefined ? {} : { headers: { 'x-audit-log-reason': encodeURIComponent(reason) } };
}
