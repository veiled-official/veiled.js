import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, LaneType, type Lane, type Room } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const createdAt = '2026-01-02T03:04:05.000Z';
const laneData = (id: string, extra = {}) => ({ id, roomId: 'room-1', name: 'news', type: 'TEXT', position: 2, parentId: null, isNSFW: false, slowmode: 0, createdAt, ...extra });
const overwriteData = (targetId: string, targetType: string, allow = '0', deny = '0') => ({ id: 'o1', laneId: 'lane-1', targetId, targetType, allow, deny });

let server: FakeVeiled;
let client: Client;
let room: Room;
let lane: Lane;

async function login(intents: number[] = [GatewayIntentBits.Rooms, GatewayIntentBits.Messages]): Promise<void> {
  client?.destroy();
  client = new Client({ intents, apiUrl: server.url });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
  lane = client.lanes.cache.get('lane-1')!;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const sent = () => server.requests.at(-1)!;
const receive = (event: string, payload: unknown) => server.sockets.at(-1)!.emit(event, payload);

describe('Lanes', () => {
  it('creates a lane with Veiled field names', async () => {
    server.reply('POST /rooms/room-1/lanes', { success: true, lane: laneData('lane-2') });
    const created = await room.lanes.create({
      name: 'news',
      parent: 'category-1',
      nsfw: true,
      rateLimitPerUser: 10,
      permissionOverwrites: [{ id: 'role-1', deny: ['SendMessages'] }],
      availableTags: [{ name: 'bug', emoji: '🐛' }],
    });
    expect(sent().body).toEqual({
      name: 'news',
      type: LaneType.Text,
      parentId: 'category-1',
      isNSFW: true,
      slowmode: 10,
      permissionOverwrites: [{ targetId: 'role-1', targetType: 'role', allow: '0', deny: '2048' }],
      availableTags: [{ name: 'bug', emojiName: '🐛' }],
    });
    expect(created).toMatchObject({ id: 'lane-2', name: 'news' });
    expect(room.lanes.cache.has('lane-2')).toBe(false);
  });

  it('edits, deletes and duplicates, and waits for the gateway to change the cache', async () => {
    server.reply('PATCH /lanes/lane-1', { lane: laneData('lane-1', { name: 'chat' }) });
    server.reply('DELETE /lanes/lane-1', { success: true });
    server.reply('POST /lanes/lane-1/clone', { lane: laneData('lane-3', { name: 'copy' }) });
    expect((await lane.setName('chat')).name).toBe('chat');
    expect([sent().body, lane.name]).toEqual([{ name: 'chat' }, 'general']);
    await lane.setTopic(null);
    expect(sent().body).toEqual({ topic: null });
    await lane.setNSFW();
    expect(sent().body).toEqual({ isNSFW: true });
    await lane.setRateLimitPerUser(30);
    expect(sent().body).toEqual({ slowmode: 30 });
    await lane.setParent(null);
    expect(sent().body).toEqual({ parentId: null });
    await lane.delete();
    expect([sent().method, room.lanes.cache.has('lane-1')]).toEqual(['DELETE', true]);
    expect((await lane.duplicate('copy')).id).toBe('lane-3');
    expect(sent().body).toEqual({ newName: 'copy' });
    expect(`${lane}`).toBe('<#lane-1>');
  });

  it('updates the cache itself when the Rooms intent is missing', async () => {
    await login([GatewayIntentBits.Messages]);
    server.reply('POST /rooms/room-1/lanes', { lane: laneData('lane-2') });
    server.reply('PATCH /lanes/lane-1', { lane: laneData('lane-1', { name: 'chat' }) });
    server.reply('DELETE /lanes/lane-2', {});
    const created = await room.lanes.create({ name: 'news' });
    expect(client.lanes.cache.get('lane-2')).toBe(created);
    expect(await lane.setName('chat')).toBe(lane);
    await created.delete();
    expect([room.lanes.cache.has('lane-2'), client.lanes.cache.has('lane-2')]).toEqual([false, false]);
  });

  it('sends the whole order to move a lane', async () => {
    server.reply('POST /rooms/room-1/lanes/reorder', { success: true });
    await lane.setPosition(0);
    expect(sent().body).toEqual({ lanes: [{ laneId: 'lane-1', position: 0 }, { laneId: 'category-1', position: 1 }] });
    await room.lanes.setPositions([{ lane, position: 1, parent: null }]);
    expect(sent().body).toEqual({ lanes: [{ laneId: 'category-1', position: 0 }, { laneId: 'lane-1', position: 1, parentId: null }] });
  });

  it('fetches lanes from the room and from the client', async () => {
    server.reply('GET /lanes/lane-1', { lane: laneData('lane-1', { name: 'chat' }) });
    expect((await client.lanes.fetch('lane-1')).name).toBe('chat');
    expect((await room.lanes.fetch('lane-1')).name).toBe('chat');
    expect((await room.lanes.fetch()).get('lane-1')?.name).toBe('general');
    expect([lane.name, room.lanes.cache.get('lane-1')]).toEqual(['general', lane]);
    await login([GatewayIntentBits.Messages]);
    expect(await client.lanes.fetch('lane-1')).toBe(lane);
    expect(lane.name).toBe('chat');
  });

  it('checks the new order before it sends a request', async () => {
    const before = server.requests.length;
    await expect(room.lanes.setPositions([{ lane, position: 1, lockPermissions: true } as never])).rejects.toMatchObject({ code: 'UnsupportedOption' });
    expect(server.requests).toHaveLength(before);
  });

  it('rejects options that Veiled cannot do', async () => {
    await expect(lane.delete('spam')).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await expect(lane.edit({ availableTags: [] } as never)).rejects.toMatchObject({ code: 'UnsupportedOption' });
    expect(() => lane.setParent(null, { lockPermissions: true })).toThrow(expect.objectContaining({ code: 'UnsupportedOption' }));
  });
});

describe('Permission overwrites', () => {
  const path = '/lanes/lane-1/permission-overwrites';

  it('fetches, creates, edits and deletes them', async () => {
    server.reply(`GET ${path}`, { overwrites: [overwriteData('role-1', 'role', '1024', '2048')] });
    server.reply(`PUT ${path}/member/user-2`, { overwrite: overwriteData('user-2', 'member', '1024', '2048') });
    server.reply(`PATCH ${path}/role/role-1`, { overwrite: overwriteData('role-1', 'role', '1024') });
    server.reply(`DELETE ${path}/role/role-1`, { success: true });
    const overwrite = (await lane.permissionOverwrites.fetch()).get('role-1')!;
    expect([overwrite.type, overwrite.allow.has('ViewLanes'), overwrite.deny.has('SendMessages')]).toEqual(['role', true, true]);
    await lane.permissionOverwrites.create('user-2', { SendMessages: false, ViewLanes: true, AddReactions: null });
    expect(sent().body).toEqual({ allow: '1024', deny: '2048' });
    await overwrite.edit({ SendMessages: null, ViewLanes: true, ManageLanes: false, CreatePublicThreads: true, UseVAD: true });
    expect(sent().body).toEqual({ changes: { SEND_MESSAGES: null, VIEW_CHANNEL: true, MANAGE_CHANNELS: false, CREATE_PUBLIC_THREADS: true, USE_VAD: true } });
    expect(overwrite.deny.bitfield).toBe(0n);
    await overwrite.delete();
    expect([sent().method, lane.permissionOverwrites.cache.has('role-1')]).toEqual(['DELETE', false]);
    await expect(lane.permissionOverwrites.fetch('nobody')).rejects.toMatchObject({ code: 'OverwriteNotFound' });
    await expect(lane.permissionOverwrites.create('role-1', { Nope: true } as never)).rejects.toMatchObject({ code: 'InvalidBitField' });
    await expect(lane.permissionOverwrites.edit('role-1', { UseExternalApps: true })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('replaces them all with set, and forgets them when the lane changes', async () => {
    server.reply('PATCH /lanes/lane-1', { lane: laneData('lane-1') });
    server.reply(`GET ${path}`, { overwrites: [overwriteData('role-1', 'role')] });
    await lane.permissionOverwrites.set([{ id: 'role-1', allow: 'ViewLanes' }]);
    expect(sent().body).toEqual({ permissionOverwrites: [{ targetId: 'role-1', type: 'role', allow: '1024', deny: '0' }] });
    await lane.permissionOverwrites.fetch();
    receive('LANE_UPDATE', { roomId: 'room-1', laneId: 'lane-1', permissionsChanged: true });
    await vi.waitFor(() => expect(lane.permissionOverwrites.cache.size).toBe(0));
  });
});

describe('Forum tags, invites to a lane and crossposts', () => {
  it('manages the tags of a lane', async () => {
    const tag = { id: 'tag-1', laneId: 'lane-1', name: 'bug', emojiName: null, emojiId: null, moderated: false };
    server.reply('GET /lanes/lane-1/tags', [tag]);
    server.reply('POST /lanes/lane-1/tags', tag);
    server.reply('PATCH /tags/tag-1', { ...tag, name: 'fixed' });
    server.reply('DELETE /tags/tag-1', {});
    const created = await lane.tags.create({ name: 'bug', moderated: true });
    expect(sent().body).toEqual({ name: 'bug', moderated: true });
    await lane.tags.fetch();
    expect(lane.availableTags).toEqual([created]);
    await lane.tags.edit(created, { name: 'fixed' });
    expect(created.name).toBe('fixed');
    await lane.tags.delete(created);
    expect(lane.availableTags).toEqual([]);
  });

  it('publishes a message', async () => {
    server.reply('POST /lanes/lane-1/messages/m1/crosspost', { message: {}, crossPosts: [] });
    const message = lane.messages.add(messageData('m1'));
    expect(await message.crosspost()).toBe(message);
    expect(sent().method).toBe('POST');
  });

  it('keeps lane events working', async () => {
    const created = new Promise<Lane>((resolve) => client.once(Events.LaneCreate, resolve));
    server.reply('GET /rooms/room-1/lanes', { lanes: [laneData('lane-9'), laneData('lane-1', { position: 1 }), laneData('category-1', { type: 'CATEGORY', position: 0 })] });
    receive('LANE_CREATE', { roomId: 'room-1' });
    expect((await created).id).toBe('lane-9');
  });
});
