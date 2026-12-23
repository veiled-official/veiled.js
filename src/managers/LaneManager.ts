import { createLaneBody, editLaneBody, type LaneCreateOptions, type LaneEditOptions } from '../rest/laneBody.js';
import { Lane } from '../structures/Lane.js';
import type { Room } from '../structures/Room.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';

export type LanePosition = { lane: string | { id: string }; position: number; parent?: string | { id: string } | null };

export class LaneManager extends CacheManager<Lane> {
  declare readonly room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'room', { value: room });
  }

  fetch(lane: string): Promise<Lane>;
  fetch(): Promise<Collection<string, Lane>>;
  async fetch(lane?: string): Promise<Lane | Collection<string, Lane>> {
    if (lane !== undefined) return this.apply(readObject(await this.room.client.rest.get(lanePath(lane)), 'lane'));
    const lanes = (await this.#list()).map((data) => this.apply(data));
    return new Collection(lanes.map((item) => [item.id, item]));
  }

  apply(data: Payload): Lane {
    const cached = this.cache.get(readString(data, 'id'));
    if (cached) return applyChange(this.room.client, GatewayIntentBits.Rooms, cached, data);
    return this.#insert(new Lane(this.room, data));
  }

  async create(options: LaneCreateOptions): Promise<Lane> {
    const body = createLaneBody(this.room.roles.cache, options);
    const response = await this.room.client.rest.post(`${this.#roomPath}/lanes`, body);
    return this.#insert(new Lane(this.room, readObject(response, 'lane')));
  }

  async edit(lane: Lane, options: LaneEditOptions): Promise<Lane> {
    const { position } = options;
    const body = editLaneBody(this.room.roles.cache, options);
    let updated = lane;
    if (Object.keys(body).length > 0) updated = this.#changed(lane, readObject(await this.room.client.rest.patch(lanePath(lane.id), body), 'lane'));
    if (position === undefined) return updated;
    await this.setPositions([{ lane: lane.id, position }]);
    const moved = updated.clone();
    moved.position = position;
    return this.#live ? moved : this.cache.get(lane.id) ?? moved;
  }

  async delete(lane: IdResolvable, reason?: string): Promise<void> {
    assertSupported({ reason }, [], 'lane delete');
    const id = resolveId(lane);
    await this.room.client.rest.delete(lanePath(id));
    if (this.#live) return;
    this.cache.delete(id);
    this.room.client.lanes.cache.delete(id);
  }

  async duplicate(lane: Lane, name?: string): Promise<Lane> {
    const response = await this.room.client.rest.post(`${lanePath(lane.id)}/clone`, name === undefined ? {} : { newName: name });
    return this.#insert(new Lane(this.room, readObject(response, 'lane')));
  }

  async setPositions(positions: readonly LanePosition[]): Promise<Room> {
    const moves = positions
      .map(({ lane, position, parent, ...rest }) => {
        assertSupported(rest, [], 'lane position');
        const parentId = parent && resolveId(parent);
        return { laneId: resolveId(lane), position, parentId };
      })
      .sort((left, right) => left.position - right.position);
    const current = (await this.#list())
      .map((data) => ({ id: readString(data, 'id'), position: Number(data.position) }))
      .sort((left, right) => left.position - right.position);
    const moved = new Set(moves.map(({ laneId }) => laneId));
    const order: { laneId: string; parentId?: string | null | undefined }[] = current.filter(({ id }) => !moved.has(id)).map(({ id }) => ({ laneId: id }));
    for (const { laneId, position, parentId } of moves) order.splice(position, 0, { laneId, parentId });
    const lanes = order.map(({ laneId, parentId }, position) => ({ laneId, position, ...(parentId === undefined ? {} : { parentId }) }));
    await this.room.client.rest.post(`${this.#roomPath}/lanes/reorder`, { lanes });
    if (!this.#live) {
      for (const { laneId, position, parentId } of lanes) {
        const cached = this.cache.get(laneId);
        if (!cached) continue;
        cached.position = position;
        if (parentId !== undefined) cached.parentId = parentId;
      }
    }
    return this.room;
  }

  async #list(): Promise<Payload[]> {
    return readObjects(await this.room.client.rest.get(`${this.#roomPath}/lanes`), 'lanes');
  }

  #insert(lane: Lane): Lane {
    if (this.#live) return lane;
    this.cache.set(lane.id, lane);
    this.room.client.lanes.cache.set(lane.id, lane);
    return lane;
  }

  #changed(lane: Lane, data: Payload): Lane {
    const cached = this.cache.get(lane.id);
    if (cached) return applyChange(this.room.client, GatewayIntentBits.Rooms, cached, data);
    const updated = lane.clone();
    updated.patch(data);
    return updated;
  }

  get #live(): boolean {
    return this.room.client.intents.has(GatewayIntentBits.Rooms);
  }

  get #roomPath(): string {
    return `rooms/${encodeURIComponent(this.room.id)}`;
  }
}

function lanePath(id: string): string {
  return `lanes/${encodeURIComponent(id)}`;
}
