import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, type Lane, type Message, type Thread } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const createdAt = '2026-01-02T03:04:05.000Z';
const threadData = (extra = {}) => ({ id: 't1', laneId: 'lane-1', name: 'help', ownerId: 'user-2', starterMessageId: 'm0', isPrivate: false, isArchived: false, isLocked: false, isPinned: false, autoArchiveDuration: 86400, messageCount: 1, memberCount: 1, createdAt, ...extra });
const event = (extra = {}) => ({ roomId: 'room-1', laneId: 'lane-1', threadId: 't1', name: 'help', ownerId: 'user-2', isPrivate: false, isArchived: false, isLocked: false, ...extra });

let server: FakeVeiled;
let client: Client;
let lane: Lane;

async function login(intents: number[] = [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.Threads]): Promise<void> {
  client?.destroy();
  client = new Client({ intents, apiUrl: server.url });
  await client.login(token);
  lane = client.lanes.cache.get('lane-1')!;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply('GET /threads/t1', { thread: threadData() });
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const sent = () => server.requests.at(-1)!;
const receive = (name: string, payload: unknown) => server.sockets.at(-1)!.emit(name, payload);
const next = <T>(name: string) => new Promise<T>((resolve) => client.once(name as 'raw', resolve as never));

function capture(name: string): ReturnType<typeof vi.fn> {
  const listener = vi.fn();
  client.on(name as 'raw', listener);
  return listener;
}

async function receiveMessage(id: string, extra = {}): Promise<Message> {
  const created = next<Message>(Events.MessageCreate);
  receive('MESSAGE_CREATE', messageData(id, extra));
  return created;
}

describe('Threads', () => {
  it('starts a thread from a message', async () => {
    server.reply('POST /lanes/lane-1/threads', { thread: threadData() });
    const message = await receiveMessage('m0');
    const thread = await message.startThread({ name: 'help', autoArchiveDuration: 60 });
    expect(sent().body).toEqual({ name: 'help', starterMessageId: 'm0', autoArchiveDuration: 3600 });
    expect(thread).toMatchObject({ parentId: 'lane-1', autoArchiveDuration: 1440, ownerId: 'user-2' });
    expect([message.thread, lane.threads.cache.get('t1')]).toEqual([thread, thread]);
  });

  it('creates a forum post with tags, and needs a first message', async () => {
    server.reply('POST /lanes/lane-1/threads', { thread: threadData(), starterMessage: messageData('m0') });
    await lane.threads.create({ name: 'help', message: { content: 'hi' }, appliedTags: ['tag-1'] });
    expect(sent().body).toEqual({ name: 'help', message: { content: 'hi' }, tagIds: ['tag-1'] });
    await expect(lane.threads.create({ name: 'empty' })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('keeps the messages of a thread in the thread', async () => {
    const thread = await lane.threads.fetch('t1');
    const inLane = vi.fn();
    lane.createMessageCollector().on('collect', inLane);
    const collected = thread.awaitMessages({ max: 1 });
    const message = await receiveMessage('m1', { threadId: 't1' });
    expect([...(await collected).values()]).toEqual([message]);
    expect([thread.messages.cache.get('m1'), lane.messages.cache.has('m1'), inLane.mock.calls.length]).toEqual([message, false, 0]);

    server.reply('POST /lanes/lane-1/messages', { message: messageData('r1', { threadId: 't1' }) });
    await message.reply('ok');
    expect(sent().body).toEqual({ content: 'ok', replyToId: 'm1', threadId: 't1' });
    await thread.send('hi');
    expect(sent().body).toEqual({ content: 'hi', threadId: 't1' });

    const updated = next<Message>(Events.MessageUpdate);
    receive('MESSAGE_REACTION_ADD', { messageId: 'm1', laneId: 'lane-1', userId: 'user-2', emoji: '👍' });
    receive('MESSAGE_UPDATE', messageData('m1', { threadId: 't1', content: 'new', isEdited: true, reactions: undefined }));
    await updated;
    expect([message.content, message.reactions.cache.size]).toEqual(['new', 1]);
    const deleted = next<Message>(Events.MessageDelete);
    receive('MESSAGE_DELETE', { messageId: 'm1', laneId: 'lane-1' });
    expect(await deleted).toBe(message);
    expect(thread.messages.cache.has('m1')).toBe(false);
  });

  it('fetches, pins and bulk deletes thread messages', async () => {
    const thread = await lane.threads.fetch('t1');
    server.reply('GET /threads/t1/messages?limit=2&cursor=m1', { messages: [messageData('m2', { threadId: 't1' })] });
    server.reply('GET /lanes/lane-1/messages?limit=1&around=m3', { messages: [messageData('m3', { threadId: 't1' })] });
    server.reply('GET /lanes/lane-1/pins', { messages: [messageData('p1', { threadId: 't1' }), messageData('p2')] });
    server.reply('DELETE /lanes/lane-1/messages/bulk', { deletedCount: 2 });
    expect([...(await thread.messages.fetch({ limit: 2, after: 'm1' })).keys()]).toEqual(['m2']);
    expect(await thread.messages.fetch('m3')).toBe(thread.messages.cache.get('m3'));
    expect([...(await thread.messages.fetchPinned()).keys()]).toEqual(['p1']);
    expect(await thread.bulkDelete(['m2', 'm3'])).toBe(2);
    await expect(thread.bulkDelete(5)).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await expect(thread.messages.fetch({ before: 'm1' })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('leaves thread messages alone when it bulk deletes a number of lane messages', async () => {
    server.reply('GET /lanes/lane-1/messages?limit=3', { messages: [messageData('a'), messageData('b', { threadId: 't9' }), messageData('c')] });
    server.reply('DELETE /lanes/lane-1/messages/bulk', { deletedCount: 2 });
    expect(await lane.bulkDelete(3)).toBe(2);
    expect(sent().body).toEqual({ messageIds: ['a', 'c'] });
  });

  it('keeps one copy of a message that arrived before its thread was cached', async () => {
    const message = await receiveMessage('m1', { threadId: 't1' });
    const thread = await lane.threads.fetch('t1');
    const updated = next<Message>(Events.MessageUpdate);
    receive('MESSAGE_UPDATE', messageData('m1', { threadId: 't1', content: 'new', isEdited: true }));
    await updated;
    expect([message.content, lane.messages.cache.get('m1'), thread.messages.cache.has('m1')]).toEqual(['new', message, false]);
  });

  it('ignores the stored copy of a public thread member event unless it is a replay', async () => {
    const added = capture(Events.ThreadMemberAdd);
    const removed = capture(Events.ThreadMemberRemove);
    receive('THREAD_MEMBER_ADD', event({ userId: 'user-2' }));
    receive('THREAD_MEMBER_REMOVE', event({ userId: 'user-2' }));
    receive('THREAD_MEMBER_ADD', event({ userId: 'user-2', gateway_event_id: 'g1' }));
    receive('THREAD_MEMBER_ADD', event({ userId: 'user-3', gateway_event_id: 'g2', gateway_event_replayed: true }));
    await vi.waitFor(() => expect(added).toHaveBeenCalledTimes(2));
    expect([added.mock.calls.map(([{ id }]) => id), removed.mock.calls.length]).toEqual([['user-2', 'user-3'], 1]);
  });

  it('changes, deletes and lists threads', async () => {
    const thread = await lane.threads.fetch('t1');
    for (const action of ['archive', 'unarchive', 'lock', 'unlock', 'pin', 'publish']) {
      server.reply(`POST /threads/t1/${action}`, { thread: threadData({ isArchived: action === 'archive' }) });
    }
    server.reply('PATCH /threads/t1', { thread: threadData({ name: 'done' }) });
    server.reply('DELETE /threads/t1', {});
    expect((await thread.setArchived()).archived).toBe(true);
    expect([sent().path, thread.archived]).toEqual(['/threads/t1/archive', false]);
    await thread.setArchived(false);
    await thread.setLocked();
    await thread.setLocked(false);
    await thread.publish();
    expect(server.requests.slice(-4).map(({ path }) => path)).toEqual(['unarchive', 'lock', 'unlock', 'publish'].map((action) => `/threads/t1/${action}`));
    expect((await thread.setName('done')).name).toBe('done');
    expect(sent().body).toEqual({ name: 'done' });
    await thread.setAutoArchiveDuration(60);
    expect(sent().body).toEqual({ autoArchiveDuration: 3600 });
    await thread.unpin();
    expect(sent()).toMatchObject({ method: 'GET', path: '/threads/t1' });
    await thread.pin();
    expect(sent()).toMatchObject({ method: 'POST', path: '/threads/t1/pin' });
    await thread.delete();
    expect(sent().method).toBe('DELETE');

    server.reply('GET /lanes/lane-1/threads?archived=false&limit=100', { threads: [threadData()] });
    server.reply('GET /lanes/lane-1/threads?archived=true&limit=1&cursor=t0', { threads: [threadData({ id: 't2' })] });
    server.reply('GET /lanes/lane-1/messages?limit=1&around=m0', { messages: [messageData('m0')] });
    expect([...(await lane.threads.fetch()).threads.keys()]).toEqual(['t1']);
    const archived = await lane.threads.fetchArchived({ limit: 1, before: 't0' });
    expect([[...archived.threads.keys()], archived.hasMore]).toEqual([['t2'], true]);
    expect((await thread.fetchStarterMessage()).id).toBe('m0');
  });

  it('manages thread members', async () => {
    const thread = await lane.threads.fetch('t1');
    server.reply('POST /threads/t1/members', { member: {} });
    server.reply('DELETE /threads/t1/members/user-1', {});
    server.reply('GET /threads/t1/members', { members: [{ id: 'user-2', username: 'mara', isBot: false, isOwner: true, joinedAt: createdAt }] });
    await thread.join();
    expect(sent().body).toEqual({ userId: 'user-1' });
    await thread.leave();
    expect(sent()).toMatchObject({ method: 'DELETE', path: '/threads/t1/members/user-1' });
    expect((await thread.members.fetch('user-2')).user).toMatchObject({ username: 'mara' });
    await expect(thread.members.fetch('nobody')).rejects.toMatchObject({ code: 'ThreadMemberNotFound' });
  });

  it('reports each thread event once', async () => {
    const [created, updated, added, removed, deleted] = [capture(Events.ThreadCreate), capture(Events.ThreadUpdate), capture(Events.ThreadMemberAdd), capture(Events.ThreadMemberRemove), capture(Events.ThreadDelete)] as const;
    server.reply('POST /lanes/lane-1/threads', { thread: threadData() });
    const thread = await lane.threads.create({ name: 'help', startMessage: 'm0' });
    receive('THREAD_CREATE', event());
    receive('THREAD_CREATE', event());
    receive('THREAD_UPDATE', event({ isArchived: true }));
    receive('THREAD_MEMBER_ADD', event({ userId: 'user-2', isArchived: true }));
    receive('THREAD_MEMBER_ADD', event({ userId: 'user-2', isArchived: true }));
    receive('THREAD_MEMBER_REMOVE', event({ userId: 'user-2', isArchived: true }));
    receive('THREAD_MEMBER_REMOVE', { roomId: 'room-1', laneId: 'lane-1', threadId: 't1', userId: 'user-2', isPrivate: false });
    receive('THREAD_DELETE', { roomId: 'room-1', laneId: 'lane-1', threadId: 't1', isPrivate: true });
    await vi.waitFor(() => expect(deleted).toHaveBeenCalledOnce());
    expect([created, updated, added, removed].map((listener) => listener.mock.calls.length)).toEqual([1, 1, 1, 1]);
    expect(updated.mock.calls[0]).toMatchObject([{ archived: false }, { archived: true }]);
    expect(added.mock.calls[0]).toMatchObject([{ id: 'user-2' }, { id: 't1' }]);
    expect(deleted.mock.calls[0]![0]).toBe(thread);
    expect(lane.threads.cache.size).toBe(0);
  });

  it('gives no old thread for an unknown one', async () => {
    const updated = next<Thread | null>(Events.ThreadUpdate);
    receive('THREAD_UPDATE', event({ isLocked: true }));
    expect(await updated).toBeNull();
    expect(lane.threads.cache.get('t1')).toMatchObject({ locked: true, name: 'help' });
  });

  it('updates a cached thread itself when the Threads intent is missing', async () => {
    await login([GatewayIntentBits.Rooms]);
    const thread = await lane.threads.fetch('t1');
    server.reply('POST /threads/t1/lock', { thread: threadData({ isLocked: true }) });
    server.reply('DELETE /threads/t1', {});
    expect(await thread.setLocked()).toBe(thread);
    expect(thread.locked).toBe(true);
    await thread.delete();
    expect(lane.threads.cache.size).toBe(0);
  });
});
