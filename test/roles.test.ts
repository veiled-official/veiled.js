import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityType, Client, Events, GatewayIntentBits, type ClientOptions, type Role, type Room } from '../src/index.js';
import { FakeVeiled } from './support/FakeVeiled.js';
import { memberEntry, roleData } from './support/memberData.js';
import { token } from './support/token.js';

const ROOM = '/rooms/room-1';
const everyone = roleData('role-1', 0, '1024', { name: '@everyone', isEveryone: true });

let server: FakeVeiled;
let client: Client;
let room: Room;

async function login(options: Partial<ClientOptions> = {}): Promise<void> {
  client?.destroy();
  client = new Client({ intents: [GatewayIntentBits.Rooms], apiUrl: server.url, ...options });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply(`GET ${ROOM}/roles`, { roles: [everyone, roleData('mod', 1)] });
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const lastRequest = () => {
  const { method, path, body } = server.requests.at(-1)!;
  return [`${method} ${path}`, body];
};
const mod = (): Role => room.roles.cache.get('mod')!;

describe('Roles', () => {
  it('reads roles', async () => {
    expect([room.roles.everyone?.toString(), mod().toString()]).toEqual(['@everyone', '<@&mod>']);
    server.reply(`GET ${ROOM}/roles`, { roles: [everyone, roleData('new', 1)] });
    expect([...(await room.roles.fetch()).keys()]).toEqual(['role-1', 'new']);
    expect([(await room.roles.fetch('new'))?.name, await room.roles.fetch('mod')]).toEqual(['new', null]);
  });

  it('does not hide a role change that a fetch sees first', async () => {
    await login({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Roles] });
    const updated = vi.fn();
    client.on(Events.RoleUpdate, updated);
    server.reply(`GET ${ROOM}/roles`, { roles: [everyone, roleData('mod', 1, '0', { name: 'Staff' })] });
    expect([(await room.roles.fetch('mod'))?.name, mod().name]).toEqual(['Staff', 'mod']);
    server.sockets.at(-1)!.emit('ROLE_UPDATE', { roomId: 'room-1', roleId: 'mod' });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
  });

  it('lists the cached members of a role', async () => {
    server.reply(`GET ${ROOM}/members?limit=500`, { members: [memberEntry('a', ['mod']), memberEntry('b')], nextCursor: null });
    await room.members.fetch();
    expect([[...mod().members.keys()], room.roles.everyone!.members.size]).toEqual([['a'], 2]);
  });

  it('creates, edits, moves and deletes roles', async () => {
    server.reply(`POST ${ROOM}/roles`, { role: roleData('vip', 1) });
    server.reply('PATCH /roles/mod', { role: roleData('mod', 1, '0', { name: 'Staff' }) });
    server.reply('DELETE /roles/mod', { success: true });
    server.reply(`PUT ${ROOM}/roles/reorder`, { success: true });

    expect((await room.roles.create({ name: 'vip', color: '#ff0000', permissions: ['KickMembers'], mentionable: true, hoist: true })).id).toBe('vip');
    expect(lastRequest()).toEqual([`POST ${ROOM}/roles`, { name: 'vip', color: 0xff0000, permissions: '2', isMentionable: true, hoist: true }]);
    await room.roles.create();
    expect(lastRequest()[1]).toEqual({ name: 'new role' });
    expect(room.roles.cache.has('vip')).toBe(true);

    const role = mod();
    const calls: [() => Promise<Role>, unknown][] = [
      [() => role.setName('Staff'), { name: 'Staff' }],
      [() => role.setColor([0, 0, 255]), { color: 255 }],
      [() => role.setPermissions('BanMembers'), { permissions: '4' }],
      [() => role.setHoist(), { hoist: true }],
      [() => role.setMentionable(false), { isMentionable: false }],
      [() => role.setPosition(3), { position: 3 }],
      [() => role.edit({ icon: null, unicodeEmoji: '⭐' }), { icon: null, unicodeEmoji: '⭐' }],
    ];
    for (const [call, body] of calls) {
      expect((await call()).name).toBe('Staff');
      expect(lastRequest()).toEqual(['PATCH /roles/mod', body]);
    }

    await room.roles.setPositions([{ role, position: 5 }]);
    expect([lastRequest(), role.position]).toEqual([[`PUT ${ROOM}/roles/reorder`, { positions: [{ roleId: 'mod', position: 5 }] }], 5]);
    await role.delete();
    expect([lastRequest()[0], room.roles.cache.has('mod')]).toEqual(['DELETE /roles/mod', false]);
  });

  it('leaves the cache to the gateway with the roles intent', async () => {
    await login({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Roles] });
    server.reply(`POST ${ROOM}/roles`, { role: roleData('vip', 1) });
    server.reply('PATCH /roles/mod', { role: roleData('mod', 1, '0', { name: 'Staff' }) });
    const updated = vi.fn();
    client.on(Events.RoleUpdate, updated);
    await room.roles.create({ name: 'vip' });
    const edited = await mod().setName('Staff');
    expect([room.roles.cache.has('vip'), edited.name, mod().name]).toEqual([false, 'Staff', 'mod']);
    server.reply(`GET ${ROOM}/roles`, { roles: [everyone, roleData('mod', 1, '0', { name: 'Staff' })] });
    server.sockets.at(-1)!.emit('ROLE_UPDATE', { roomId: 'room-1', roleId: 'mod' });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
  });

  it.each([[{ reason: 'x' }], [{ position: 1 }]])('refuses %o on a new role', async (options) => {
    await expect(room.roles.create(options as object)).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });
});

describe('Room and presence', () => {
  it('leaves a room', async () => {
    server.reply('DELETE /bots/@me/rooms/room-1', null, { status: 204 });
    await expect(room.leave()).resolves.toBe(room);
    expect(lastRequest()[0]).toBe('DELETE /bots/@me/rooms/room-1');
  });

  it('sets the presence', async () => {
    const presence = { status: 'idle', activities: [] };
    server.reply('PATCH /bots/@me/presence', presence);
    const user = client.user!;
    await expect(user.setStatus('idle')).resolves.toMatchObject(presence);
    expect(lastRequest()[1]).toEqual({ status: 'idle' });
    await user.setActivity('chess', { type: ActivityType.Competing });
    expect(lastRequest()[1]).toEqual({ activities: [{ name: 'chess', type: 'COMPETING' }] });
    await user.setActivity();
    expect(lastRequest()[1]).toEqual({ activities: [] });
    await user.setPresence({ status: 'dnd', activities: [{ name: 'a', url: 'https://x.test' }] });
    expect(lastRequest()[1]).toEqual({ status: 'dnd', activities: [{ name: 'a', type: 'PLAYING', url: 'https://x.test' }] });
    expect(() => user.setActivity('x', { type: ActivityType.Custom })).toThrow(expect.objectContaining({ code: 'UnsupportedOption' }));
    expect(() => user.setPresence({ afk: true } as object)).toThrow(expect.objectContaining({ code: 'UnsupportedOption' }));
  });
});
