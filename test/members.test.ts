import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, PartialMember, type ClientOptions, type Member, type Room } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { at, memberEntry, roleData } from './support/memberData.js';
import { token } from './support/token.js';

const { Rooms, Members, Moderation, Messages, Roles } = GatewayIntentBits;
const ROOM = '/rooms/room-1';
const USER = `${ROOM}/members/user-2`;

let server: FakeVeiled;
let client: Client;
let room: Room;

async function login(options: Partial<ClientOptions> = {}): Promise<void> {
  client?.destroy();
  client = new Client({ intents: [Rooms, Members, Moderation, Messages, Roles], apiUrl: server.url, ...options });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
}

function serveMembers(search: string, ...entries: unknown[]): void {
  server.reply(`GET ${ROOM}/members?limit=500&search=${search}`, { members: entries, nextCursor: null });
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply(`GET ${ROOM}/roles`, {
    roles: [
      roleData('role-1', 0, '1024', { name: '@everyone', isEveryone: true }),
      roleData('mod', 2, '6'),
      roleData('helper', 1),
    ],
  });
  serveMembers('user-1', memberEntry('user-1', ['mod']));
  serveMembers('user-2', memberEntry('user-22'), memberEntry('user-2', ['helper']));
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const receive = (event: string, payload: Record<string, unknown>) => server.sockets.at(-1)!.emit(event, { roomId: 'room-1', ...payload });
const lastRequest = () => {
  const { method, path, body } = server.requests.at(-1)!;
  return [`${method} ${path}`, body];
};

function capture(name: string): ReturnType<typeof vi.fn> {
  const listener = vi.fn();
  client.on(name as 'raw', listener);
  return listener;
}

async function fetchMember(): Promise<Member> {
  return room.members.fetch('user-2');
}

describe('Members', () => {
  it('loads no member at login and fetches one by ID', async () => {
    expect([room.members.cache.size, room.members.me]).toEqual([0, null]);
    const member = await fetchMember();
    expect(member).toMatchObject({ id: 'user-2', roleIds: ['helper'], partial: false, displayName: 'user-2', joinedAt: new Date(at) });
    expect(room.members.cache.get('user-2')).toBe(member);
    expect(await member.fetch()).toBe(member);
    serveMembers('nobody');
    await expect(room.members.fetch('nobody')).rejects.toMatchObject({ code: 'MemberNotFound' });
  });

  it('pages through the member list', async () => {
    server.reply(`GET ${ROOM}/members?limit=500`, { members: [memberEntry('a')], nextCursor: 'c1' });
    server.reply(`GET ${ROOM}/members?limit=500&cursor=c1`, { members: [memberEntry('b')], nextCursor: null });
    server.reply(`GET ${ROOM}/members?limit=1&search=a`, { members: [memberEntry('a')], nextCursor: 'c1' });
    expect([...(await room.members.fetch()).keys()]).toEqual(['a', 'b']);
    expect([...(await room.members.fetch({ limit: 1, query: 'a' })).keys()]).toEqual(['a']);
    await expect(room.members.fetch({ withPresences: true } as object)).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('computes permissions and who it can moderate', async () => {
    const member = await fetchMember();
    expect(() => member.kickable).toThrow(expect.objectContaining({ code: 'MemberNotCached' }));
    await room.members.fetchMe();
    expect(member.permissions.toArray()).toEqual(['ViewLanes']);
    expect(member.roles.highest?.id).toBe('helper');
    expect([...member.roles.cache.keys()].sort()).toEqual(['helper', 'role-1']);
    expect([member.manageable, member.kickable, member.bannable]).toEqual([true, true, true]);
    member.patch({ roleIds: ['mod'] });
    expect([member.manageable, member.kickable, member.bannable]).toEqual([false, false, false]);
    member.user = { ...member.user, id: 'owner-1' } as Member['user'];
    expect(new (member.constructor as typeof Member)(client, 'room-1', member.user, {}).permissions.has('BanMembers')).toBe(true);
  });

  it('shares one member with interactions and messages', async () => {
    const member = await fetchMember();
    const created = capture(Events.MessageCreate);
    server.sockets.at(-1)!.emit('MESSAGE_CREATE', messageData('m1'));
    await vi.waitFor(() => expect(created).toHaveBeenCalled());
    expect(created.mock.calls[0]![0].member).toBe(member);
    const interactions = capture(Events.InteractionCreate);
    server.sockets.at(-1)!.emit('INTERACTION_CREATE', {
      id: 'i1', interaction_id: 'i1', application_id: 'app-1', type: 2, issued_at: at, channel_id: 'lane-1', guild_id: 'room-1',
      user: { id: 'user-2', username: 'mara' }, member: { nick: 'Mara', roles: ['mod'], joined_at: at }, data: { id: 'c', name: 'x', type: 1 },
    });
    await vi.waitFor(() => expect(interactions).toHaveBeenCalled());
    expect(interactions.mock.calls[0]![0].member).toBe(member);
    expect(member).toMatchObject({ nickname: 'Mara', roleIds: ['mod'] });
  });

  it('edits, moves roles, times out and removes a member', async () => {
    const member = await fetchMember();
    const path = `${USER}/roles`;
    server.reply(`PATCH ${USER}/nickname`, { success: true });
    for (const route of [`PUT ${path}/mod`, `DELETE ${path}/helper`, `PUT ${path}`, `DELETE ${USER}`]) server.reply(route, { success: true });
    server.reply(`POST ${ROOM}/timeouts`, { member: { timeoutUntil: at } });
    server.reply(`DELETE ${ROOM}/timeouts/user-2`, { member: { timeoutUntil: null } });

    expect((await member.setNickname('Mo', 'r')).nickname).toBe('Mo');
    expect(lastRequest()).toEqual([`PATCH ${USER}/nickname`, { nickname: 'Mo', reason: 'r' }]);
    expect((await member.edit({ nick: '', roles: ['mod', 'role-1'] })).roleIds).toEqual(['mod']);
    expect(lastRequest()).toEqual([`PATCH ${USER}/nickname`, { nickname: null, roleIds: ['mod'] }]);
    expect(member.nickname).toBeNull();

    expect((await member.roles.add('mod', 'why')).roleIds).toEqual(['helper', 'mod']);
    expect(lastRequest()).toEqual([`PUT ${path}/mod`, { reason: 'why' }]);
    expect((await member.roles.remove(['helper'])).roleIds).toEqual([]);
    expect(lastRequest()[0]).toBe(`DELETE ${path}/helper`);
    expect((await member.roles.set([room.roles.cache.get('mod')!, 'role-1'])).roleIds).toEqual(['mod']);
    expect(lastRequest()).toEqual([`PUT ${path}`, { roleIds: ['mod'] }]);

    expect((await member.timeout(60_000, 'spam')).communicationDisabledUntil).toEqual(new Date(at));
    expect(lastRequest()).toEqual([`POST ${ROOM}/timeouts`, { userId: 'user-2', duration: 60, reason: 'spam' }]);
    expect((await member.timeout(null)).communicationDisabledUntil).toBeNull();
    expect(lastRequest()[0]).toBe(`DELETE ${ROOM}/timeouts/user-2`);
    await expect(member.timeout(null, 'x')).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await expect(member.edit({ mute: true } as object)).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await member.edit({ communicationDisabledUntil: null });

    await member.kick('bye');
    expect(lastRequest()).toEqual([`DELETE ${USER}`, { reason: 'bye' }]);
    expect(room.members.cache.get('user-2')).toBe(member);
  });

  it('ignores a role that is already assigned', async () => {
    const member = await fetchMember();
    server.reply(`PUT ${USER}/roles/helper`, { success: false, error: 'Role already assigned' }, { status: 400 });
    await expect(member.roles.add('helper')).resolves.toMatchObject({ roleIds: ['helper'] });
  });

  it('keeps the cache correct without the member and moderation intents', async () => {
    await login({ intents: [Rooms] });
    const member = await fetchMember();
    server.reply(`PATCH ${USER}/nickname`, { success: true });
    server.reply(`DELETE ${USER}`, { success: true });
    await member.setNickname('Mo');
    expect(member.nickname).toBe('Mo');
    await member.kick();
    expect([room.members.cache.has('user-2'), lastRequest()[1]]).toEqual([false, '']);
  });
});

describe('Bans', () => {
  const ban = { userId: 'user-2', reason: 'spam', user: { id: 'user-2', username: 'mara' } };

  it('fetches, creates and removes bans', async () => {
    server.reply(`GET ${ROOM}/bans`, { bans: [ban] });
    server.reply(`GET ${ROOM}/bans?limit=2&after=u`, { bans: [] });
    server.reply(`PUT ${ROOM}/bans/user-2`, { ban: { userId: 'user-2', reason: 'spam' } });
    server.reply(`DELETE ${ROOM}/bans/user-2`, { success: true });
    expect(await room.bans.fetch('user-2')).toMatchObject({ id: 'user-2', reason: 'spam', user: { username: 'mara' } });
    await expect(room.bans.fetch('nobody')).rejects.toMatchObject({ code: 'BanNotFound' });
    expect((await room.bans.fetch({ limit: 2, after: 'u' })).size).toBe(0);
    expect((await room.bans.create('user-2', { reason: 'spam', deleteMessageSeconds: 172_800 })).reason).toBe('spam');
    expect(lastRequest()).toEqual([`PUT ${ROOM}/bans/user-2`, { reason: 'spam', deleteMessageDays: 2 }]);
    await room.members.ban('user-2');
    expect(lastRequest()[1]).toEqual({});
    await (await fetchMember()).ban({ reason: 'x' });
    await room.members.unban('user-2');
    expect(lastRequest()[0]).toBe(`DELETE ${ROOM}/bans/user-2`);
    await expect(room.bans.create('user-2', { deleteMessageSeconds: 3600 })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('reports a ban and an unban', async () => {
    const [added, removed, left] = [capture(Events.RoomBanAdd), capture(Events.RoomBanRemove), capture(Events.RoomMemberRemove)];
    const member = await fetchMember();
    receive('MEMBER_BAN', { userId: 'user-2' });
    await vi.waitFor(() => expect(added).toHaveBeenCalledOnce());
    expect(added.mock.calls[0]![0]).toMatchObject({ id: 'user-2', user: member.user, reason: null });
    expect(left.mock.calls[0]![0]).toBe(member);
    expect(room.members.cache.has('user-2')).toBe(false);
    receive('MEMBER_UNBAN', { userId: 'user-2' });
    await vi.waitFor(() => expect(removed).toHaveBeenCalledOnce());
    expect(removed.mock.calls[0]![0]).toMatchObject({ id: 'user-2', user: { username: 'user-2' } });
    expect(room.bans.cache.size).toBe(0);
  });

  it('keeps a reported ban in the cache', async () => {
    const added = capture(Events.RoomBanAdd);
    receive('MEMBER_BAN', { userId: 'user-2' });
    await vi.waitFor(() => expect(added).toHaveBeenCalledOnce());
    expect(room.bans.cache.get('user-2')).toBe(added.mock.calls[0]![0]);
  });
});

describe('Member events', () => {
  it('reports a join once and a leave', async () => {
    const [joined, left] = [capture(Events.RoomMemberAdd), capture(Events.RoomMemberRemove)];
    const member = memberEntry('user-3');
    receive('MEMBER_JOIN', { userId: 'user-3', member });
    receive('MEMBER_JOIN', { userId: 'user-3', member });
    receive('MEMBER_JOIN', { userId: 'user-2' });
    await vi.waitFor(() => expect(joined).toHaveBeenCalledTimes(2));
    expect(joined.mock.calls.map(([added]) => added.id).sort()).toEqual(['user-2', 'user-3']);
    receive('MEMBER_LEAVE', { userId: 'user-3' });
    receive('MEMBER_LEAVE', { userId: 'ghost' });
    receive('MEMBER_LEAVE', { userId: 'user-1' });
    await vi.waitFor(() => expect(left).toHaveBeenCalledTimes(2));
    expect(left.mock.calls[0]![0]).toMatchObject({ id: 'user-3', partial: false });
    expect(left.mock.calls[1]![0]).toBeInstanceOf(PartialMember);
    expect(room.members.cache.has('user-3')).toBe(false);
  });

  it('reports each change to a cached member once', async () => {
    const updated = capture(Events.RoomMemberUpdate);
    const member = await fetchMember();
    const changes: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ['MEMBER_UPDATE', { nickname: 'Mo' }, { nickname: 'Mo' }],
      ['MEMBER_ROLE_ADD', { roleId: 'mod' }, { roleIds: ['helper', 'mod'] }],
      ['MEMBER_ROLE_REMOVE', { roleId: 'helper' }, { roleIds: ['mod'] }],
      ['MEMBER_TIMEOUT', { timeoutUntil: at }, { communicationDisabledUntilTimestamp: Date.parse(at) }],
      ['MEMBER_PROFILE_UPDATE', { profile: { nickname: 'Mo', avatar: 'a.png' } }, { avatar: 'a.png' }],
    ];
    for (const [index, [event, payload, expected]] of changes.entries()) {
      receive(event, { userId: 'user-2', ...payload });
      receive('MEMBER_UPDATE', { userId: 'user-2', nickname: member.nickname ?? 'Mo' });
      await vi.waitFor(() => expect(updated).toHaveBeenCalledTimes(index + 1));
      expect(updated.mock.calls[index]![1]).toBe(member);
      expect(member).toMatchObject(expected);
    }
    expect(updated.mock.calls[0]![0]).toMatchObject({ nickname: null });
  });

  it('gives a usable old member and a usable edited member', async () => {
    const updated = capture(Events.RoomMemberUpdate);
    server.reply(`PATCH ${USER}/nickname`, { success: true });
    server.reply(`DELETE ${USER}`, { success: true });
    const edited = await (await fetchMember()).setNickname('Mo');
    expect((await edited.setNickname('Al')).nickname).toBe('Al');
    receive('MEMBER_UPDATE', { userId: 'user-2', nickname: 'Al' });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
    const [previous] = updated.mock.calls[0]!;
    expect(previous.roles.highest.id).toBe('helper');
    await previous.kick();
    expect(lastRequest()[0]).toBe(`DELETE ${USER}`);
  });

  it('reports a malformed nickname and keeps the member', async () => {
    const failed = capture(Events.ShardError);
    const member = await fetchMember();
    await room.members.edit(member, { communicationDisabledUntil: null, reason: 'x' }).catch(({ code }) => expect(code).toBe('UnsupportedOption'));
    receive('MEMBER_UPDATE', { userId: 'user-2', nickname: 5 });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(member.nickname).toBeNull();
  });

  it('forgets members after a reconnect and loads itself again', async () => {
    await room.members.fetchMe();
    await fetchMember();
    server.reply(`GET ${ROOM}/emojis`, []);
    await room.emojis.fetch();
    const emoji = { id: 'e1', roomId: 'room-1', name: 'wave', url: 'x', animated: false, allowedRoleIds: [], available: true, createdAt: at };
    server.reply(`GET ${ROOM}/emojis`, [emoji]);
    serveMembers('user-1', memberEntry('user-1', ['helper']));
    const resumed = capture(Events.ShardResume);
    server.sockets.at(-1)!.conn.close();
    await vi.waitFor(() => expect(resumed).toHaveBeenCalledOnce(), 5_000);
    expect([...room.members.cache.keys()]).toEqual(['user-1']);
    expect(room.members.me?.roleIds).toEqual(['helper']);
    expect(room.emojis.cache.has('e1')).toBe(true);
    serveMembers('user-1');
    server.sockets.at(-1)!.conn.close();
    await vi.waitFor(() => expect(resumed).toHaveBeenCalledTimes(2), 5_000);
    expect(room.members.me).toBeNull();
  }, 12_000);

  it('fetches an uncached member that changed', async () => {
    const updated = capture(Events.RoomMemberUpdate);
    receive('MEMBER_ROLE_ADD', { userId: 'user-2', roleId: 'mod' });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
    expect(updated.mock.calls[0]).toMatchObject([{ id: 'user-2', partial: true }, { roleIds: ['helper', 'mod'] }]);
    expect(await updated.mock.calls[0]![0].fetch()).toBe(updated.mock.calls[0]![1]);
    expect(server.requests.filter(({ path }) => path.includes('/members'))).toHaveLength(2);
  });
});
