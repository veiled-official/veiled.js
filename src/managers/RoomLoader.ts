import type { Client } from '../client/Client.js';
import { VeiledApiError } from '../rest/VeiledApiError.js';
import { Lane } from '../structures/Lane.js';
import { Role } from '../structures/Role.js';
import { Room } from '../structures/Room.js';
import { readObjects, readString, type Payload } from '../util/payload.js';
import { syncCache, type Changes } from './syncCache.js';

const CONCURRENT_ROOMS = 10;

type Snapshot = { data: Payload; lanes: Payload[]; roles: Payload[] };

export class RoomLoader {
  readonly #client: Client;
  readonly #signal: AbortSignal;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(client: Client, signal: AbortSignal) {
    this.#client = client;
    this.#signal = signal;
  }

  async idle(): Promise<void> {
    await this.#tail;
  }

  loadAll(): Promise<void> {
    return this.#queue(async () => {
      const pending = (await this.#fetchRooms()).entries();
      const loaded: [index: number, snapshot: Snapshot][] = [];
      const worker = async () => {
        for (const [index, data] of pending) {
          const [snapshot] = await Promise.all([this.#fetchSnapshot(data), this.#refreshLoaded(readString(data, 'id'))]);
          if (snapshot) loaded.push([index, snapshot]);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENT_ROOMS }, worker));
      this.#signal.throwIfAborted();
      const snapshots = loaded.sort(([left], [right]) => left - right).map(([, snapshot]) => snapshot);
      const listed = new Set(snapshots.map(({ data }) => data.id));
      for (const id of [...this.#client.rooms.cache.keys()]) if (!listed.has(id)) this.#remove(id);
      for (const snapshot of snapshots) this.#store(snapshot);
    });
  }

  addRoom(roomId: string): Promise<Room | null> {
    return this.#queue(async () => {
      if (this.#client.rooms.cache.has(roomId)) return null;
      const data = (await this.#fetchRooms()).find(({ id }) => id === roomId);
      const snapshot = data ? await this.#fetchSnapshot(data) : null;
      this.#signal.throwIfAborted();
      return snapshot ? this.#store(snapshot) : null;
    });
  }

  refreshRoom(roomId: string): Promise<[previous: Room, current: Room] | null> {
    return this.#queue(async () => {
      const data = (await this.#fetchRooms()).find(({ id }) => id === roomId);
      this.#signal.throwIfAborted();
      const room = this.#client.rooms.cache.get(roomId);
      if (!data || !room) return null;
      const previous = room.clone();
      room.patch(data);
      return JSON.stringify(previous) === JSON.stringify(room) ? null : [previous, room];
    });
  }

  refreshLanes(roomId: string): Promise<Changes<Lane> | null> {
    return this.#refreshChildren(roomId, 'lanes', (room, items) => this.#syncLanes(room, items));
  }

  refreshRoles(roomId: string): Promise<Changes<Role> | null> {
    return this.#refreshChildren(roomId, 'roles', syncRoles);
  }

  removeRoom(roomId: string): Promise<Room | null> {
    return this.#queue(async () => this.#remove(roomId));
  }

  #refreshChildren<T>(roomId: string, key: 'lanes' | 'roles', apply: (room: Room, items: Payload[]) => T): Promise<T | null> {
    return this.#queue(async () => {
      if (!this.#client.rooms.cache.has(roomId)) return null;
      const items = await this.#fetchChildren(roomId, key).catch(ignoreLostAccess);
      this.#signal.throwIfAborted();
      const room = this.#client.rooms.cache.get(roomId);
      return items && room ? apply(room, items) : null;
    });
  }

  #queue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#tail.then(task);
    this.#tail = run.catch(() => undefined);
    return run;
  }

  async #fetchRooms(): Promise<Payload[]> {
    return readObjects(await this.#client.rest.get('bots/@me/rooms', { signal: this.#signal }), 'rooms');
  }

  async #fetchChildren(roomId: string, key: 'lanes' | 'roles'): Promise<Payload[]> {
    const path = `rooms/${encodeURIComponent(roomId)}/${key}`;
    return readObjects(await this.#client.rest.get(path, { signal: this.#signal }), key);
  }

  async #fetchSnapshot(data: Payload): Promise<Snapshot | null> {
    const id = readString(data, 'id');
    const children = Promise.all([this.#fetchChildren(id, 'lanes'), this.#fetchChildren(id, 'roles')]);
    const loaded = await children.catch(ignoreLostAccess);
    return loaded ? { data, lanes: loaded[0], roles: loaded[1] } : null;
  }

  #store({ data, lanes, roles }: Snapshot): Room {
    const { cache } = this.#client.rooms;
    const id = readString(data, 'id');
    const room = cache.get(id) ?? new Room(this.#client, data);
    room.patch(data);
    cache.set(id, room);
    this.#syncLanes(room, lanes);
    syncRoles(room, roles);
    this.#forgetUnreplayed(room);
    return room;
  }

  #forgetUnreplayed(room: Room): void {
    const { me } = room.members;
    room.members.cache.clear();
    if (me) room.members.cache.set(me.id, me);
    for (const lane of room.lanes.cache.values()) lane.permissionOverwrites.cache.clear();
  }

  async #refreshLoaded(roomId: string): Promise<void> {
    const room = this.#client.rooms.cache.get(roomId);
    if (!room) return;
    const { me } = room.members;
    await Promise.all([
      room.emojis.refresh().catch(ignoreLostAccess),
      me && room.members.fetchMe().catch(() => room.members.cache.delete(me.id)),
    ]);
  }

  #syncLanes(room: Room, items: Payload[]): Changes<Lane> {
    const changes = syncCache(room.lanes.cache, items, (data) => new Lane(room, data));
    for (const lane of changes.created) this.#client.lanes.cache.set(lane.id, lane);
    for (const lane of changes.deleted) this.#client.lanes.cache.delete(lane.id);
    return changes;
  }

  #remove(roomId: string): Room | null {
    const room = this.#client.rooms.cache.get(roomId);
    if (!room) return null;
    this.#client.rooms.cache.delete(roomId);
    for (const id of room.lanes.cache.keys()) this.#client.lanes.cache.delete(id);
    return room;
  }
}

function syncRoles(room: Room, items: Payload[]): Changes<Role> {
  return syncCache(room.roles.cache, items, (data) => new Role(room, data));
}

function ignoreLostAccess(error: unknown): null {
  if (error instanceof VeiledApiError && (error.status === 403 || error.status === 404)) return null;
  throw error;
}
