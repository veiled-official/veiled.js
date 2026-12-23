import type { Client } from '../client/Client.js';
import type { Lane } from '../structures/Lane.js';
import { readObject, readString } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

export class ClientLaneManager extends CacheManager<Lane> {
  declare readonly client: Client;

  constructor(client: Client) {
    super();
    Object.defineProperty(this, 'client', { value: client });
  }

  async fetch(id: string): Promise<Lane> {
    const data = readObject(await this.client.rest.get(`lanes/${encodeURIComponent(id)}`), 'lane');
    const room = this.client.rooms.cache.get(readString(data, 'roomId'));
    if (!room) throw new VeiledError('RoomNotCached', `The room of the lane ${id} is not cached.`);
    return room.lanes.apply(data);
  }
}
