import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

let server: FakeVeiled;
let client: Client;

beforeEach(async () => {
  server = await new FakeVeiled().start();
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages], apiUrl: server.url });
  await client.login(token);
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const receive = (event: string, payload: unknown) => server.sockets[0]!.emit(event, payload);

function record(): string[] {
  const seen: string[] = [];
  for (const name of [Events.RoomCreate, Events.RoomDelete, Events.LaneCreate, Events.LaneDelete, Events.RoleCreate, Events.RoleDelete] as const) {
    client.on(name as 'laneCreate', ({ name: item }) => void seen.push(`${name} ${item}`));
  }
  for (const name of [Events.RoomUpdate, Events.LaneUpdate, Events.RoleUpdate] as const) {
    client.on(name as 'laneUpdate', (previous, current) => void seen.push(`${name} ${previous.name} ${current.name}`));
  }
  return seen;
}

type Items = Record<string, Record<string, unknown>[]>;

function change(route: string, key: string, edit: (items: Record<string, unknown>[]) => Record<string, unknown>[], extra = {}): void {
  const items = (server.routes.get(route)!().body as Items)[key]!;
  server.reply(route, { [key]: edit(structuredClone(items)) }, extra);
}

describe('Cache events', () => {
  it('follows lane changes, and keeps the same lane object', async () => {
    const seen = record();
    const lane = client.lanes.cache.get('lane-1')!;
    change('GET /rooms/room-1/lanes', 'lanes', ([, general]) => [{ ...general, name: 'renamed' }, { ...general, id: 'lane-2', name: 'new' }]);
    receive('LANE_UPDATE', { roomId: 'room-1', laneId: 'lane-1' });
    receive('LANE_REORDER', { roomId: 'room-1', lanes: [] });
    await vi.waitFor(() => expect(seen).toEqual(['laneCreate new', 'laneUpdate general renamed', 'laneDelete Talk']));
    expect([lane.name, client.lanes.cache.get('lane-1'), [...client.lanes.cache.keys()]]).toEqual(['renamed', lane, ['lane-1', 'lane-2']]);
  });

  it('follows role and room changes', async () => {
    const seen = record();
    change('GET /rooms/room-1/roles', 'roles', ([everyone]) => [{ ...everyone, permissions: '8' }]);
    change('GET /bots/@me/rooms', 'rooms', ([room]) => [{ ...room, name: 'Renamed' }]);
    receive('ROLE_UPDATE', { roomId: 'room-1', roleId: 'role-1' });
    receive('ROOM_UPDATE', { roomId: 'room-1' });
    await vi.waitFor(() => expect(seen).toEqual(['roleUpdate @everyone @everyone', 'roomUpdate First Renamed']));
  });

  it('adds and removes rooms once', async () => {
    const seen = record();
    change('GET /bots/@me/rooms', 'rooms', ([room]) => [room!, { ...room, id: 'room-2', name: 'Second' }]);
    server.reply('GET /rooms/room-2/lanes', { lanes: [{ id: 'lane-9', name: 'x', type: 'TEXT', createdAt: '2026-01-01T00:00:00Z' }] });
    server.reply('GET /rooms/room-2/roles', { roles: [] });
    receive('BOT_ROOM_ADD', { roomId: 'room-2' });
    await vi.waitFor(() => expect(client.lanes.cache.has('lane-9')).toBe(true));
    receive('ROOM_DELETE', { roomId: 'room-2' });
    receive('BOT_ROOM_REMOVE', { roomId: 'room-2' });
    await vi.waitFor(() => expect(seen).toEqual(['roomCreate Second', 'roomDelete Second']));
    expect(client.lanes.cache.has('lane-9')).toBe(false);
  });

  it('waits for a new lane before it delivers a message from that lane', async () => {
    const load = Promise.withResolvers<void>();
    change('GET /rooms/room-1/lanes', 'lanes', (lanes) => [...lanes, { ...lanes[1], id: 'lane-2', name: 'new' }], { wait: load.promise });
    const lanes: (string | undefined)[] = [];
    client.on(Events.MessageCreate, (message) => void lanes.push(message.lane?.name));
    receive('LANE_CREATE', { roomId: 'room-1', laneId: 'lane-2' });
    receive('MESSAGE_CREATE', messageData('m1', { laneId: 'lane-2' }));
    await vi.waitFor(() => expect(server.requests.at(-1)?.path).toBe('/rooms/room-1/lanes'));
    load.resolve();
    await vi.waitFor(() => expect(lanes).toEqual(['new']));
  });

  it('reports a failed refresh, and recovers with the next event', async () => {
    const failed = vi.fn();
    client.on(Events.ShardError, failed);
    const lanes = server.routes.get('GET /rooms/room-1/lanes')!;
    server.reply('GET /rooms/room-1/lanes', { error: 'Down' }, { status: 500 });
    receive('LANE_UPDATE', { roomId: 'room-1' });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    server.routes.set('GET /rooms/room-1/lanes', lanes);
    const seen = record();
    change('GET /rooms/room-1/lanes', 'lanes', ([category]) => [category!]);
    receive('LANE_DELETE', { roomId: 'room-1', laneId: 'lane-1' });
    await vi.waitFor(() => expect(seen).toEqual(['laneDelete general']));
  });

  it('stays silent when the client is destroyed during a refresh', async () => {
    const failed = vi.fn();
    client.on(Events.ShardError, failed).on(Events.Error, failed);
    change('GET /rooms/room-1/lanes', 'lanes', () => [], { wait: new Promise<void>(() => undefined) });
    receive('LANE_UPDATE', { roomId: 'room-1' });
    await vi.waitFor(() => expect(server.requests.at(-1)?.path).toBe('/rooms/room-1/lanes'));
    client.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(failed).not.toHaveBeenCalled();
  });
});
