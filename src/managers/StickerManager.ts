import { Sticker } from '../structures/Sticker.js';
import type { Room } from '../structures/Room.js';
import { Collection } from '../util/Collection.js';
import { isPayload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export class StickerManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetch(): Promise<Collection<string, Sticker>> {
    const data = await this.#room.client.rest.get(`rooms/${encodeURIComponent(this.#room.id)}/stickers`);
    if (!Array.isArray(data) || !data.every(isPayload)) throw new VeiledError('MalformedResponse', 'Veiled did not return a sticker list.');
    return new Collection(data.map((item) => new Sticker(this.#room, item)).map((sticker) => [sticker.id, sticker]));
  }
}
