import type { Client } from '../client/Client.js';
import { CacheManager } from '../managers/CacheManager.js';
import { readString, type Payload } from '../util/payload.js';

export abstract class Structure {
  declare readonly client: Client;
  readonly id: string;

  constructor(client: Client, data: Payload) {
    Object.defineProperty(this, 'client', { value: client });
    this.id = readString(data, 'id');
  }

  clone(): this {
    return Object.create(Object.getPrototypeOf(this) as object, Object.getOwnPropertyDescriptors(this)) as this;
  }

  toJSON(): Record<string, unknown> {
    const entries = Object.entries(this).filter(([, value]) => !(value instanceof CacheManager));
    return Object.fromEntries(entries.map(([key, value]) => (value instanceof Structure ? [`${key}Id`, value.id] : [key, value])));
  }
}
