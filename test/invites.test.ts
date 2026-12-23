import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, type Invite, type Room } from '../src/index.js';
import { FakeVeiled } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const createdAt = '2026-01-02T03:04:05.000Z';
const inviteData = (extra = {}) => ({ id: 'i1', roomId: 'room-1', laneId: 'lane-1', code: 'abc', inviterId: 'user-1', maxUses: 5, uses: 0, maxAge: 3600, temporary: false, roleIds: [], createdAt, expiresAt: createdAt, ...extra });
const event = (extra = {}) => ({ ...inviteData(), inviteId: 'i1', inviter: { id: 'user-1', username: 'testbot', displayName: null, avatar: null, isBot: true }, ...extra });

let server: FakeVeiled;
let client: Client;
let room: Room;

async function login(intents: number[] = [GatewayIntentBits.Rooms, GatewayIntentBits.Invites]): Promise<void> {
  client?.destroy();
  client = new Client({ intents, apiUrl: server.url });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply('POST /rooms/room-1/invites', { invite: inviteData() });
  server.reply('PATCH /invites/abc', { invite: inviteData({ maxUses: 9 }) });
  server.reply('DELETE /invites/abc', { success: true });
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const sent = () => server.requests.at(-1)!;
const receive = (name: string, payload: unknown) => server.sockets.at(-1)!.emit(name, payload);

describe('Invites', () => {
  it('creates, edits and deletes an invite', async () => {
    const invite = await room.invites.create({ maxAge: 3600, maxUses: 5, lane: 'lane-1' });
    expect(sent().body).toEqual({ maxAge: 3600, maxUses: 5, laneId: 'lane-1' });
    expect([invite.code, `${invite}`, invite.lane?.id]).toEqual(['abc', 'abc', 'lane-1']);
    await client.lanes.cache.get('lane-1')!.createInvite({ temporary: true });
    expect(sent().body).toEqual({ temporary: true, laneId: 'lane-1' });
    expect((await invite.edit({ maxUses: 9 })).maxUses).toBe(9);
    expect([sent().body, invite.maxUses]).toEqual([{ maxUses: 9 }, 5]);
    await invite.delete();
    expect(sent()).toMatchObject({ method: 'DELETE', path: '/invites/abc' });
    await expect(room.invites.create({ unique: true } as never)).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('fetches the invites of a room and one by code', async () => {
    server.reply('GET /rooms/room-1/invites', { invites: [inviteData()], invitesPaused: false });
    server.reply('GET /invites/abc', {
      invite: { Room: { id: 'room-1', name: 'First', _count: { RoomMember: 3 } }, inviter: { username: 'mara' }, alreadyMember: true, laneId: null, onlineCount: 2 },
    });
    expect((await room.invites.fetch()).get('abc')).toMatchObject({ maxUses: 5 });
    expect((await room.invites.fetch('abc')).code).toBe('abc');
    await expect(room.invites.fetch('zzz')).rejects.toMatchObject({ code: 'InviteNotFound' });
    const preview = await client.fetchInvite('https://veiled.test/invite/abc');
    expect(preview).toMatchObject({ code: 'abc', roomName: 'First', memberCount: 3, presenceCount: 2, inviter: null });
    expect(preview.room).toBe(room);
  });

  it('reports invite events', async () => {
    const seen: unknown[][] = [];
    for (const name of [Events.InviteCreate, Events.InviteUpdate, Events.InviteDelete]) client.on(name, (...args: Invite[] | (Invite | null)[]) => seen.push(args));
    receive('INVITE_CREATE', event());
    receive('INVITE_UPDATE', event({ maxUses: 9 }));
    receive('INVITE_DELETE', event({ maxUses: 9 }));
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(seen).toMatchObject([[{ code: 'abc', inviter: { username: 'testbot' } }], [{ maxUses: 5 }, { maxUses: 9 }], [{ code: 'abc' }]]);
    expect(room.invites.cache.size).toBe(0);
  });

  it('updates the cache itself when the Invites intent is missing', async () => {
    await login([GatewayIntentBits.Rooms]);
    const invite = await room.invites.create();
    expect(await invite.edit({ maxUses: 9 })).toBe(invite);
    await invite.delete();
    expect(room.invites.cache.size).toBe(0);
  });
});
