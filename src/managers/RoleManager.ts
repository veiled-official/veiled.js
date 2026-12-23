import type { Client } from '../client/Client.js';
import { Role } from '../structures/Role.js';
import { roleBody, type RoleCreateOptions, type RoleEditOptions } from '../structures/roleBody.js';
import type { Room } from '../structures/Room.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { VeiledError } from '../util/VeiledError.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';
import { syncCache } from './syncCache.js';

export type RolePosition = { role: IdResolvable; position: number };

export class RoleManager extends CacheManager<Role> {
  declare readonly client: Client;
  readonly #room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'client', { value: room.client });
    this.#room = room;
  }

  get everyone(): Role | null {
    return this.cache.find((role) => role.everyone) ?? null;
  }

  fetch(role: string): Promise<Role | null>;
  fetch(): Promise<Collection<string, Role>>;
  async fetch(role?: string): Promise<Role | null | Collection<string, Role>> {
    const data = await this.client.rest.get(`${this.#roomPath()}/roles`);
    const items = readObjects(data, 'roles');
    if (!this.client.intents.has(GatewayIntentBits.Roles)) syncCache(this.cache, items, (item) => new Role(this.#room, item));
    const roles = new Collection(items.map((item) => this.#read(item)).map((item) => [item.id, item]));
    return role === undefined ? roles : roles.get(role) ?? null;
  }

  async create(options: RoleCreateOptions = {}): Promise<Role> {
    if ('position' in options) throw new VeiledError('UnsupportedOption', 'Veiled takes no position for a new role. Use setPosition().');
    const body = roleBody({ name: 'new role', ...options });
    const response = await this.client.rest.post(`${this.#roomPath()}/roles`, body);
    const role = new Role(this.#room, readObject(response, 'role'));
    if (!this.client.intents.has(GatewayIntentBits.Roles)) this.cache.set(role.id, role);
    return role;
  }

  async edit(role: IdResolvable, options: RoleEditOptions): Promise<Role> {
    const id = resolveId(role);
    const response = await this.client.rest.patch(`roles/${encodeURIComponent(id)}`, roleBody(options));
    return this.#read(readObject(response, 'role'));
  }

  async delete(role: IdResolvable): Promise<void> {
    const id = resolveId(role);
    await this.client.rest.delete(`roles/${encodeURIComponent(id)}`);
    if (!this.client.intents.has(GatewayIntentBits.Roles)) this.cache.delete(id);
  }

  async setPositions(positions: readonly RolePosition[]): Promise<Room> {
    const orders = positions.map(({ role, position }) => ({ roleId: resolveId(role), position }));
    await this.client.rest.put(`${this.#roomPath()}/roles/reorder`, { positions: orders });
    for (const { roleId, position } of orders) {
      const role = this.cache.get(roleId);
      if (role) role.position = position;
    }
    return this.#room;
  }

  #read(data: Payload): Role {
    const cached = this.cache.get(readString(data, 'id'));
    return cached ? applyChange(this.client, GatewayIntentBits.Roles, cached, data) : new Role(this.#room, data);
  }

  #roomPath(): string {
    return `rooms/${encodeURIComponent(this.#room.id)}`;
  }
}
