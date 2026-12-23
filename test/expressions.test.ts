import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, type Room } from '../src/index.js';
import { FakeVeiled } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const EMOJIS = '/rooms/room-1/emojis';
const PNG = Buffer.from('\x89PNG....', 'latin1');
const emoji = (id: string, name = 'wave') => ({ id, roomId: 'room-1', name, url: 'data:image/png;base64,AA==', animated: false, allowedRoleIds: [], available: true, createdAt: '2026-01-02T03:04:05.000Z', uploader: { id: 'user-1' } });

let server: FakeVeiled;
let client: Client;
let room: Room;

const lastRequest = () => server.requests.at(-1)!;
const changed = () => server.sockets.at(-1)!.emit('ROOM_EXPRESSIONS_UPDATE', { roomId: 'room-1', kind: 'emoji', action: 'updated' });

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply(`GET ${EMOJIS}`, [emoji('e1')]);
  client = new Client({ intents: [GatewayIntentBits.Rooms], apiUrl: server.url });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

describe('Emojis', () => {
  it('fetches emojis that print as message tokens', async () => {
    const found = await room.emojis.fetch('e1');
    expect([String(found), found.creatorId]).toEqual(['<:wave:e1>', 'user-1']);
    await expect(room.emojis.fetch('missing')).rejects.toMatchObject({ code: 'EmojiNotFound' });
  });

  it('creates, edits and deletes with a reason', async () => {
    server.reply(`POST ${EMOJIS}`, emoji('e2', 'hi'));
    server.reply(`PATCH ${EMOJIS}/e2`, emoji('e2', 'yo'));
    server.reply(`DELETE ${EMOJIS}/e2`, {});
    const created = await room.emojis.create({ attachment: PNG, name: 'hi', roles: ['role-1'], reason: 'new' });
    expect(lastRequest().body).toEqual({ name: 'hi', imageData: `data:image/png;base64,${PNG.toString('base64')}`, animated: false, allowedRoleIds: ['role-1'] });
    expect((await created.setName('yo')).name).toBe('yo');
    expect(lastRequest()).toMatchObject({ method: 'PATCH', body: { name: 'yo' } });
    await created.delete('old');
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: `${EMOJIS}/e2` });
    await expect(room.emojis.create({ attachment: Buffer.from('text'), name: 'x' })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('emits create, update and delete after the emojis were fetched', async () => {
    const events: unknown[] = [];
    client.on(Events.EmojiCreate, ({ id }) => events.push(['create', id]));
    client.on(Events.EmojiUpdate, (previous, current) => events.push(['update', previous.name, current.name]));
    client.on(Events.EmojiDelete, ({ id }) => events.push(['delete', id]));
    await room.emojis.fetch();
    server.reply(`GET ${EMOJIS}`, [emoji('e1', 'bye'), emoji('e2')]);
    changed();
    await vi.waitFor(() => expect(events).toEqual([['create', 'e2'], ['update', 'wave', 'bye']]));
    server.reply(`GET ${EMOJIS}`, [emoji('e2')]);
    changed();
    await vi.waitFor(() => expect(events.at(-1)).toEqual(['delete', 'e1']));
  });

  it('keeps the newest list when two changes arrive together', async () => {
    await room.emojis.fetch();
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    server.reply(`GET ${EMOJIS}`, [emoji('e1', 'old')], { wait });
    changed();
    await vi.waitFor(() => expect(server.requests.filter(({ path }) => path === EMOJIS)).toHaveLength(2));
    server.reply(`GET ${EMOJIS}`, [emoji('e1', 'new')]);
    changed();
    release();
    await vi.waitFor(() => expect(room.emojis.cache.get('e1')?.name).toBe('new'));
  });

  it('does not hide a change that a fetch sees first', async () => {
    const updated = vi.fn();
    client.on(Events.EmojiUpdate, updated);
    await room.emojis.fetch();
    server.reply(`GET ${EMOJIS}`, [emoji('e1', 'bye')]);
    expect((await room.emojis.fetch('e1')).name).toBe('bye');
    changed();
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
  });

  it('reports an expression event without a room ID', async () => {
    const failed = vi.fn();
    client.on(Events.ShardError, failed);
    server.sockets.at(-1)!.emit('ROOM_EXPRESSIONS_UPDATE', { kind: 'emoji' });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
  });

  it('fetches stickers', async () => {
    server.reply('GET /rooms/room-1/stickers', [{ id: 's1', name: 'cat', description: null, url: 'https://cdn.test/s.png', format: 'PNG' }]);
    expect((await room.stickers.fetch()).get('s1')?.name).toBe('cat');
  });
});
