import { once } from 'node:events';
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, type ClientOptions, type GatewayEvent } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

let server: FakeVeiled;
let clients: Client[];

beforeEach(async () => {
  server = await new FakeVeiled().start();
  clients = [];
});

afterEach(async () => {
  for (const client of clients) client.destroy();
  await server.stop();
});

function createClient(options: Partial<ClientOptions> = {}): Client {
  const client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages], apiUrl: server.url, ...options });
  clients.push(client);
  return client;
}

function collectRaw(client: Client): string[] {
  const seen: string[] = [];
  client.on(Events.Raw, ({ event }: GatewayEvent) => void seen.push(event));
  return seen;
}

describe('Client login', () => {
  it('loads identity, rooms, lanes and roles before clientReady', async () => {
    const client = createClient({ shard: [0, 1] });
    const ready = vi.fn();
    client.once(Events.ClientReady, (value) => ready(value.user.username, value.rooms.cache.size, value.lanes.cache.size));
    await client.login(token);

    expect(ready).toHaveBeenCalledExactlyOnceWith('testbot', 1, 2);
    expect(client.isReady()).toBe(true);
    expect(client.application?.name).toBe('Test App');
    expect(server.requests.map(({ path }) => path).slice(0, 3)).toEqual(['/bots/@me', '/bots/gateway', '/bots/@me/rooms']);
    expect(server.requests.every(({ authorization }) => authorization === `Bot ${token}`)).toBe(true);
    expect(server.sockets[0]?.handshake.auth).toEqual({ token: `Bot ${token}`, intents: 5, shard: [0, 1] });

    const room = client.rooms.cache.get('room-1');
    const lane = client.lanes.cache.get('lane-1');
    expect(room).toMatchObject({ name: 'First', ownerId: 'owner-1', memberCount: 3 });
    expect(room?.installedPermissions.toArray()).toEqual(['ViewLanes', 'SendMessages']);
    expect(room?.roles.cache.first()).toMatchObject({ name: '@everyone', everyone: true });
    expect(lane).toMatchObject({ name: 'general', type: 'TEXT', topic: 'Hello', slowmode: 5 });
    expect([lane?.room, lane?.parent?.name]).toEqual([room, 'Talk']);
  });

  it('holds events that arrive during the cache load, then delivers them in order', async () => {
    const load = Promise.withResolvers<void>();
    const roles = server.routes.get('GET /rooms/room-1/roles')!();
    server.reply('GET /rooms/room-1/roles', roles.body, { wait: load.promise });
    const client = createClient();
    const order = collectRaw(client);
    client.once(Events.ClientReady, () => void order.push('ready'));
    const login = client.login(token);
    await vi.waitFor(() => expect(server.requests.at(-1)?.path).toMatch(/lanes|roles/));
    server.sockets[0]!.emit('MESSAGE_CREATE', messageData('m1', { gateway_event_id: 'a', gateway_event_replayed: true }));
    server.sockets[0]!.emit('TYPING_START', {});
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect([order, server.acknowledged]).toEqual([[], []]);
    load.resolve();
    await login;
    await vi.waitFor(() => expect(order).toEqual(['ready', 'MESSAGE_CREATE', 'TYPING_START']));
    await vi.waitFor(() => expect(server.acknowledged).toEqual(['a']));
  });

  it('skips a room that the bot left during the load', async () => {
    server.reply('GET /rooms/room-1/lanes', { error: 'Access denied' }, { status: 403 });
    const client = createClient();
    await client.login(token);
    expect(client.rooms.cache.size).toBe(0);
  });

  it('rejects login and closes the connection when the load fails', async () => {
    server.reply('GET /rooms/room-1/lanes', { error: 'Down' }, { status: 500 });
    const client = createClient();
    await expect(client.login(token)).rejects.toMatchObject({ status: 500 });
    expect([client.isReady(), client.user, client.gateway]).toEqual([false, null, null]);
    await vi.waitFor(() => expect(server.io.engine.clientsCount).toBe(0));
  });

  it('rejects a gateway refusal, and allows a second login', async () => {
    let refuse = true;
    server.io.use((_socket, next) => next(refuse ? new Error('Invalid bot token') : undefined));
    const client = createClient();
    await expect(client.login(token)).rejects.toThrow(/Invalid bot token/);
    refuse = false;
    await client.login(token);
    await expect(client.login(token)).rejects.toMatchObject({ code: 'AlreadyLoggedIn' });
    expect(client.isReady()).toBe(true);
  });

  it('stops a login when the client is destroyed', async () => {
    const load = Promise.withResolvers<void>();
    server.reply('GET /bots/@me/rooms', { rooms: [] }, { wait: load.promise });
    const client = createClient();
    const ready = vi.fn();
    client.on(Events.ClientReady, ready);
    const login = client.login(token);
    await vi.waitFor(() => expect(server.requests.at(-1)?.path).toBe('/bots/@me/rooms'));
    client.destroy();
    load.resolve();
    await expect(login).rejects.toMatchObject({ code: 'LoginAborted' });
    expect(ready).not.toHaveBeenCalled();
  });

  it.each([
    ['an open request', { wait: new Promise<void>(() => undefined) }],
    ['a rate-limit wait', { status: 429, headers: { 'retry-after': '1' } }],
  ])('cancels %s when the client is destroyed', async (_name, extra) => {
    server.reply('GET /bots/@me', {}, extra);
    const client = createClient();
    const login = client.login(token);
    await vi.waitFor(() => expect(server.requests).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    client.destroy();
    const destroyedAt = Date.now();
    await expect(login).rejects.toMatchObject({ code: 'LoginAborted' });
    expect(Date.now() - destroyedAt).toBeLessThan(500);
    expect(server.requests).toHaveLength(1);
  });

  it('drops held events when a clientReady listener destroys the client', async () => {
    const load = Promise.withResolvers<void>();
    server.reply('GET /bots/@me/rooms', { rooms: [] }, { wait: load.promise });
    const client = createClient();
    const seen = collectRaw(client);
    client.once(Events.ClientReady, () => client.destroy());
    const login = client.login(token);
    await vi.waitFor(() => expect(server.requests.at(-1)?.path).toBe('/bots/@me/rooms'));
    server.sockets[0]!.emit('MESSAGE_CREATE', messageData('m1'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    load.resolve();
    await login;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(seen).toEqual([]);
  });

  it('validates options and the token before it sends a request', async () => {
    expect(() => createClient({ intents: 1 << 20 })).toThrow(/known Veiled intent/i);
    expect(() => createClient({ intents: 2 ** 32 })).toThrow(/known Veiled intent/i);
    expect(() => createClient({ shard: [2, 2] })).toThrow(/Shard must satisfy/i);
    await expect(createClient().login('not-a-token')).rejects.toMatchObject({ code: 'TokenInvalid' });
    expect(server.requests).toEqual([]);
  });

  it('refuses a gateway address without TLS from an HTTPS API', async () => {
    const answer = async (url: string | URL | Request) => Response.json(String(url).endsWith('gateway') ? { url: 'http://internal:3001' } : server.routes.get('GET /bots/@me')!().body);
    await expect(createClient({ apiUrl: 'https://api.example.test', fetch: answer }).login(token)).rejects.toMatchObject({ code: 'GatewayUrlInsecure' });
  });

  it('does not show the token when the client is printed', async () => {
    const client = createClient();
    await client.login(token);
    expect(inspect(client, { depth: 8, showHidden: true })).not.toContain(token);
  });

  it('cleans up gateway and ready state idempotently on destroy()', async () => {
    const client = createClient();
    await client.login(token);
    expect(client.isReady()).toBe(true);
    client.destroy();
    client.destroy();
    expect([client.isReady(), client.user, client.gateway]).toEqual([false, null, null]);
    await vi.waitFor(() => expect(server.io.engine.clientsCount).toBe(0));
  });
});

describe('Client events', () => {
  it('sends a failed listener to the error event and still acknowledges the replay', async () => {
    const client = createClient();
    client.on(Events.Raw, async () => { throw new Error('listener failed'); });
    await client.login(token);
    const failure = once(client, Events.Error);
    server.sockets[0]!.emit('MESSAGE_CREATE', messageData('m1', { gateway_event_id: 'a', gateway_event_replayed: true }));
    expect(await failure).toMatchObject([{ message: 'listener failed' }, { event: 'MESSAGE_CREATE', payload: { gateway_event_id: 'a' } }]);
    expect(server.acknowledged).toEqual(['a']);
  });

  it('reloads the cache after a reconnect before it delivers events', async () => {
    const client = createClient();
    const order = collectRaw(client);
    await client.login(token);
    const room = client.rooms.cache.first()!;
    server.reply('GET /bots/@me/rooms', { rooms: [{ id: 'room-2', name: 'Second', ownerId: 'owner-1', createdAt: room.createdAt, permissions: '0' }] });
    server.reply('GET /rooms/room-2/lanes', { lanes: [] });
    server.reply('GET /rooms/room-2/roles', { roles: [] });
    server.io.once('connection', (socket) => socket.emit('MESSAGE_CREATE', messageData('m1')));
    client.on(Events.ShardResume, () => void order.push(`resume ${client.rooms.cache.firstKey()}`));
    const disconnected = once(client, Events.ShardDisconnect);
    server.sockets[0]!.conn.close();
    await disconnected;
    await vi.waitFor(() => expect(order).toEqual(['resume room-2', 'MESSAGE_CREATE']), 5_000);
    expect(client.lanes.cache.size).toBe(0);
  });
});
